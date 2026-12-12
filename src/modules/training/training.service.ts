import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { paginated, parseList, qs } from '../../common/pagination';
import { InjectPool } from '../../db/db.module';
import { SourcesService } from '../auth/sources.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { toIngestItem } from '../admin/manual-import';

export const TRAINING_SOURCES = ['feedback', 'unanswered', 'error', 'manual'] as const;
export const TRAINING_STATUSES = ['open', 'resolved', 'ignored'] as const;
/** Bài FAQ tạo từ hàng đợi mang sourceType này; thêm vào rules.sourceTypes của collection nếu collection đang lọc theo loại nguồn. */
export const FAQ_SOURCE_TYPE = 'faq';

const UNANSWERED_BELOW = 0.5;
const COLLECT_DAYS = 30;
const isStr = (v: unknown): v is string => typeof v === 'string';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ResolveInput {
  resolution?: string;
  note?: string;
  /** resolution = faq */
  sourceId?: string;
  question?: string;
  answer?: string;
  category?: string;
}

/**
 * Mỗi nguồn là một bộ thu thập: một câu SELECT trả về (collection_slug, query, query_key, occurrences, last_seen_at,
 * sample_message_id, payload). Thêm nguồn mới = thêm một phần tử vào đây, không phải đổi bảng hay API.
 */
const COLLECTORS: Record<string, string> = {
  feedback: `
    SELECT collection_slug, min(query) AS query, lower(trim(query)) AS query_key, count(*)::int AS occurrences,
           max(created_at) AS last_seen_at, (array_agg(id ORDER BY created_at DESC))[1] AS sample_message_id,
           jsonb_build_object('answer', (array_agg(answer ORDER BY created_at DESC))[1]) AS payload
      FROM chat_messages
     WHERE feedback = -1 AND created_at > NOW() - make_interval(days => $1)
     GROUP BY collection_slug, lower(trim(query))`,
  error: `
    SELECT collection_slug, min(query) AS query, lower(trim(query)) AS query_key, count(*)::int AS occurrences,
           max(created_at) AS last_seen_at, (array_agg(id ORDER BY created_at DESC))[1] AS sample_message_id,
           jsonb_build_object('error', (array_agg(error_message ORDER BY created_at DESC))[1]) AS payload
      FROM chat_messages
     WHERE status = 'error' AND created_at > NOW() - make_interval(days => $1)
     GROUP BY collection_slug, lower(trim(query))`,
  unanswered: `
    SELECT collection_slug, min(query) AS query, lower(trim(query)) AS query_key, count(*)::int AS occurrences,
           max(created_at) AS last_seen_at, NULL::uuid AS sample_message_id,
           jsonb_build_object('bestSimilarity', max(top_similarity)::float8) AS payload
      FROM retrieval_logs
     WHERE created_at > NOW() - make_interval(days => $1) AND (hits = 0 OR top_similarity < ${UNANSWERED_BELOW})
     GROUP BY collection_slug, lower(trim(query))`,
};

