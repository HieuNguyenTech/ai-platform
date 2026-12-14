import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { markEvalQuery } from '../../common/eval-context';
import { slugScope } from '../../common/tenant';
import { paginated, parseList, qs } from '../../common/pagination';
import { InjectPool } from '../../db/db.module';
import { ChatSettingsService } from '../chat/chat-settings.service';
import { ChatService } from '../chat/chat.service';
import { CollectionsService } from '../collections/collections.service';
import { EmbedderService } from '../ingestion/embedder.service';
import { SearchService } from '../search/search.service';
import { cosine, diffRuns, score } from './score';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isStr = (v: unknown): v is string => typeof v === 'string';
/** Số case tối đa một lần chạy, và số câu hỏi chạy song song (mỗi câu là một lượt gọi Dify thật, có tốn token). */
const MAX_CASES_PER_RUN = 100;
const CONCURRENCY = 2;
/** Lần chạy treo quá lâu (process chết giữa chừng) thì coi là hỏng để cho phép chạy lại. */
const STALE_RUN_MINUTES = 30;
const VISIBILITIES = ['public'];

export interface CaseInput {
  slug?: string;
  question?: string;
  expectedAnswer?: string | null;
  mustInclude?: string[];
  mustNotInclude?: string[];
  enabled?: boolean;
  trainingItemId?: string | null;
}

interface CaseRow {
  id: string;
  question: string;
  expected_answer: string | null;
  must_include: string[];
  must_not_include: string[];
}

function cleanList(v: unknown, field: string): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new BadRequestException(`${field} phải là danh sách chuỗi`);
  const out = [...new Set(v.filter(isStr).map((s) => s.trim()).filter(Boolean))];
  if (out.length > 20 || out.some((s) => s.length > 200)) throw new BadRequestException(`${field}: tối đa 20 cụm, mỗi cụm 200 ký tự`);
  return out;
}

