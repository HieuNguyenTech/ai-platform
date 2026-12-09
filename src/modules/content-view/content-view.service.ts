import { BadRequestException, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { InjectPool } from '../../db/db.module';
import { ArticleFilters, nz } from '../articles/articles.service';

const STATUSES = ['pending', 'indexed', 'failed', 'deleted'];
const MAX_VECTOR_CHUNKS = 50;

const clampLimit = (v: unknown, def = 50, max = 200) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), max) : def;
};

function parseCursor(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new BadRequestException('cursor must be a positive integer');
  return n;
}

/** Xem nội dung kho kiến thức: bài, các đoạn đã chia, (tùy chọn) vector. Luôn bị ràng buộc theo source hoặc collection. */
@Injectable()
export class ContentViewService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  // ---------- Theo source (đối tác xem dữ liệu của chính mình) ----------

  async listSourceArticles(
    sourceId: string,
    q: { status?: string; language?: string; sourceType?: string; limit?: string; cursor?: string },
  ) {
    if (q.status && !STATUSES.includes(q.status)) throw new BadRequestException(`status must be one of ${STATUSES.join(', ')}`);
    const limit = clampLimit(q.limit);
    const { rows } = await this.pool.query(
      `SELECT a.id, a.source_type, a.external_id, a.language, a.title, a.category, a.status, a.source_version,
              a.pipeline_version, a.published_at, a.source_updated_at, a.updated_at,
              (SELECT COUNT(*)::int FROM article_chunks c WHERE c.article_id = a.id) AS chunk_count
         FROM articles a
        WHERE a.source_id=$1 AND ($2::text IS NULL OR a.status=$2) AND ($3::text IS NULL OR a.language=$3)
          AND ($4::text IS NULL OR a.source_type=$4) AND ($5::bigint IS NULL OR a.id < $5)
        ORDER BY a.id DESC LIMIT $6`,
      [sourceId, q.status ?? null, q.language ?? null, q.sourceType ?? null, parseCursor(q.cursor), limit + 1],
    );
    const page = rows.slice(0, limit);
    return {
      items: page.map((r) => ({
        id: Number(r.id),
        sourceType: r.source_type,
        externalId: r.external_id,
        language: r.language,
        title: r.title,
        category: r.category,
        status: r.status,
        version: Number(r.source_version),
        pipelineVersion: r.pipeline_version,
        chunkCount: r.chunk_count,
        publishedAt: r.published_at,
        sourceUpdatedAt: r.source_updated_at,
        indexedUpdatedAt: r.updated_at,
      })),
      nextCursor: rows.length > limit ? Number(page[page.length - 1].id) : null,
    };
  }

  /** Chi tiết một bài (mọi ngôn ngữ nếu không chỉ định), kèm các đoạn đã chia. */
  async sourceArticleDetail(
    sourceId: string,
    externalId: string,
    o: { sourceType?: string; language?: string; includeVectors?: boolean },
  ) {
    const { rows } = await this.pool.query(
      `SELECT id, source_type, external_id, language, title, content, summary, author, category, visibility,
              metadata, source_version, content_hash, indexed_hash, pipeline_version, status,
              published_at, source_updated_at, updated_at
         FROM articles
        WHERE source_id=$1 AND external_id=$2 AND ($3::text IS NULL OR source_type=$3) AND ($4::text IS NULL OR language=$4)
        ORDER BY language, id`,
      [sourceId, externalId, o.sourceType ?? null, o.language ?? null],
    );
    const items = [];
    for (const r of rows) {
      const chunks = await this.chunksOf(Number(r.id), !!o.includeVectors);
      items.push({
        id: Number(r.id),
        sourceType: r.source_type,
        externalId: r.external_id,
        language: r.language,
        title: r.title,
        summary: r.summary,
        author: r.author,
        category: r.category,
        visibility: r.visibility,
        metadata: r.metadata,
        status: r.status,
        version: Number(r.source_version),
        // true khi các đoạn bên dưới được tạo từ đúng nội dung hiện tại
        upToDate: r.indexed_hash !== null && r.indexed_hash === r.content_hash,
        pipelineVersion: r.pipeline_version,
        embeddingModel: getConfig().embeddingModel,
        publishedAt: r.published_at,
        sourceUpdatedAt: r.source_updated_at,
        content: r.content,
        chunkCount: chunks.length,
        chunks,
      });
    }
    return { items };
  }

  async sourceJob(sourceId: string, jobId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(jobId)) throw new BadRequestException('invalid job id');
    const { rows } = await this.pool.query(
      `SELECT id, external_id, operation, source_version, status, attempts, error_message, created_at, started_at, completed_at
         FROM ingestion_jobs WHERE id=$1 AND source_id=$2`,
      [jobId, sourceId],
    );
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id, externalId: r.external_id, operation: r.operation, version: Number(r.source_version),
      status: r.status, attempts: r.attempts, error: r.error_message,
      createdAt: r.created_at, startedAt: r.started_at, completedAt: r.completed_at,
    };
  }

  private async chunksOf(articleId: number, includeVectors: boolean) {
    const withVec = includeVectors
      ? await this.pool.query(`SELECT COUNT(*)::int AS n FROM article_chunks WHERE article_id=$1`, [articleId])
      : null;
    if (withVec && withVec.rows[0].n > MAX_VECTOR_CHUNKS) {
      throw new BadRequestException(`includeVectors is limited to articles with at most ${MAX_VECTOR_CHUNKS} chunks`);
    }
    const { rows } = await this.pool.query(
      `SELECT chunk_index, heading, content, length(content) AS chars${includeVectors ? ', embedding::text AS emb' : ''}
         FROM article_chunks WHERE article_id=$1 ORDER BY chunk_index`,
      [articleId],
    );
    const cfg = getConfig();
    return rows.map((c) => ({
      index: c.chunk_index,
      heading: c.heading,
      chars: c.chars,
      content: c.content,
      ...(includeVectors ? { embedding: { model: cfg.embeddingModel, dim: cfg.embeddingDim, vector: JSON.parse(c.emb) as number[] } } : {}),
    }));
  }

  // ---------- Theo collection (người quản lý chatbot xem chatbot đang đọc gì) ----------

  async listCollectionArticles(rules: ArticleFilters, q: { limit?: string; cursor?: string }, visibilities: string[]) {
    const limit = clampLimit(q.limit);
    const { rows } = await this.pool.query(
      `SELECT a.id, a.source_id, a.source_type, a.external_id, a.language, a.title, a.category, a.published_at,
              a.source_updated_at, (SELECT COUNT(*)::int FROM article_chunks c WHERE c.article_id = a.id) AS chunk_count
         FROM articles a
        WHERE a.status='indexed' AND a.visibility = ANY($1)
          AND ($2::text[] IS NULL OR a.language = ANY($2)) AND ($3::text[] IS NULL OR a.category = ANY($3))
          AND ($4::text[] IS NULL OR a.source_type = ANY($4)) AND ($5::text[] IS NULL OR a.source_id = ANY($5))
          AND ($6::text[] IS NULL OR a.metadata->'tags' ?| $6)
          AND ($7::bigint IS NULL OR a.id < $7)
        ORDER BY a.id DESC LIMIT $8`,
      [visibilities, nz(rules.languages), nz(rules.categories), nz(rules.sourceTypes), nz(rules.sourceIds),
        nz(rules.tags), parseCursor(q.cursor), limit + 1],
    );
    const page = rows.slice(0, limit);
    return {
      items: page.map((r) => ({
        id: Number(r.id),
        sourceId: r.source_id,
        sourceType: r.source_type,
        externalId: r.external_id,
        language: r.language,
        title: r.title,
        category: r.category,
        chunkCount: r.chunk_count,
        publishedAt: r.published_at,
        updatedAt: r.source_updated_at,
      })),
      nextCursor: rows.length > limit ? Number(page[page.length - 1].id) : null,
    };
  }
}
