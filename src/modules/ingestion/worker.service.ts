import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { InjectPool, toVector, withTx } from '../../db/db.module';
import { chunkHtml } from './chunker';
import { EmbedderService } from './embedder.service';

@Injectable()
export class WorkerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Worker');
  private timer?: NodeJS.Timeout;
  private running = false;
  private stopped = false;

  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly embedder: EmbedderService,
  ) {}

  onApplicationBootstrap() {
    const cfg = getConfig();
    if (!cfg.workerEnabled) return this.log.log('worker disabled');
    this.log.log(`worker started (poll ${cfg.workerPollMs}ms)`);
    this.timer = setInterval(() => void this.tick(), cfg.workerPollMs);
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
      await this.recoverStale();
      // xử lý liên tục đến khi hết job
      while (!this.stopped && (await this.runOne())) {
        /* next */
      }
    } catch (e) {
      this.log.error(`tick failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** Job kẹt ở 'processing' quá 10 phút (worker chết giữa chừng) thì trả về hàng đợi. */
  private async recoverStale() {
    await this.pool.query(
      `UPDATE ingestion_jobs SET status='pending'
        WHERE status='processing' AND started_at < NOW() - INTERVAL '10 minutes'`,
    );
  }

  private async runOne(): Promise<boolean> {
    const { rows } = await this.pool.query(
      `UPDATE ingestion_jobs SET status='processing', started_at=NOW(), attempts=attempts+1
        WHERE id = (SELECT id FROM ingestion_jobs WHERE status='pending' AND run_after <= NOW()
                     ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
        RETURNING id, article_id, attempts`,
    );
    const job = rows[0];
    if (!job) return false;
    try {
      await this.process(Number(job.article_id));
      await this.pool.query(`UPDATE ingestion_jobs SET status='done', completed_at=NOW(), error_message=NULL WHERE id=$1`, [job.id]);
    } catch (e) {
      const msg = (e as Error).message.slice(0, 1000);
      const cfg = getConfig();
      const final = job.attempts >= cfg.jobMaxAttempts;
      this.log.warn(`job ${job.id} attempt ${job.attempts} failed: ${msg}`);
      if (final) {
        await this.pool.query(`UPDATE ingestion_jobs SET status='failed', completed_at=NOW(), error_message=$2 WHERE id=$1`, [job.id, msg]);
        // chỉ đánh dấu bài 'failed' nếu chưa có bản index nào dùng được
        await this.pool.query(`UPDATE articles SET status='failed' WHERE id=$1 AND status='pending'`, [job.article_id]);
      } else {
        const backoffSec = Math.min(2 ** job.attempts * 5, 600);
        await this.pool.query(
          `UPDATE ingestion_jobs SET status='pending', error_message=$2, run_after=NOW() + make_interval(secs => $3) WHERE id=$1`,
          [job.id, msg, backoffSec],
        );
      }
    }
    return true;
  }

  private async process(articleId: number) {
    const cfg = getConfig();
    const a = (await this.pool.query(`SELECT * FROM articles WHERE id=$1`, [articleId])).rows[0];
    if (!a || a.status === 'deleted') return;
    // Job cũ của cùng bài mà bản hiện tại đã index xong rồi thì bỏ qua.
    if (a.status === 'indexed' && a.indexed_hash === a.content_hash && a.pipeline_version === cfg.pipelineVersion) return;

    const chunks = chunkHtml(a.content);
    if (!chunks.length && a.summary) chunks.push({ heading: null, content: a.summary });
    if (!chunks.length) throw new Error('Article has no indexable content');

    // Embed NGOÀI transaction; chunk cũ vẫn phục vụ tìm kiếm cho đến lúc swap.
    const vectors = await this.embedder.embed(
      chunks.map((c) => [a.title, c.heading, c.content].filter(Boolean).join('\n')),
    );

    await withTx(this.pool, async (c) => {
      // Khóa dòng bài để không đè lên lệnh xóa hoặc version mới hơn vừa tới.
      const cur = (await c.query(`SELECT content_hash, status FROM articles WHERE id=$1 FOR UPDATE`, [articleId])).rows[0];
      if (!cur || cur.status === 'deleted' || cur.content_hash !== a.content_hash) return; // đã có job mới hơn lo
      await c.query(`DELETE FROM article_chunks WHERE article_id=$1`, [articleId]);
      for (let i = 0; i < chunks.length; i++) {
        await c.query(
          `INSERT INTO article_chunks (article_id, chunk_index, heading, content, embedding)
           VALUES ($1,$2,$3,$4,$5::vector)`,
          [articleId, i, chunks[i].heading, chunks[i].content, toVector(vectors[i])],
        );
      }
      await c.query(
        `UPDATE articles SET status='indexed', indexed_hash=content_hash, pipeline_version=$2 WHERE id=$1`,
        [articleId, cfg.pipelineVersion],
      );
    });
  }
}
