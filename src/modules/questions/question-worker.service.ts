import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { decryptSecret } from '../../common/crypto';
import { completeText, llmAvailable } from '../../common/llm';
import { InjectPool, withTx } from '../../db/db.module';
import { CollectionsService } from '../collections/collections.service';
import { Chunk, groupChunks, Generated, parseQuestions, QUESTION_SYSTEM, questionInput } from './generate';

const POLL_MS = 5000;

/** Sinh câu hỏi gợi ý ở nền từ hàng đợi question_jobs. */
@Injectable()
export class QuestionWorkerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Questions');
  private timer?: NodeJS.Timeout;
  private running = false;
  private stopped = false;

  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly collections: CollectionsService,
  ) {}

  onApplicationBootstrap() {
    if (!getConfig().workerEnabled || !llmAvailable()) return;
    this.timer = setInterval(() => void this.tick(), POLL_MS);
  }

  async onApplicationShutdown() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    while (this.running) await new Promise((r) => setTimeout(r, 100));
  }

  private async tick() {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      await this.pool.query(`UPDATE question_jobs SET status='pending' WHERE status='processing' AND started_at < NOW() - INTERVAL '10 minutes'`);
      while (!this.stopped && (await this.runOne())) {
        /* job kế tiếp */
      }
    } catch (e) {
      this.log.error(`tick failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async runOne(): Promise<boolean> {
    const { rows } = await this.pool.query(
      `UPDATE question_jobs SET status='processing', started_at=NOW(), attempts=attempts+1
        WHERE article_id = (SELECT article_id FROM question_jobs WHERE status='pending' AND run_after <= NOW()
                             ORDER BY run_after FOR UPDATE SKIP LOCKED LIMIT 1)
        RETURNING article_id, attempts`,
    );
    const job = rows[0];
    if (!job) return false;
    try {
      await this.generate(job.article_id);
      // Bài vừa đổi trong lúc xử lý thì job đã về 'pending' và được giữ lại.
      await this.pool.query(`DELETE FROM question_jobs WHERE article_id=$1 AND status='processing'`, [job.article_id]);
    } catch (e) {
      const msg = (e as Error).message.slice(0, 1000);
      this.log.warn(`bài ${job.article_id} lần ${job.attempts} lỗi: ${msg}`);
      const final = job.attempts >= getConfig().jobMaxAttempts;
      await this.pool.query(
        `UPDATE question_jobs SET status=$2, error_message=$3, run_after=NOW() + make_interval(secs => $4) WHERE article_id=$1 AND status='processing'`,
        [job.article_id, final ? 'failed' : 'pending', msg, Math.min(2 ** job.attempts * 30, 3600)],
      );
    }
    return true;
  }

  /** Chatbot đã bật gợi ý và đang đọc bài này; không có thì không sinh (không tốn model vô ích). */
  private async chatbotFor(articleId: string): Promise<{ slug: string; difyAppKey: string } | null> {
    const { rows } = await this.pool.query(
      `SELECT slug, dify_app_key_enc FROM collections WHERE chat_enabled AND dify_app_key_enc IS NOT NULL AND widget->>'followUps'='true' ORDER BY id`,
    );
    for (const r of rows) {
      const f = await this.collections.resolve(r.slug);
      if (!f) continue;
      const list = (a?: string[]) => (a?.length ? a : null);
      const hit = await this.pool.query(
        `SELECT 1 FROM articles WHERE id=$1 AND visibility='public'
           AND ($2::text[] IS NULL OR language = ANY($2)) AND ($3::text[] IS NULL OR category = ANY($3))
           AND ($4::text[] IS NULL OR source_type = ANY($4)) AND ($5::text[] IS NULL OR source_id = ANY($5))
           AND ($6::text[] IS NULL OR metadata->'tags' ?| $6)`,
        [articleId, list(f.languages), list(f.categories), list(f.sourceTypes), list(f.sourceIds), list(f.tags)],
      );
      if (hit.rowCount) return { slug: r.slug, difyAppKey: decryptSecret(r.dify_app_key_enc) };
    }
    return null;
  }

  private async generate(articleId: string) {
    const a = (await this.pool.query(`SELECT title, metadata, content_hash, status, question_chunks FROM articles WHERE id=$1`, [articleId])).rows[0];
    if (!a || a.status !== 'indexed') return;
    const bot = await this.chatbotFor(articleId);
    if (!bot) return;
    const chunks: Chunk[] = (
      await this.pool.query(
        `SELECT embed_hash AS hash, heading, content FROM article_chunks WHERE article_id=$1 AND embed_hash IS NOT NULL ORDER BY chunk_index`,
        [articleId],
      )
    ).rows;
    const done = new Set<string>(a.question_chunks);
    const todo = chunks.filter((c) => !done.has(c.hash));
    const found: Generated[] = [];
    const isFaq = Array.isArray(a.metadata?.tags) && a.metadata.tags.includes('faq');
    if (isFaq && a.title.trim().endsWith('?')) {
      // Bài FAQ: tiêu đề đã là câu hỏi, không cần gọi model.
      if (todo[0]) found.push({ chunkHash: todo[0].hash, question: a.title.trim(), quote: '' });
    } else {
      for (const group of groupChunks(todo)) {
        const text = await completeText({ ...bot, system: QUESTION_SYSTEM, input: questionInput(a.title, group), userTag: 'questions', timeoutMs: 90_000 });
        found.push(...parseQuestions(text, group));
      }
    }
    const hashes = chunks.map((c) => c.hash);
    await withTx(this.pool, async (c) => {
      const cur = (await c.query(`SELECT content_hash FROM articles WHERE id=$1 FOR UPDATE`, [articleId])).rows[0];
      if (!cur || cur.content_hash !== a.content_hash) return; // đã có job mới hơn lo
      // Câu thêm tay, đã sửa hoặc đã ẩn được giữ lại.
      await c.query(
        `DELETE FROM suggested_questions WHERE article_id=$1 AND origin='auto' AND NOT edited AND status='active'
           AND NOT (chunk_hash = ANY($2::text[]))`,
        [articleId, hashes],
      );
      for (const q of found) {
        await c.query(
          `INSERT INTO suggested_questions (article_id, chunk_hash, question, answer_quote) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
          [articleId, q.chunkHash, q.question, q.quote || null],
        );
      }
      await c.query(`UPDATE articles SET question_chunks=$2, questions_hash=content_hash WHERE id=$1`, [articleId, hashes]);
    });
  }
}
