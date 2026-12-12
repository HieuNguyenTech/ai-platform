import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { sha256 } from '../../common/text';
import { InjectPool, withTx } from '../../db/db.module';
import { Source, USAGE_SQL } from '../auth/sources.service';
import { normalizeItem } from './normalize';

export interface IngestItemResult {
  id: string;
  language: string;
  status: 'accepted' | 'ignored' | 'failed';
  jobId?: string;
  reason?: string;
}

const isStr = (v: unknown): v is string => typeof v === 'string';

@Injectable()
export class IngestionService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async ingest(source: Source, sourceType: string, items: any[]): Promise<IngestItemResult[]> {
    const results: IngestItemResult[] = [];
    // Hết hạn mức lưu trữ: từ chối nhận thêm (sửa/xóa bài để giải phóng vẫn được).
    const { rows } = await this.pool.query(
      `SELECT storage_limit_bytes::float8 AS "limit", ${USAGE_SQL} AS used FROM sources WHERE source_id = $1`,
      [source.source_id],
    );
    if (rows[0]?.limit != null && rows[0].used >= rows[0].limit) {
      return items.map((raw) => ({
        id: String(raw?.id ?? ''),
        language: 'vi',
        status: 'failed' as const,
        reason: 'Đã hết dung lượng lưu trữ của nguồn này',
      }));
    }
    for (const raw of items) {
      const it = normalizeItem(raw);
      const id = String(it?.id ?? '');
      const language = isStr(it?.language) && it.language ? it.language : 'vi';
      try {
        const err = validate(it);
        if (err) {
          results.push({ id, language, status: 'failed', reason: err });
          continue;
        }
        results.push({ id, language, ...(await this.upsertOne(source.source_id, sourceType, it, language)) });
      } catch (e) {
        results.push({ id, language, status: 'failed', reason: (e as Error).message });
      }
    }
    return results;
  }

  private upsertOne(sourceId: string, sourceType: string, it: any, language: string) {
    const cfg = getConfig();
    const version = Number(it.version);
    const visibility = isStr(it.visibility) && it.visibility ? it.visibility : 'public';
    const metadata = it.metadata && typeof it.metadata === 'object' ? it.metadata : {};
    const summary = isStr(it.summary) ? it.summary : null;
    const category = isStr(it.category) ? it.category : null;
    const author = isStr(it.author) ? it.author : null;
    const hash = sha256(JSON.stringify([it.title, it.content, summary, category, visibility, metadata]));
    const publishedAt = it.publishedAt ? new Date(it.publishedAt) : null;
    const updatedAt = it.updatedAt ? new Date(it.updatedAt) : null;

    return withTx(this.pool, async (c) => {
      const cur = (
        await c.query(
          `SELECT id, source_version, content_hash, status, pipeline_version FROM articles
            WHERE source_id=$1 AND source_type=$2 AND external_id=$3 AND language=$4 FOR UPDATE`,
          [sourceId, sourceType, String(it.id), language],
        )
      ).rows[0];

      // Quy tắc: version đến <= version hiện có (kể cả tombstone) thì bỏ qua.
      if (cur && version <= Number(cur.source_version)) {
        return { status: 'ignored' as const, reason: 'stale_version' };
      }

      const needsIndex =
        !cur ||
        cur.status === 'deleted' ||
        cur.status === 'failed' ||
        cur.content_hash !== hash ||
        cur.pipeline_version !== cfg.pipelineVersion;
      // Bài đang 'indexed' giữ nguyên trạng thái để chatbot vẫn đọc bản cũ trong lúc xử lý bản mới.
      const nextStatus = !cur || cur.status === 'deleted' || cur.status === 'failed' ? 'pending' : cur.status;

      let articleId: number;
      if (cur) {
        articleId = Number(cur.id);
        await c.query(
          `UPDATE articles SET title=$2, content=$3, summary=$4, author=$5, category=$6, visibility=$7,
                  metadata=$8, source_version=$9, content_hash=$10, status=$11, deleted_at=NULL,
                  published_at=$12, source_updated_at=$13, updated_at=NOW()
            WHERE id=$1`,
          [articleId, it.title, it.content, summary, author, category, visibility, metadata, version, hash,
            nextStatus, publishedAt, updatedAt],
        );
      } else {
        articleId = Number(
          (
            await c.query(
              `INSERT INTO articles (source_id, source_type, external_id, language, title, content, summary,
                      author, category, visibility, metadata, source_version, content_hash, status,
                      published_at, source_updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'pending',$14,$15) RETURNING id`,
              [sourceId, sourceType, String(it.id), language, it.title, it.content, summary, author, category,
                visibility, metadata, version, hash, publishedAt, updatedAt],
            )
          ).rows[0].id,
        );
      }

      if (!needsIndex) return { status: 'accepted' as const, reason: 'metadata_only' };

      const jobId = randomUUID();
      await c.query(
        `INSERT INTO ingestion_jobs (id, article_id, source_id, external_id, operation, source_version)
         VALUES ($1,$2,$3,$4,'upsert',$5)`,
        [jobId, articleId, sourceId, String(it.id), version],
      );
      return { status: 'accepted' as const, jobId };
    });
  }

  /** Xóa mềm (tombstone). `language` bỏ trống = xóa mọi ngôn ngữ của bài đó. */
  async remove(
    sourceId: string,
    sourceType: string,
    externalId: string,
    version: number,
    language?: string,
  ): Promise<IngestItemResult[]> {
    return withTx(this.pool, async (c) => {
      const rows = (
        await c.query(
          `SELECT id, language, source_version FROM articles
            WHERE source_id=$1 AND source_type=$2 AND external_id=$3 AND ($4::text IS NULL OR language=$4)
            FOR UPDATE`,
          [sourceId, sourceType, externalId, language ?? null],
        )
      ).rows;
      const out: IngestItemResult[] = [];
      for (const r of rows) {
        if (version <= Number(r.source_version)) {
          out.push({ id: externalId, language: r.language, status: 'ignored', reason: 'stale_version' });
          continue;
        }
        await c.query(`DELETE FROM article_chunks WHERE article_id=$1`, [r.id]);
        await c.query(
          `UPDATE articles SET status='deleted', deleted_at=NOW(), source_version=$2, indexed_hash=NULL,
                  updated_at=NOW() WHERE id=$1`,
          [r.id, version],
        );
        // job đang chờ của bản cũ không còn ý nghĩa
        await c.query(`UPDATE ingestion_jobs SET status='done', completed_at=NOW(), error_message='superseded by delete'
                        WHERE article_id=$1 AND status IN ('pending','processing')`, [r.id]);
        out.push({ id: externalId, language: r.language, status: 'accepted' });
      }
      // Chưa từng thấy bài này mà đã nhận lệnh xóa: ghi tombstone để chặn bản cũ đến muộn.
      if (!rows.length && language) {
        await c.query(
          `INSERT INTO articles (source_id, source_type, external_id, language, title, content, source_version,
                  content_hash, status, deleted_at)
           VALUES ($1,$2,$3,$4,'','',$5,'', 'deleted', NOW())`,
          [sourceId, sourceType, externalId, language, version],
        );
        out.push({ id: externalId, language, status: 'accepted', reason: 'tombstone_created' });
      }
      return out;
    });
  }
}

function validate(it: any): string | null {
  if (!it || typeof it !== 'object') return 'item must be an object';
  if (!(isStr(it.id) || typeof it.id === 'number') || String(it.id) === '') return 'id is required';
  if (!isStr(it.title) || !it.title.trim()) return 'title is required';
  if (!isStr(it.content)) return 'no readable information found in item';
  if (!Number.isFinite(Number(it.version))) return 'version must be a number';
  if (it.publishedAt && Number.isNaN(new Date(it.publishedAt).getTime())) return 'publishedAt invalid';
  if (it.updatedAt && Number.isNaN(new Date(it.updatedAt).getTime())) return 'updatedAt invalid';
  return null;
}
