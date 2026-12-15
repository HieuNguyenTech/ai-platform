import { BadRequestException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { getConfig } from '../../common/config';
import { slugScope } from '../../common/tenant';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { paginated, parseList, qs } from '../../common/pagination';
import { InjectPool } from '../../db/db.module';
import { SourcesService } from '../auth/sources.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { toIngestItem } from '../admin/manual-import';
import { CAUSES, classify } from './classify';
import { planFaq } from './faq-plan';
import type { ArticleFilters } from '../articles/articles.service';

export const TRAINING_SOURCES = ['feedback', 'unanswered', 'error', 'manual', 'deferred'] as const;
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
  // Bằng chứng truy xuất của lượt hỏi: log truy xuất cùng chatbot xảy ra ngay sau khi tin nhắn được tạo (ưu tiên log trùng câu hỏi).
  feedback: `
    SELECT m.collection_slug, min(m.query) AS query, lower(trim(m.query)) AS query_key, count(*)::int AS occurrences,
           max(m.created_at) AS last_seen_at, (array_agg(m.id ORDER BY m.created_at DESC))[1] AS sample_message_id,
           jsonb_build_object('answer', (array_agg(m.answer ORDER BY m.created_at DESC))[1]) AS payload,
           (array_agg(r.hits ORDER BY m.created_at DESC))[1] AS hits,
           (array_agg(r.top_similarity ORDER BY m.created_at DESC))[1]::float8 AS top_similarity
      FROM chat_messages m
      LEFT JOIN LATERAL (
        SELECT hits, top_similarity FROM retrieval_logs r
         WHERE r.collection_slug = m.collection_slug
           AND r.created_at BETWEEN m.created_at - interval '5 seconds' AND m.created_at + interval '2 minutes'
         ORDER BY (lower(trim(r.query)) = lower(trim(m.query))) DESC, abs(extract(epoch FROM r.created_at - m.created_at)) LIMIT 1
      ) r ON true
     WHERE m.feedback = -1 AND m.created_at > NOW() - make_interval(days => $1)
     GROUP BY m.collection_slug, lower(trim(m.query))`,
  error: `
    SELECT collection_slug, min(query) AS query, lower(trim(query)) AS query_key, count(*)::int AS occurrences,
           max(created_at) AS last_seen_at, (array_agg(id ORDER BY created_at DESC))[1] AS sample_message_id,
           jsonb_build_object('error', (array_agg(error_message ORDER BY created_at DESC))[1]) AS payload,
           NULL::int AS hits, NULL::float8 AS top_similarity
      FROM chat_messages
     WHERE status = 'error' AND created_at > NOW() - make_interval(days => $1)
     GROUP BY collection_slug, lower(trim(query))`,
  unanswered: `
    SELECT collection_slug, min(query) AS query, lower(trim(query)) AS query_key, count(*)::int AS occurrences,
           max(created_at) AS last_seen_at, NULL::uuid AS sample_message_id,
           jsonb_build_object('bestSimilarity', max(top_similarity)::float8) AS payload,
           min(hits)::int AS hits, max(top_similarity)::float8 AS top_similarity
      FROM retrieval_logs
     WHERE created_at > NOW() - make_interval(days => $1) AND (hits = 0 OR top_similarity < ${UNANSWERED_BELOW})
     GROUP BY collection_slug, lower(trim(query))`,
};

