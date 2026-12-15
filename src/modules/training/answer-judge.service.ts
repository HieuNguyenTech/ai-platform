import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { decryptSecret } from '../../common/crypto';
import { InjectPool } from '../../db/db.module';
import { completeText, llmAvailable } from '../../common/llm';
import { JUDGE_SYSTEM, judgeInput, parseVerdict } from './answer-judge';
import { TrainingService } from './training.service';

const MAX_PARALLEL = 2;
const MAX_ATTEMPTS = 3;
const SWEEP_BATCH = 10;

/**
 * Nhờ model xem bot đã trả lời được câu hỏi chưa; câu "né / chưa có thông tin" được đưa thẳng vào hàng đợi huấn luyện.
 * Chạy nền sau mỗi lượt chat (không làm chậm khách) và quét bù định kỳ những tin chưa chấm.
 */
@Injectable()
export class AnswerJudgeService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Judge');
  private running = 0;
  private sweeping = false;
  private timer?: NodeJS.Timeout;

  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly training: TrainingService,
  ) {}

  private enabled() {
    return getConfig().judgeEnabled && llmAvailable();
  }

  /** Gọi ngay sau khi một lượt chat xong. Quá tải thì bỏ qua, lần quét bù sẽ lo. */
  schedule(messageId: string): void {
    if (!this.enabled() || this.running >= MAX_PARALLEL) return;
    this.running++;
    this.judge(messageId)
      .catch((e) => this.log.warn(`judge ${messageId}: ${e?.message ?? e}`))
      .finally(() => this.running--);
  }

  onApplicationBootstrap() {
    const ms = getConfig().trainingCollectMs;
    if (!ms || !this.enabled()) return;
    this.timer = setInterval(() => void this.sweep(), ms);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Chấm bù các tin gần đây chưa có kết quả (model lỗi, server khởi động lại giữa chừng...). */
  async sweep() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const { rows } = await this.pool.query(
        `SELECT id FROM chat_messages
          WHERE status = 'done' AND judged_at IS NULL AND judge_attempts < $1 AND answer <> '' AND feedback IS DISTINCT FROM -1
            AND created_at > NOW() - interval '3 days' AND created_at < NOW() - interval '1 minute'
          ORDER BY created_at DESC LIMIT $2`,
        [MAX_ATTEMPTS, SWEEP_BATCH],
      );
      for (const r of rows) await this.judge(r.id).catch((e) => this.log.warn(`sweep ${r.id}: ${e?.message ?? e}`));
    } finally {
      this.sweeping = false;
    }
  }

  private async judge(messageId: string) {
    const { rows } = await this.pool.query(
      `SELECT m.id, m.collection_slug AS slug, m.query, m.answer, m.status, m.feedback, c.dify_app_key_enc AS "keyEnc"
         FROM chat_messages m JOIN collections c ON c.slug = m.collection_slug
        WHERE m.id = $1 AND m.judged_at IS NULL`,
      [messageId],
    );
    const m = rows[0];
    if (!m || m.status !== 'done' || !m.answer) return;
    // Tin đã bị 👎 thì nguồn "feedback" đã lo.
    if (m.feedback === -1) return this.save(m.id, 'skipped', 'Đã có đánh giá thấp');

    let raw: string;
    try {
      const key = m.keyEnc ? decryptSecret(m.keyEnc) : '';
      raw = await completeText({ slug: m.slug, difyAppKey: key, system: JUDGE_SYSTEM, input: judgeInput(m.query, m.answer), userTag: `judge:${m.slug}`, timeoutMs: 45_000 });
    } catch (e) {
      await this.pool.query(`UPDATE chat_messages SET judge_attempts = judge_attempts + 1 WHERE id = $1`, [m.id]);
      throw e;
    }
    const v = parseVerdict(raw);
    if (!v) {
      await this.pool.query(`UPDATE chat_messages SET judge_attempts = judge_attempts + 1 WHERE id = $1`, [m.id]);
      return this.log.warn(`judge ${m.id}: không đọc được kết quả`);
    }
    await this.save(m.id, v.verdict, v.reason);
    if (v.verdict === 'deferred') await this.training.addFromMessage(m.id, undefined, { source: 'deferred', reason: v.reason });
  }

  private save(id: string, verdict: string, reason: string) {
    return this.pool.query(`UPDATE chat_messages SET answer_verdict = $2, verdict_reason = $3, judged_at = NOW() WHERE id = $1`, [id, verdict, reason || null]);
  }
}