@Injectable()
export class TrainingService {
  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly sources: SourcesService,
    private readonly ingestion: IngestionService,
  ) {}

  /**
   * Đưa câu hỏi cần xử lý từ log vào hàng đợi. Chạy lại bao nhiêu lần cũng được: câu đã có thì chỉ cập nhật số lần gặp
   * (khi còn mở); câu đã xử lý hoặc đã bỏ qua không bị mở lại.
   */
  async collect(sources?: string[]) {
    const names = (sources?.length ? sources : Object.keys(COLLECTORS)).filter((s) => COLLECTORS[s]);
    if (!names.length) throw new BadRequestException(`source phải là một trong: ${Object.keys(COLLECTORS).join(', ')}`);
    const result: Record<string, number> = {};
    for (const source of names) {
      const { rowCount } = await this.pool.query(
        `INSERT INTO training_items (id, collection_slug, source, query, query_key, occurrences, last_seen_at, sample_message_id, payload)
         SELECT gen_random_uuid(), c.collection_slug, '${source}', c.query, c.query_key, c.occurrences, c.last_seen_at, c.sample_message_id, c.payload
           FROM (${COLLECTORS[source]}) c
         ON CONFLICT (collection_slug, source, query_key) DO UPDATE
            SET occurrences = EXCLUDED.occurrences, last_seen_at = EXCLUDED.last_seen_at,
                sample_message_id = EXCLUDED.sample_message_id, payload = EXCLUDED.payload
          WHERE training_items.status = 'open'`,
        [COLLECT_DAYS],
      );
      result[source] = rowCount ?? 0;
    }
    return { collected: result };
  }

  async list(q: Record<string, unknown>) {
    const p = parseList(q, { occurrences: 'occurrences', last: '"lastSeenAt"', created: '"createdAt"' }, 'occurrences.desc', 'id DESC');
    const status = qs(q.status) ?? 'open';
    if (status !== 'all' && !(TRAINING_STATUSES as readonly string[]).includes(status)) throw new BadRequestException('status không hợp lệ');
    const source = qs(q.source);
    if (source && !(TRAINING_SOURCES as readonly string[]).includes(source)) throw new BadRequestException('source không hợp lệ');
    const where = `($1::text IS NULL OR query ILIKE $1) AND ($2::text IS NULL OR collection_slug = $2)
       AND ($3::text IS NULL OR source = $3) AND ($4::text = 'all' OR status = $4)`;
    const params = [p.like, qs(q.slug), source, status];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT id, collection_slug AS slug, source, query, occurrences, last_seen_at AS "lastSeenAt",
                sample_message_id AS "sampleMessageId", payload, status, resolution, "resolution_ref" AS "resolutionRef",
                note, resolved_at AS "resolvedAt", created_at AS "createdAt"
           FROM training_items WHERE ${where} ORDER BY ${p.orderBy} LIMIT $5 OFFSET $6`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM training_items WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  async counts(slug?: string) {
    const { rows } = await this.pool.query(
      `SELECT status, source, count(*)::int AS n FROM training_items WHERE ($1::text IS NULL OR collection_slug = $1) GROUP BY status, source`,
      [slug || null],
    );
    return rows;
  }

  async add(body: { slug?: string; query?: string; note?: string }) {
    if (!isStr(body?.slug) || !body.slug.trim()) throw new BadRequestException('Thiếu slug');
    if (!isStr(body.query) || !body.query.trim()) throw new BadRequestException('Thiếu câu hỏi');
    const { rows } = await this.pool.query(
      `INSERT INTO training_items (id, collection_slug, source, query, query_key, note)
       VALUES ($1, $2, 'manual', $3, lower(trim($3)), $4)
       ON CONFLICT (collection_slug, source, query_key) DO UPDATE SET occurrences = training_items.occurrences + 1, last_seen_at = NOW()
       RETURNING id`,
      [randomUUID(), body.slug.trim(), body.query.trim().slice(0, 2000), isStr(body.note) ? body.note.slice(0, 2000) : null],
    );
    return { id: rows[0].id };
  }

  async resolve(id: string, body: ResolveInput) {
    if (!UUID_RE.test(id)) throw new BadRequestException('invalid id');
    const { rows } = await this.pool.query(`SELECT id, query, status FROM training_items WHERE id=$1`, [id]);
    const item = rows[0];
    if (!item) throw new NotFoundException('Không có mục này');
    if (item.status !== 'open') throw new BadRequestException('Mục này đã được xử lý');

    const resolution = body?.resolution;
    let status: 'resolved' | 'ignored';
    let ref: Record<string, unknown> | null = null;
    if (resolution === 'ignored') {
      status = 'ignored';
    } else if (resolution === 'faq') {
      status = 'resolved';
      ref = await this.createFaq(item.query, body);
    } else if (resolution === 'article_update') {
      status = 'resolved'; // người dùng đã tự sửa bài; chỉ ghi nhận
    } else {
      throw new BadRequestException('resolution phải là faq, article_update hoặc ignored');
    }
    await this.pool.query(
      `UPDATE training_items SET status=$2, resolution=$3, resolution_ref=$4, note=COALESCE($5, note), resolved_at=NOW() WHERE id=$1`,
      [id, status, resolution, ref ? JSON.stringify(ref) : null, isStr(body.note) ? body.note.slice(0, 2000) : null],
    );
    return { id, status, resolution, ref };
  }

  async reopen(id: string) {
    if (!UUID_RE.test(id)) throw new BadRequestException('invalid id');
    const { rowCount } = await this.pool.query(
      `UPDATE training_items SET status='open', resolution=NULL, resolution_ref=NULL, resolved_at=NULL WHERE id=$1 AND status <> 'open'`,
      [id],
    );
    if (!rowCount) throw new NotFoundException('Không có mục nào để mở lại');
    return { id, status: 'open' };
  }

  /** Tạo bài hỏi-đáp qua đúng luồng nhập tài liệu hiện có (chia đoạn, tạo embedding như mọi bài khác). */
  private async createFaq(originalQuery: string, body: ResolveInput) {
    if (!isStr(body.sourceId) || !body.sourceId) throw new BadRequestException('Thiếu sourceId: bài FAQ sẽ nằm ở nguồn nào?');
    if (!isStr(body.answer) || !body.answer.trim()) throw new BadRequestException('Thiếu câu trả lời chuẩn');
    const source = await this.sources.findActive(body.sourceId);
    if (!source) throw new NotFoundException('Nguồn không tồn tại hoặc đã tắt');
    const question = (isStr(body.question) && body.question.trim()) || originalQuery;
    const item = await toIngestItem({
      title: question,
      content: `Câu hỏi: ${question}\n\nTrả lời: ${body.answer.trim()}`,
      format: 'text',
      category: body.category,
      tags: ['faq'],
    });
    const [r] = await this.ingestion.ingest(source, FAQ_SOURCE_TYPE, [item]);
    if (r.status === 'failed') throw new BadRequestException(r.reason ?? 'Không tạo được bài FAQ');
    return { sourceId: source.source_id, externalId: r.id, jobId: r.jobId ?? null, ingest: r.status };
  }
}
