import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { InjectPool } from '../../db/db.module';
import { SourcesService } from '../auth/sources.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { crawl, crawlId } from './crawler';
import { ReviewService } from './review.service';

@Injectable()
export class CrawlScheduleService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('CrawlSchedule');
  private timer?: NodeJS.Timeout;
  private busy = false;

  constructor(@InjectPool() private readonly pool: Pool, private readonly sources: SourcesService, private readonly ingestion: IngestionService, private readonly reviewer: ReviewService) {}

  onApplicationBootstrap() { this.timer = setInterval(() => void this.tick(), 30_000); void this.tick(); }
  onApplicationShutdown() { if (this.timer) clearInterval(this.timer); }

  async save(sourceId: string, input: any) {
    const id = input.id || randomUUID();
    if (input.id) {
      const { rows } = await this.pool.query(
        `UPDATE crawl_schedules SET enabled=$2, time=$3, days=$4, url=$5, max_pages=$6, ai_review=$7, review_prompt=$8, keep_daily_versions=$9, updated_at=NOW() WHERE id=$1 AND source_id=$10 RETURNING *`,
        [id, input.enabled !== false, input.time || '02:00', input.days || 'daily', input.url, Math.min(30, Math.max(1, Number(input.maxPages) || 30)), input.aiReview !== false, input.reviewPrompt || null, input.keepDailyVersions !== false, sourceId]
      );
      return rows[0];
    }
    const { rows } = await this.pool.query(
      `INSERT INTO crawl_schedules (id, source_id, enabled, time, days, url, max_pages, ai_review, review_prompt, keep_daily_versions, next_run_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
       RETURNING *`,
      [id, sourceId, input.enabled !== false, input.time || '02:00', input.days || 'daily', input.url, Math.min(30, Math.max(1, Number(input.maxPages) || 30)), input.aiReview !== false, input.reviewPrompt || null, input.keepDailyVersions !== false],
    );
    return rows[0];
  }

  async list(sourceId: string) { return (await this.pool.query(`SELECT s.*, COUNT(r.id)::int AS run_count, MAX(r.started_at) AS last_run_at FROM crawl_schedules s LEFT JOIN crawl_schedule_runs r ON r.schedule_id=s.id WHERE s.source_id=$1 GROUP BY s.id ORDER BY s.created_at DESC`, [sourceId])).rows; }

  async runs(scheduleId: string) {
    return (await this.pool.query(`SELECT id, status, started_at, completed_at, result, error_message FROM crawl_schedule_runs WHERE schedule_id=$1 ORDER BY started_at DESC`, [scheduleId])).rows;
  }

  async disable(id: string) { return (await this.pool.query(`UPDATE crawl_schedules SET enabled=FALSE, updated_at=NOW() WHERE id=$1 RETURNING *`, [id])).rows[0] ?? null; }

  async remove(id: string) {
    const result = await this.pool.query(`DELETE FROM crawl_schedules WHERE id=$1`, [id]);
    return (result.rowCount ?? 0) > 0;
  }

  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const due = (await this.pool.query(`SELECT * FROM crawl_schedules WHERE enabled AND next_run_at <= NOW() ORDER BY next_run_at LIMIT 3`)).rows;
      for (const schedule of due) await this.run(schedule);
    } catch (e) { this.log.error((e as Error).message); } finally { this.busy = false; }
  }

  private async run(schedule: any) {
    const runId = randomUUID();
    await this.pool.query(`INSERT INTO crawl_schedule_runs(id,schedule_id) VALUES($1,$2)`, [runId, schedule.id]);
    try {
      const source = await this.sources.findActive(schedule.source_id);
      if (!source) throw new Error('Source không tồn tại hoặc đã tắt');
      const results: any[] = [];
      await crawl(schedule.url, { mode: 'site', maxPages: schedule.max_pages }, async (page) => {
        const now = new Date();
        const item = { id: crawlId(page.url), title: page.title, content: page.html, language: page.language === 'en' ? 'en' : 'vi', metadata: { crawled: true, url: page.url }, publishedAt: now.toISOString(), updatedAt: now.toISOString(), version: now.getTime() };
        if (schedule.ai_review) {
          const review = await this.reviewer.review({ sourceId: schedule.source_id, url: page.url, title: page.title, content: page.html, prompt: schedule.review_prompt, schema: {} });
          if (!review.keep) { results.push({ status: 'rejected', reason: review.reason, url: page.url }); return; }
          if (review.cleanContent) item.content = review.cleanContent;
        }
        results.push((await this.ingestion.ingest(source, 'web', [item]))[0]);
      });
      await this.pool.query(`UPDATE crawl_schedule_runs SET status='done', completed_at=NOW(), result=$2 WHERE id=$1`, [runId, JSON.stringify({ results })]);
      await this.pool.query(`UPDATE crawl_schedules SET next_run_at=NOW()+CASE days WHEN 'daily' THEN INTERVAL '1 day' WHEN 'weekly' THEN INTERVAL '7 days' WHEN 'biweekly' THEN INTERVAL '14 days' WHEN 'monthly' THEN INTERVAL '1 month' ELSE INTERVAL '1 day' END, updated_at=NOW() WHERE id=$1`, [schedule.id]);
    } catch (e) {
      await this.pool.query(`UPDATE crawl_schedule_runs SET status='failed', completed_at=NOW(), error_message=$2 WHERE id=$1`, [runId, (e as Error).message]);
      await this.pool.query(`UPDATE crawl_schedules SET next_run_at=NOW()+INTERVAL '1 hour' WHERE id=$1`, [schedule.id]);
    }
  }
}