@Injectable()
export class TrainingService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Training');
  private timer?: NodeJS.Timeout;
  private collecting = false;

  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly sources: SourcesService,
    private readonly ingestion: IngestionService,
  ) {}

  /** Tự quét log theo chu kỳ để hàng đợi luôn mới mà không cần bấm nút. Quét là upsert nên nhiều bản chạy song song cũng an toàn. */
  onApplicationBootstrap() {
    const ms = getConfig().trainingCollectMs;
    if (!ms) return this.log.log('auto collect disabled');
    this.log.log(`auto collect every ${ms}ms`);
    this.timer = setInterval(() => void this.autoCollect(), ms);
    this.timer.unref();
    void this.autoCollect();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private async autoCollect() {
    if (this.collecting) return;
    this.collecting = true;
    try {
      await this.collect();
    } catch (e) {
      this.log.warn(`auto collect failed: ${(e as Error).message}`);
    } finally {
      this.collecting = false;
    }
  }

  /**
   * Đưa câu hỏi cần xử lý từ log vào hàng đợi. Chạy lại bao nhiêu lần cũng được: câu đã có thì chỉ cập nhật số lần gặp
   * (khi còn mở); câu đã xử lý hoặc đã bỏ qua không bị mở lại.
   */
  async collect(sources?: string[]) {
    const names = (sources?.length ? sources : Object.keys(COLLECTORS)).filter((s) => COLLECTORS[s]);
    if (!names.length) throw new BadRequestException(`source phải là một trong: ${Object.keys(COLLECTORS).join(', ')}`);
    const result: Record<string, number> = {};
    for (const source of names) {
      const { rows } = await this.pool.query(COLLECTORS[source], [COLLECT_DAYS]);
      if (!rows.length) {
        result[source] = 0;
        continue;
      }
      const items = rows.map((r) => {
        const c = classify({ source, hits: r.hits, topSimilarity: r.top_similarity });
        return {
          collection_slug: r.collection_slug, query: r.query, query_key: r.query_key, occurrences: r.occurrences,
          last_seen_at: r.last_seen_at, sample_message_id: r.sample_message_id, payload: r.payload,
          cause: c.cause, suggested_action: c.suggestedAction, evidence: c.evidence,
        };
      });
      const { rowCount } = await this.pool.query(
        `INSERT INTO training_items (id, collection_slug, source, query, query_key, occurrences, last_seen_at, sample_message_id, payload, cause, suggested_action, evidence)
         SELECT gen_random_uuid(), x.collection_slug, $2, x.query, x.query_key, x.occurrences, x.last_seen_at, x.sample_message_id, x.payload, x.cause, x.suggested_action, x.evidence
           FROM jsonb_to_recordset($1::jsonb) AS x(collection_slug text, query text, query_key text, occurrences int, last_seen_at timestamptz,
                                                   sample_message_id uuid, payload jsonb, cause text, suggested_action text, evidence jsonb)
         ON CONFLICT (collection_slug, source, query_key) DO UPDATE
            SET occurrences = EXCLUDED.occurrences, last_seen_at = EXCLUDED.last_seen_at, sample_message_id = EXCLUDED.sample_message_id,
                payload = EXCLUDED.payload, cause = EXCLUDED.cause, suggested_action = EXCLUDED.suggested_action, evidence = EXCLUDED.evidence
          WHERE training_items.status = 'open'`,
        [JSON.stringify(items), source],
      );
      result[source] = rowCount ?? 0;
    }
    return { collected: result };
  }

  async list(q: Record<string, unknown>) {
    const status = qs(q.status) ?? 'open';
    // Mặc định mới nhất trước: câu đang mở theo lần hỏi gần nhất, câu đã xử lý theo thời điểm xử lý (resolved_at rỗng ở mục đang mở nên không dùng cho 'all').
    const defaultSort = status === 'resolved' || status === 'ignored' ? 'resolved.desc' : 'last.desc';
    const p = parseList(q, { occurrences: 'occurrences', last: '"lastSeenAt"', created: '"createdAt"', resolved: '"resolvedAt"' }, defaultSort, 'id DESC');
    if (status !== 'all' && !(TRAINING_STATUSES as readonly string[]).includes(status)) throw new BadRequestException('status không hợp lệ');
    const source = qs(q.source);
    if (source && !(TRAINING_SOURCES as readonly string[]).includes(source)) throw new BadRequestException('source không hợp lệ');
    const cause = qs(q.cause);
    if (cause && !(CAUSES as readonly string[]).includes(cause)) throw new BadRequestException('cause không hợp lệ');
    const where = `($1::text IS NULL OR query ILIKE $1) AND ($2::text IS NULL OR collection_slug = $2)
       AND ($3::text IS NULL OR source = $3) AND ($4::text = 'all' OR status = $4) AND ($5::text IS NULL OR cause = $5)
       AND ${slugScope('collection_slug')}`;
    const params = [p.like, qs(q.slug), source, status, cause];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT id, collection_slug AS slug, source, query, occurrences, last_seen_at AS "lastSeenAt",
                sample_message_id AS "sampleMessageId", payload, status, resolution, "resolution_ref" AS "resolutionRef",
                note, resolved_at AS "resolvedAt", created_at AS "createdAt",
                cause, suggested_action AS "suggestedAction", evidence
           FROM training_items WHERE ${where} ORDER BY ${p.orderBy} LIMIT $6 OFFSET $7`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM training_items WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  async counts(slug?: string) {
    const { rows } = await this.pool.query(
      `SELECT status, source, count(*)::int AS n FROM training_items WHERE ($1::text IS NULL OR collection_slug = $1) AND ${slugScope('collection_slug')} GROUP BY status, source`,
      [slug || null],
    );
    return rows;
  }

  /** Tổng hợp các mục đang mở theo nguyên nhân kèm số lần hỏi: cho biết nên sửa kiến thức, prompt hay workflow trước. */
  async insights(slug?: string) {
    const { rows } = await this.pool.query(
      `SELECT COALESCE(cause, 'unknown') AS cause, suggested_action AS "suggestedAction",
              count(*)::int AS items, COALESCE(sum(occurrences), 0)::int AS occurrences
         FROM training_items WHERE status = 'open' AND ($1::text IS NULL OR collection_slug = $1) AND ${slugScope('collection_slug')}
        GROUP BY 1, 2 ORDER BY occurrences DESC`,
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

  /**
   * Quản trị viên tự đưa một lượt chat vào hàng đợi (vd. người dùng chấm nhầm 👍 hoặc quên chấm nên bộ thu thập tự động bỏ sót).
   * Giữ đủ ngữ cảnh như mục tự thu thập: câu bot đã trả lời, bằng chứng truy xuất và nguyên nhân dự đoán.
   * Câu đã có trong hàng đợi (dù từ nguồn nào) thì không tạo bản trùng, trả về mục sẵn có và trạng thái của nó.
   */
  async addFromMessage(messageId: string, note?: string, opts?: { source?: 'deferred'; reason?: string }) {
    if (!UUID_RE.test(messageId)) throw new BadRequestException('invalid messageId');
    const { rows } = await this.pool.query(
      `SELECT m.id, m.collection_slug AS slug, m.query, m.answer, m.status, m.error_message AS "errorMessage",
              r.hits, r.top_similarity::float8 AS "topSimilarity"
         FROM chat_messages m
         LEFT JOIN LATERAL (
           SELECT hits, top_similarity FROM retrieval_logs r
            WHERE r.collection_slug = m.collection_slug
              AND r.created_at BETWEEN m.created_at - interval '5 seconds' AND m.created_at + interval '2 minutes'
            ORDER BY (lower(trim(r.query)) = lower(trim(m.query))) DESC, abs(extract(epoch FROM r.created_at - m.created_at)) LIMIT 1
         ) r ON true
        WHERE m.id = $1 AND ${slugScope('m.collection_slug')}`,
      [messageId],
    );
    const m = rows[0];
    if (!m) throw new NotFoundException('Không có tin nhắn này');

    const existing = (
      await this.pool.query(
        `SELECT id, status FROM training_items WHERE collection_slug=$1 AND query_key = lower(trim($2)) ORDER BY (status = 'open') DESC, created_at DESC LIMIT 1`,
        [m.slug, m.query],
      )
    ).rows[0];
    if (existing) return { id: existing.id as string, status: existing.status as string, existed: true };

    // Admin xác định lượt này chưa tốt: phân loại như một lượt bị 👎 (hoặc lỗi nếu Dify báo lỗi).
    const source = opts?.source ?? 'manual';
    const c = classify({ source: source === 'deferred' ? 'deferred' : m.status === 'error' ? 'error' : 'feedback', hits: m.hits, topSimilarity: m.topSimilarity });
    const payload = m.status === 'error' ? { error: m.errorMessage } : { answer: m.answer, ...(opts?.reason ? { verdictReason: opts.reason } : {}) };
    const { rows: ins } = await this.pool.query(
      `INSERT INTO training_items (id, collection_slug, source, query, query_key, sample_message_id, payload, note, cause, suggested_action, evidence)
       VALUES ($1, $2, $10, $3, lower(trim($3)), $4, $5, $6, $7, $8, $9)
       ON CONFLICT (collection_slug, source, query_key) DO UPDATE SET last_seen_at = NOW()
       RETURNING id, status`,
      [randomUUID(), m.slug, String(m.query).slice(0, 2000), m.id, JSON.stringify(payload), isStr(note) && note.trim() ? note.trim().slice(0, 2000) : null, c.cause, c.suggestedAction, JSON.stringify(c.evidence), source],
    );
    return { id: ins[0].id as string, status: ins[0].status as string, existed: false };
  }

  async resolve(id: string, body: ResolveInput) {
    if (!UUID_RE.test(id)) throw new BadRequestException('invalid id');
    const { rows } = await this.pool.query(`SELECT id, query, status, collection_slug AS "slug" FROM training_items WHERE id=$1`, [id]);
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
      ref = await this.createFaq(item, body);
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

  /**
   * Tạo bài hỏi-đáp qua đúng luồng nhập tài liệu hiện có (chia đoạn, tạo embedding như mọi bài khác).
   * Bài được may theo luật của chatbot phát sinh câu hỏi để chắc chắn chatbot đó đọc được nó.
   */
  private async createFaq(training: { id: string; query: string; slug: string }, body: ResolveInput) {
    if (!isStr(body.sourceId) || !body.sourceId) throw new BadRequestException('Thiếu sourceId: bài FAQ sẽ nằm ở nguồn nào?');
    if (!isStr(body.answer) || !body.answer.trim()) throw new BadRequestException('Thiếu câu trả lời chuẩn');
    const source = await this.sources.findActive(body.sourceId);
    if (!source) throw new NotFoundException('Nguồn không tồn tại hoặc đã tắt');

    const { rows } = await this.pool.query(`SELECT rules FROM collections WHERE slug=$1`, [training.slug]);
    const rules = (rows[0]?.rules ?? {}) as ArticleFilters;
    const plan = planFaq(rules, { sourceId: source.source_id, category: body.category, faqType: FAQ_SOURCE_TYPE });

    const question = (isStr(body.question) && body.question.trim()) || training.query;
    const item = await toIngestItem({
      title: question,
      content: `Câu hỏi: ${question}\n\nTrả lời: ${body.answer.trim()}`,
      format: 'text',
      language: plan.language,
      category: plan.category ?? undefined,
      tags: plan.tags,
    });
    // Mã cố định theo mục huấn luyện: mở lại rồi tạo FAQ lần nữa thì cập nhật bài cũ, không tạo bản trùng.
    const [r] = await this.ingestion.ingest(source, plan.sourceType, [{ ...item, id: `faq-${training.id}` }]);
    if (r.status === 'failed') throw new BadRequestException(r.reason ?? 'Không tạo được bài FAQ');
    // question/answer được lưu lại để trang Huấn luyện hiện được bot đã được dạy câu trả lời nào.
    return { sourceId: source.source_id, sourceType: plan.sourceType, externalId: r.id, jobId: r.jobId ?? null, ingest: r.status, adjusted: plan.adjusted, question, answer: body.answer.trim() };
  }
}