@Injectable()
export class EvaluationService {
  private readonly log = new Logger('Evaluation');

  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly chat: ChatService,
    private readonly settings: ChatSettingsService,
    private readonly collections: CollectionsService,
    private readonly search: SearchService,
    private readonly embedder: EmbedderService,
  ) {}

  // ---------- bộ test ----------

  async listCases(q: Record<string, unknown>) {
    const p = parseList(q, { created: 'created_at', question: 'question' }, 'created.desc');
    const where = `($1::text IS NULL OR question ILIKE $1) AND ($2::text IS NULL OR collection_slug = $2) AND ${slugScope('collection_slug')}`;
    const params = [p.like, qs(q.slug)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT id, collection_slug AS slug, question, expected_answer AS "expectedAnswer", must_include AS "mustInclude",
                must_not_include AS "mustNotInclude", enabled, training_item_id AS "trainingItemId", created_at AS "createdAt"
           FROM eval_cases WHERE ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM eval_cases WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  async createCase(body: CaseInput) {
    if (!isStr(body?.slug) || !body.slug.trim()) throw new BadRequestException('Thiếu slug');
    const v = this.validate(body);
    if (!(await this.collections.get(body.slug.trim()))) throw new NotFoundException('Chatbot không tồn tại');
    const trainingItemId = isStr(body.trainingItemId) && UUID_RE.test(body.trainingItemId) ? body.trainingItemId : null;
    const id = randomUUID();
    await this.pool.query(
      `INSERT INTO eval_cases (id, collection_slug, question, expected_answer, must_include, must_not_include, enabled, training_item_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, body.slug.trim(), v.question, v.expectedAnswer, v.mustInclude, v.mustNotInclude, body.enabled !== false, trainingItemId],
    );
    return { id };
  }

  async updateCase(id: string, body: CaseInput) {
    if (!UUID_RE.test(id)) throw new BadRequestException('invalid id');
    const v = this.validate(body);
    const { rowCount } = await this.pool.query(
      `UPDATE eval_cases SET question=$2, expected_answer=$3, must_include=$4, must_not_include=$5,
              enabled=COALESCE($6, enabled), updated_at=NOW() WHERE id=$1`,
      [id, v.question, v.expectedAnswer, v.mustInclude, v.mustNotInclude, typeof body.enabled === 'boolean' ? body.enabled : null],
    );
    if (!rowCount) throw new NotFoundException('Không có case này');
    return { id };
  }

  async deleteCase(id: string) {
    if (!UUID_RE.test(id)) throw new BadRequestException('invalid id');
    const { rowCount } = await this.pool.query(`DELETE FROM eval_cases WHERE id=$1`, [id]);
    if (!rowCount) throw new NotFoundException('Không có case này');
    return { id };
  }

  private validate(body: CaseInput) {
    if (!isStr(body?.question) || !body.question.trim()) throw new BadRequestException('Thiếu câu hỏi');
    if (body.question.length > 2000) throw new BadRequestException('Câu hỏi dài quá 2000 ký tự');
    const expected = isStr(body.expectedAnswer) ? body.expectedAnswer.trim().slice(0, 5000) : '';
    const mustInclude = cleanList(body.mustInclude, 'mustInclude');
    const mustNotInclude = cleanList(body.mustNotInclude, 'mustNotInclude');
    if (!expected && !mustInclude.length && !mustNotInclude.length) {
      throw new BadRequestException('Cần ít nhất một tiêu chí: đáp án mong đợi, cụm bắt buộc hoặc cụm bị cấm');
    }
    return { question: body.question.trim(), expectedAnswer: expected || null, mustInclude, mustNotInclude };
  }

  // ---------- chạy kiểm thử ----------

  /** Tạo lần chạy và chạy nền; trả về ngay mã lần chạy để giao diện theo dõi tiến độ. */
  async startRun(body: { slug?: string; label?: string; caseIds?: string[] }) {
    if (!isStr(body?.slug) || !body.slug.trim()) throw new BadRequestException('Thiếu slug');
    const slug = body.slug.trim();
    const cfg = getConfig();
    const rt = await this.settings.runtime(slug);
    if (!rt) throw new NotFoundException('Chatbot không tồn tại');
    if (!rt.chatEnabled || !rt.difyAppKey) throw new ServiceUnavailableException('Chatbot chưa được bật hoặc chưa có khóa Dify');
    if (!cfg.difyBaseUrl) throw new ServiceUnavailableException('DIFY_BASE_URL chưa được cấu hình');

    const ids = Array.isArray(body.caseIds) ? body.caseIds.filter((i) => isStr(i) && UUID_RE.test(i)) : null;
    const { rows: cases } = await this.pool.query<CaseRow>(
      `SELECT id, question, expected_answer, must_include, must_not_include FROM eval_cases
        WHERE collection_slug=$1 AND enabled AND ($2::uuid[] IS NULL OR id = ANY($2)) ORDER BY created_at LIMIT ${MAX_CASES_PER_RUN}`,
      [slug, ids],
    );
    if (!cases.length) throw new BadRequestException('Chatbot chưa có case nào đang bật để chạy');

    await this.pool.query(
      `UPDATE eval_runs SET status='failed', error_message='Bị treo, đã tự đóng', finished_at=NOW()
        WHERE status='running' AND started_at < NOW() - make_interval(mins => $1)`,
      [STALE_RUN_MINUTES],
    );
    const id = randomUUID();
    // Chỉ một lần chạy đang mở cho mỗi chatbot: chạy song song làm lệch độ trễ và tốn gấp đôi token.
    const ins = await this.pool.query(
      `INSERT INTO eval_runs (id, collection_slug, label, total, system_prompt)
       SELECT $1,$2,$3,$4,$5 WHERE NOT EXISTS (SELECT 1 FROM eval_runs WHERE collection_slug=$2 AND status='running')`,
      [id, slug, isStr(body.label) && body.label.trim() ? body.label.trim().slice(0, 200) : null, cases.length, rt.systemPrompt ?? null],
    );
    if (!ins.rowCount) throw new ConflictException('Chatbot này đang có một lần chạy chưa xong');

    void this.execute(id, slug, cases, rt.difyAppKey, rt.systemPrompt ?? null).catch(async (e) => {
      this.log.error(`run ${id} failed: ${(e as Error).message}`);
      await this.pool
        .query(`UPDATE eval_runs SET status='failed', error_message=$2, finished_at=NOW() WHERE id=$1`, [id, String((e as Error).message).slice(0, 1000)])
        .catch(() => undefined);
    });
    return { id, total: cases.length };
  }

  private async execute(runId: string, slug: string, cases: CaseRow[], difyAppKey: string, systemPrompt: string | null) {
    let next = 0;
    const lane = async () => {
      while (next < cases.length) await this.runCase(runId, slug, cases[next++], difyAppKey, systemPrompt);
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, cases.length) }, lane));
    await this.pool.query(
      `UPDATE eval_runs r SET status='done', finished_at=NOW(),
              avg_similarity = (SELECT avg(answer_similarity) FROM eval_results WHERE run_id=r.id),
              avg_latency_ms = (SELECT avg(latency_ms)::int FROM eval_results WHERE run_id=r.id AND error_message IS NULL)
        WHERE id=$1`,
      [runId],
    );
  }

  private async runCase(runId: string, slug: string, c: CaseRow, difyAppKey: string, systemPrompt: string | null) {
    let answer = '';
    let error: string | null = null;
    let latencyMs: number | null = null;
    let tokens: number | null = null;
    let hits: number | null = null;
    let top: number | null = null;
    let similarity: number | null = null;

    const release = markEvalQuery(slug, c.question);
    try {
      const r = await this.chat.askOnce({ difyAppKey, query: c.question, systemPrompt, userRef: `eval-${runId.slice(0, 8)}` }, AbortSignal.timeout(120_000));
      answer = r.answer;
      latencyMs = r.latencyMs;
      tokens = r.usage?.totalTokens ?? null;
    } catch (e) {
      error = String((e as Error).message ?? e).slice(0, 1000);
    } finally {
      release();
    }

    if (!error) {
      try {
        // Căn cứ: chạy lại đúng lượt tra cứu mà Dify dùng (cùng phạm vi kiến thức của chatbot).
        const filters = await this.collections.resolve(slug);
        if (filters) {
          const found = await this.search.search(c.question, 5, filters, VISIBILITIES);
          hits = found.length;
          top = found.length ? Math.max(...found.map((h) => h.similarity)) : null;
        }
        if (c.expected_answer && answer.trim()) {
          const [a, b] = await this.embedder.embed([answer, c.expected_answer]);
          similarity = cosine(a, b);
        } else if (c.expected_answer) {
          similarity = 0;
        }
      } catch (e) {
        error = `Không chấm được: ${String((e as Error).message ?? e).slice(0, 500)}`;
      }
    }

    const s = score({
      error,
      answer,
      mustInclude: c.must_include,
      mustNotInclude: c.must_not_include,
      answerSimilarity: c.expected_answer ? similarity : null,
      retrievalTopSimilarity: top,
      retrievalHits: hits,
    });
    await this.pool.query(
      `INSERT INTO eval_results (run_id, case_id, question, answer, error_message, retrieval_hits, retrieval_top_similarity, answer_similarity,
                                 missing, forbidden, passed, fail_reasons, latency_ms, total_tokens)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [runId, c.id, c.question, answer, error, hits, top, similarity, s.missing, s.forbidden, s.passed, s.failReasons, latencyMs, tokens],
    );
    await this.pool.query(
      `UPDATE eval_runs SET completed = completed + 1, passed = passed + $2, total_tokens = total_tokens + $3 WHERE id=$1`,
      [runId, s.passed ? 1 : 0, tokens ?? 0],
    );
  }

  // ---------- xem kết quả ----------

  async listRuns(q: Record<string, unknown>) {
    const p = parseList(q, { started: 'started_at', passed: 'passed' }, 'started.desc');
    const where = `($1::text IS NULL OR collection_slug = $1) AND ${slugScope('collection_slug')}`;
    const params = [qs(q.slug)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT id, collection_slug AS slug, label, status, total, completed, passed, avg_similarity AS "avgSimilarity",
                avg_latency_ms AS "avgLatencyMs", total_tokens AS "totalTokens", started_at AS "startedAt", finished_at AS "finishedAt"
           FROM eval_runs WHERE ${where} ORDER BY ${p.orderBy} LIMIT $2 OFFSET $3`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM eval_runs WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  /** Chi tiết một lần chạy, kèm so sánh với lần chạy xong gần nhất trước đó của cùng chatbot (case nào hỏng đi / được sửa). */
  async getRun(id: string) {
    if (!UUID_RE.test(id)) throw new BadRequestException('invalid id');
    const { rows } = await this.pool.query(
      `SELECT id, collection_slug AS slug, label, status, total, completed, passed, avg_similarity AS "avgSimilarity",
              avg_latency_ms AS "avgLatencyMs", total_tokens AS "totalTokens", system_prompt AS "systemPrompt",
              error_message AS "errorMessage", started_at AS "startedAt", finished_at AS "finishedAt"
         FROM eval_runs WHERE id=$1`,
      [id],
    );
    const run = rows[0];
    if (!run) throw new NotFoundException('Không có lần chạy này');

    const results = (
      await this.pool.query(
        `SELECT case_id AS "caseId", question, answer, error_message AS "errorMessage", retrieval_hits AS "retrievalHits",
                retrieval_top_similarity AS "retrievalTopSimilarity", answer_similarity AS "answerSimilarity", missing, forbidden,
                passed, fail_reasons AS "failReasons", latency_ms AS "latencyMs"
           FROM eval_results WHERE run_id=$1 ORDER BY passed, question`,
        [id],
      )
    ).rows;

    const prev = (
      await this.pool.query(
        `SELECT id, label, started_at AS "startedAt", passed, total, system_prompt AS "systemPrompt" FROM eval_runs
          WHERE collection_slug=$1 AND status='done' AND started_at < $2 AND id <> $3 ORDER BY started_at DESC LIMIT 1`,
        [run.slug, run.startedAt, id],
      )
    ).rows[0];
    let compare: { previous: Record<string, unknown>; regressed: string[]; fixed: string[]; promptChanged: boolean } | null = null;
    if (prev) {
      const prevResults = await this.pool.query(`SELECT case_id, passed FROM eval_results WHERE run_id=$1`, [prev.id]);
      const d = diffRuns(
        new Map(prevResults.rows.map((r) => [r.case_id as string, r.passed as boolean])),
        new Map(results.map((r) => [r.caseId as string, r.passed as boolean])),
      );
      const { systemPrompt: prevPrompt, ...previous } = prev;
      compare = { previous, regressed: d.regressed, fixed: d.fixed, promptChanged: (prevPrompt ?? '') !== (run.systemPrompt ?? '') };
    }
    return { ...run, results, compare };
  }

  async deleteRun(id: string) {
    if (!UUID_RE.test(id)) throw new BadRequestException('invalid id');
    const { rowCount } = await this.pool.query(`DELETE FROM eval_runs WHERE id=$1 AND status <> 'running'`, [id]);
    if (!rowCount) throw new NotFoundException('Không có lần chạy này, hoặc đang chạy');
    return { id };
  }
}
