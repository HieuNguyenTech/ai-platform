import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import type { RetrievedHit } from '../../common/citations';
import { paginated, parseList, qs } from '../../common/pagination';
import { tenantScope } from '../../common/tenant';
import { InjectPool } from '../../db/db.module';
import { CollectionsService } from '../collections/collections.service';
import { MAX_QUESTION_CHARS, normalize } from './generate';

const MAX_SHOWN = 3;
/** Bài khớp dưới mức này coi như không liên quan (cùng mức "chưa trả lời được"). */
const MIN_SIMILARITY = 0.5;
const ARTICLES = `JOIN articles a ON a.id = q.article_id JOIN sources s ON s.source_id = a.source_id`;

@Injectable()
export class QuestionsService {
  private readonly log = new Logger(QuestionsService.name);

  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly collections: CollectionsService,
  ) {}

  /**
   * Gợi ý cho một lượt trả lời, từ các đoạn vừa tra được. Không gọi model. Câu thêm tay đứng trước, rồi câu của đúng đoạn,
   * rồi câu khác cùng bài. Lỗi chỉ làm mất gợi ý, không làm hỏng câu trả lời.
   */
  async suggest(slug: string, conversationId: string, hits: RetrievedHit[]): Promise<string[]> {
    try {
      const near = hits.filter((h) => h.similarity >= MIN_SIMILARITY).sort((a, b) => b.similarity - a.similarity);
      if (!near.length) return [];
      const articleIds = [...new Set(near.map((h) => h.articleId))];
      await this.enqueueStale(articleIds);
      const [found, asked] = await Promise.all([
        this.pool.query(
          `SELECT q.question FROM suggested_questions q JOIN articles a ON a.id = q.article_id
            WHERE q.article_id = ANY($1::bigint[]) AND q.status='active' AND a.status='indexed'
            ORDER BY (q.origin='manual') DESC, COALESCE(q.chunk_hash = ANY($2::text[]), FALSE) DESC,
                     array_position($1::bigint[], q.article_id), q.id
            LIMIT 30`,
          [articleIds, near.map((h) => h.chunk).filter(Boolean)],
        ),
        this.pool.query(`SELECT query FROM chat_messages WHERE conversation_id=$1 AND collection_slug=$2`, [conversationId, slug]),
      ]);
      const seen = new Set<string>(asked.rows.map((r) => normalize(r.query)));
      const out: string[] = [];
      for (const { question } of found.rows) {
        const key = normalize(question);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(question);
        if (out.length === MAX_SHOWN) break;
      }
      return out;
    } catch (e: any) {
      this.log.warn(`suggest ${slug}: ${e?.message ?? e}`);
      return [];
    }
  }

  /** Sinh bù theo nhu cầu: bài được tra đến mà chưa có câu hỏi cho bản nội dung hiện tại thì xếp hàng. */
  private async enqueueStale(articleIds: number[]) {
    await this.pool.query(
      `INSERT INTO question_jobs (article_id)
       SELECT id FROM articles WHERE id = ANY($1::bigint[]) AND status='indexed' AND questions_hash IS DISTINCT FROM content_hash
       ON CONFLICT (article_id) DO NOTHING`,
      [articleIds],
    );
  }

  async list(q: Record<string, unknown>) {
    const p = parseList(q, { question: 'q.question', article: 'a.title', createdAt: 'q.created_at' }, 'createdAt.desc', 'q.id DESC');
    const slug = qs(q.slug);
    const filters = slug ? await this.collections.resolve(slug) : {};
    if (!filters) throw new NotFoundException('Chatbot không tồn tại');
    const list = (a?: string[]) => (a?.length ? a : null);
    const where = `a.status <> 'deleted' AND ($1::text IS NULL OR q.question ILIKE $1 OR a.title ILIKE $1)
       AND ($2::bigint IS NULL OR q.article_id = $2) AND ($3::text IS NULL OR q.origin = $3) AND ($4::text IS NULL OR q.status = $4)
       AND ($5::text[] IS NULL OR a.language = ANY($5)) AND ($6::text[] IS NULL OR a.category = ANY($6))
       AND ($7::text[] IS NULL OR a.source_type = ANY($7)) AND ($8::text[] IS NULL OR a.source_id = ANY($8))
       AND ($9::text[] IS NULL OR a.metadata->'tags' ?| $9) AND ${tenantScope('s.tenant_id')}`;
    const params = [p.like, Number(qs(q.articleId)) || null, qs(q.origin), qs(q.status),
      list(filters.languages), list(filters.categories), list(filters.sourceTypes), list(filters.sourceIds), list(filters.tags)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT q.id::int, q.question, q.origin, q.status, q.answer_quote AS "answerQuote", q.article_id::int AS "articleId",
                a.title AS "articleTitle", a.source_id AS "sourceId", q.created_at AS "createdAt"
           FROM suggested_questions q ${ARTICLES} WHERE ${where} ORDER BY ${p.orderBy} LIMIT $10 OFFSET $11`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM suggested_questions q ${ARTICLES} WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  /** Bài để chọn khi thêm câu hỏi tay (20 bài khớp từ khóa). */
  async articles(q: Record<string, unknown>) {
    const p = parseList(q, { title: 'a.title' }, 'title.asc', 'a.id');
    const { rows } = await this.pool.query(
      `SELECT a.id::int, a.title FROM articles a JOIN sources s ON s.source_id = a.source_id
        WHERE a.status <> 'deleted' AND ($1::text IS NULL OR a.title ILIKE $1) AND ($2::text IS NULL OR a.source_id = $2) AND ${tenantScope('s.tenant_id')}
        ORDER BY ${p.orderBy} LIMIT 20`,
      [p.like, qs(q.sourceId)],
    );
    return rows as { id: number; title: string }[];
  }

  async add(articleId: unknown, question: unknown) {
    const text = this.clean(question);
    const id = Number(articleId);
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestException('Cần chọn bài');
    const { rows } = await this.unique(() =>
      this.pool.query(
        `INSERT INTO suggested_questions (article_id, question, origin)
         SELECT id, $2, 'manual' FROM articles WHERE id=$1 AND status <> 'deleted' RETURNING id::int`,
        [id, text],
      ),
    );
    if (!rows[0]) throw new NotFoundException('Không tìm thấy bài');
    return rows[0];
  }

  async update(id: number, input: { question?: unknown; status?: unknown }) {
    const text = input.question === undefined ? null : this.clean(input.question);
    const status = input.status === undefined ? null : String(input.status);
    if (status && status !== 'active' && status !== 'hidden') throw new BadRequestException('status phải là active hoặc hidden');
    const { rowCount } = await this.unique(() =>
      this.pool.query(
        `UPDATE suggested_questions SET question=COALESCE($2, question), edited = edited OR $2::text IS NOT NULL,
                status=COALESCE($3, status), updated_at=NOW() WHERE id=$1`,
        [id, text, status],
      ),
    );
    if (!rowCount) throw new NotFoundException('Không tìm thấy câu hỏi');
    return { ok: true };
  }

  /** Chỉ xóa câu thêm tay; câu tự sinh thì ẩn, vì xóa hẳn sẽ có thể bị sinh lại. */
  async remove(id: number) {
    const { rowCount } = await this.pool.query(`DELETE FROM suggested_questions WHERE id=$1 AND origin='manual'`, [id]);
    if (!rowCount) throw new BadRequestException('Chỉ xóa được câu thêm tay. Câu tự sinh hãy ẩn đi.');
    return { ok: true };
  }

  private clean(v: unknown): string {
    const text = typeof v === 'string' ? v.trim() : '';
    if (!text) throw new BadRequestException('Cần nhập câu hỏi');
    if (text.length > MAX_QUESTION_CHARS) throw new BadRequestException(`Câu hỏi dài quá ${MAX_QUESTION_CHARS} ký tự`);
    return text;
  }

  private async unique<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (e: any) {
      if (e?.code === '23505') throw new BadRequestException('Bài này đã có câu hỏi đó');
      throw e;
    }
  }
}
