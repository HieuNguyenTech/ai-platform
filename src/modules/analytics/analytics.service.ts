import { BadRequestException, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { qs } from '../../common/pagination';
import { slugScope } from '../../common/tenant';
import { InjectPool } from '../../db/db.module';

/** Cùng ngưỡng với trang "Chưa trả lời được": độ giống cao nhất dưới mức này coi như chưa có nội dung trả lời. */
const UNANSWERED_BELOW = 0.5;
const MAX_DAYS = 90;

const rate = (n: number, d: number) => (d > 0 ? n / d : null);

@Injectable()
export class AnalyticsService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  /**
   * Tổng quan hoạt động của chatbot trong `days` ngày gần nhất (kèm kỳ liền trước để so sánh). Mọi truy vấn đều lọc theo
   * doanh nghiệp của người gọi (slugScope) nên một tài khoản doanh nghiệp chỉ thấy số liệu của chatbot mình.
   */
  async overview(q: Record<string, unknown>) {
    const days = Math.floor(Number(q.days) || 30);
    if (days < 1 || days > MAX_DAYS) throw new BadRequestException(`days: 1–${MAX_DAYS}`);
    const slug = qs(q.slug);
    const [totals, previous, daily, top, bots, unanswered, unansweredPrev, training, evaluation, tools] = await Promise.all([
      this.totals(slug, days, 0),
      this.totals(slug, days, days),
      this.daily(slug, days),
      this.topQuestions(slug, days),
      slug ? Promise.resolve([]) : this.byBot(days),
      this.unanswered(slug, days, 0),
      this.unanswered(slug, days, days),
      this.training(slug),
      this.evaluation(slug),
      this.tools(slug, days),
    ]);
    return {
      days,
      slug,
      totals: { ...totals, helpfulRate: rate(totals.helpful, totals.helpful + totals.unhelpful), errorRate: rate(totals.errors, totals.messages) },
      previous: { ...previous, helpfulRate: rate(previous.helpful, previous.helpful + previous.unhelpful), errorRate: rate(previous.errors, previous.messages) },
      unanswered: { ...unanswered, rate: rate(unanswered.unanswered, unanswered.total) },
      unansweredPrevious: { ...unansweredPrev, rate: rate(unansweredPrev.unanswered, unansweredPrev.total) },
      daily,
      topQuestions: top,
      bots,
      training,
      evaluation,
      tools,
    };
  }

  /** Cửa sổ [now - (offset+days), now - offset). offset = days cho kỳ trước. */
  private async totals(slug: string | null, days: number, offset: number) {
    const { rows } = await this.pool.query(
      `SELECT count(*)::int AS messages,
              count(DISTINCT m.conversation_id)::int AS conversations,
              count(DISTINCT c.user_ref)::int AS users,
              count(*) FILTER (WHERE m.status = 'error')::int AS errors,
              COALESCE(sum(m.total_tokens), 0)::float8 AS tokens,
              COALESCE(avg(m.latency_ms) FILTER (WHERE m.status = 'done'), 0)::float8 AS "avgLatencyMs",
              COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY m.latency_ms) FILTER (WHERE m.status = 'done'), 0)::float8 AS "p95LatencyMs",
              count(*) FILTER (WHERE m.feedback = 1)::int AS helpful,
              count(*) FILTER (WHERE m.feedback = -1)::int AS unhelpful
         FROM chat_messages m JOIN chat_conversations c ON c.id = m.conversation_id
        WHERE m.created_at >= NOW() - make_interval(days => $2) AND m.created_at < NOW() - make_interval(days => $3)
          AND ($1::text IS NULL OR m.collection_slug = $1) AND ${slugScope('m.collection_slug')}`,
      [slug, days + offset, offset],
    );
    return rows[0] as { messages: number; conversations: number; users: number; errors: number; tokens: number; avgLatencyMs: number; p95LatencyMs: number; helpful: number; unhelpful: number };
  }

  /** Mỗi ngày một dòng (kể cả ngày không có tin nhắn) để biểu đồ liền mạch. */
  private async daily(slug: string | null, days: number) {
    const { rows } = await this.pool.query(
      `SELECT to_char(d, 'YYYY-MM-DD') AS date,
              COALESCE(x.messages, 0)::int AS messages, COALESCE(x.conversations, 0)::int AS conversations,
              COALESCE(x.tokens, 0)::float8 AS tokens,
              COALESCE(x.prompt, 0)::float8 AS "promptTokens", COALESCE(x.completion, 0)::float8 AS "completionTokens", COALESCE(x.errors, 0)::int AS errors, COALESCE(x.unhelpful, 0)::int AS unhelpful
         FROM generate_series(CURRENT_DATE - ($2::int - 1), CURRENT_DATE, interval '1 day') d
         LEFT JOIN (
           SELECT m.created_at::date AS day, count(*) AS messages, count(DISTINCT m.conversation_id) AS conversations,
                  sum(m.total_tokens) AS tokens, sum(m.prompt_tokens) AS prompt, sum(m.completion_tokens) AS completion,
                  count(*) FILTER (WHERE m.status = 'error') AS errors,
                  count(*) FILTER (WHERE m.feedback = -1) AS unhelpful
             FROM chat_messages m
            WHERE m.created_at >= CURRENT_DATE - ($2::int - 1) AND ($1::text IS NULL OR m.collection_slug = $1) AND ${slugScope('m.collection_slug')}
            GROUP BY 1
         ) x ON x.day = d::date
        ORDER BY d`,
      [slug, days],
    );
    return rows;
  }

  /** Câu hỏi hay gặp nhất (gộp theo chữ thường, bỏ khoảng trắng thừa). */
  private async topQuestions(slug: string | null, days: number) {
    const { rows } = await this.pool.query(
      `SELECT min(m.query) AS query, count(*)::int AS count, count(*) FILTER (WHERE m.feedback = -1)::int AS unhelpful, max(m.created_at) AS "lastAt"
         FROM chat_messages m
        WHERE m.created_at >= NOW() - make_interval(days => $2) AND m.status = 'done'
          AND ($1::text IS NULL OR m.collection_slug = $1) AND ${slugScope('m.collection_slug')}
        GROUP BY lower(trim(m.query)) ORDER BY count(*) DESC, max(m.created_at) DESC LIMIT 10`,
      [slug, days],
    );
    return rows;
  }

  private async byBot(days: number) {
    const { rows } = await this.pool.query(
      `SELECT m.collection_slug AS slug, COALESCE(c.name, m.collection_slug) AS name, count(*)::int AS messages,
              count(*) FILTER (WHERE m.status = 'error')::int AS errors, COALESCE(sum(m.total_tokens), 0)::float8 AS tokens,
              count(*) FILTER (WHERE m.feedback = 1)::int AS helpful, count(*) FILTER (WHERE m.feedback = -1)::int AS unhelpful
         FROM chat_messages m LEFT JOIN collections c ON c.slug = m.collection_slug
        WHERE m.created_at >= NOW() - make_interval(days => $1) AND ${slugScope('m.collection_slug')}
        GROUP BY m.collection_slug, c.name ORDER BY messages DESC LIMIT 20`,
      [days],
    );
    return rows;
  }

  /** Số lượt tra cứu kho kiến thức và số lượt không tìm thấy gì đủ giống. */
  private async unanswered(slug: string | null, days: number, offset: number) {
    const { rows } = await this.pool.query(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE hits = 0 OR top_similarity < $4)::int AS unanswered
         FROM retrieval_logs
        WHERE created_at >= NOW() - make_interval(days => $2) AND created_at < NOW() - make_interval(days => $3)
          AND ($1::text IS NULL OR collection_slug = $1) AND ${slugScope('collection_slug')}`,
      [slug, days + offset, offset, UNANSWERED_BELOW],
    );
    return rows[0] as { total: number; unanswered: number };
  }

  /** Hàng đợi huấn luyện đang mở, theo nguyên nhân. */
  private async training(slug: string | null) {
    const { rows } = await this.pool.query(
      `SELECT COALESCE(cause, 'unknown') AS cause, count(*)::int AS items, COALESCE(sum(occurrences), 0)::int AS occurrences
         FROM training_items WHERE status = 'open' AND ($1::text IS NULL OR collection_slug = $1) AND ${slugScope('collection_slug')}
        GROUP BY 1 ORDER BY occurrences DESC`,
      [slug],
    );
    return { open: rows.reduce((n: number, r: { items: number }) => n + r.items, 0), byCause: rows };
  }

  /** Lần kiểm thử gần nhất đã xong của mỗi chatbot, kèm lần liền trước để thấy xu hướng. */
  private async evaluation(slug: string | null) {
    const { rows } = await this.pool.query(
      `SELECT r.collection_slug AS slug, COALESCE(c.name, r.collection_slug) AS name, r.label, r.passed, r.total, r.started_at AS "startedAt",
              (SELECT p.passed::float8 / NULLIF(p.total, 0) FROM eval_runs p
                WHERE p.collection_slug = r.collection_slug AND p.status = 'done' AND p.started_at < r.started_at
                ORDER BY p.started_at DESC LIMIT 1) AS "previousRate"
         FROM (SELECT DISTINCT ON (collection_slug) * FROM eval_runs WHERE status = 'done' AND ($1::text IS NULL OR collection_slug = $1)
                AND ${slugScope('collection_slug')} ORDER BY collection_slug, started_at DESC) r
         LEFT JOIN collections c ON c.slug = r.collection_slug
        ORDER BY r.started_at DESC LIMIT 20`,
      [slug],
    );
    return rows.map((r: { passed: number; total: number }) => ({ ...r, rate: rate(r.passed, r.total) }));
  }

  /** Lượt gọi công cụ do chatbot thực hiện (không tính gọi thử). */
  private async tools(slug: string | null, days: number) {
    const { rows } = await this.pool.query(
      `SELECT tool_name AS name, count(*)::int AS calls, count(*) FILTER (WHERE NOT ok)::int AS errors, COALESCE(avg(latency_ms), 0)::float8 AS "avgLatencyMs"
         FROM tool_calls
        WHERE source = 'bot' AND created_at >= NOW() - make_interval(days => $2) AND ($1::text IS NULL OR collection_slug = $1) AND ${slugScope('collection_slug')}
        GROUP BY tool_name ORDER BY calls DESC LIMIT 10`,
      [slug, days],
    );
    return rows;
  }
}
