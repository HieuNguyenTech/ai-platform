import { statfs } from 'node:fs/promises';
import { CreateSourceDto, PutCollectionDto } from '../../common/dto';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { paginated, parseList, qs } from '../../common/pagination';
import { InjectPool } from '../../db/db.module';
import { AdminKeyGuard } from '../auth/key.guards';
import { SourcesService } from '../auth/sources.service';
import { CollectionsService, parseRules } from '../collections/collections.service';
import { CrawlScheduleService } from './schedule.service';

@ApiTags('Admin')
@ApiSecurity('admin-key')
@Controller('api/v1/admin')
@UseGuards(AdminKeyGuard)
export class AdminController {
  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly sources: SourcesService,
    private readonly collections: CollectionsService,
    private readonly schedules: CrawlScheduleService,
  ) {}

  @Get('sources/:id/schedules')
  schedulesForSource(@Param('id') id: string) { return this.schedules.list(id); }

  @Post('sources/:id/schedules')
  saveSchedule(@Param('id') id: string, @Body() body: any) { return this.schedules.save(id, body); }

  @Post('schedules/:scheduleId/disable')
  async disableSchedule(@Param('scheduleId') id: string) {
    const result = await this.schedules.disable(id);
    if (!result) throw new NotFoundException();
    return result;
  }

  @Delete('schedules/:scheduleId')
  async deleteSchedule(@Param('scheduleId') id: string) {
    if (!(await this.schedules.remove(id))) throw new NotFoundException();
    return { ok: true };
  }

  @Get('schedules/:scheduleId/runs')
  scheduleRuns(@Param('scheduleId') id: string) {
    return this.schedules.runs(id);
  }

  /** Tạo source mới. Secret chỉ hiển thị đúng một lần ở response này. */
  @Post('sources')
  async createSource(@Body() body: CreateSourceDto) {
    const { sourceId, name } = body ?? {};
    if (typeof sourceId !== 'string' || !/^[a-z0-9][a-z0-9_-]{1,99}$/.test(sourceId)) {
      throw new BadRequestException('sourceId must match [a-z0-9_-], 2-100 chars');
    }
    if (typeof name !== 'string' || !name.trim()) throw new BadRequestException('name is required');
    try {
      return await this.sources.create(sourceId, name);
    } catch (e: any) {
      if (e?.code === '23505') throw new BadRequestException('sourceId already exists');
      throw e;
    }
  }

  @Get('sources')
  listSources(@Query() q: Record<string, unknown>) {
    return this.sources.list(q);
  }

  @Put('sources/:id/status')
  async updateSourceStatus(@Param('id') id: string, @Body() body: { status?: string }) {
    const source = await this.sources.setStatus(id, body?.status);
    if (!source) throw new NotFoundException();
    return source;
  }

  @Put('sources/:id')
  async renameSource(@Param('id') id: string, @Body() body: { name?: string }) {
    const source = await this.sources.rename(id, body?.name);
    if (!source) throw new NotFoundException();
    return source;
  }

  @Delete('sources/:id')
  async deleteSource(@Param('id') id: string) {
    if (!(await this.sources.remove(id))) throw new NotFoundException();
    return { ok: true };
  }

  /** Chi tiết nguồn + thông số để sinh tài liệu tích hợp (không gồm secret). */
  @Get('sources/:id')
  async getSource(@Param('id') id: string) {
    const source = await this.sources.get(id);
    if (!source) throw new NotFoundException();
    const cfg = getConfig();
    return {
      ...source,
      integration: {
        baseUrl: cfg.publicBaseUrl,
        ingestPath: '/api/v1/ingest/articles',
        maxItemsPerRequest: cfg.maxItemsPerRequest,
        maxBodyMb: cfg.maxBodyMb,
        signatureWindowSec: cfg.signatureWindowSec,
      },
    };
  }

  @Put('sources/:id/review-config')
  async updateReviewConfig(@Param('id') id: string, @Body() body: { enabled?: boolean; prompt?: string | null; extractionSchema?: unknown }) {
    if (typeof body?.enabled !== 'boolean') throw new BadRequestException('enabled phải là boolean');
    if (body.extractionSchema != null && (typeof body.extractionSchema !== 'object' || Array.isArray(body.extractionSchema))) {
      throw new BadRequestException('extractionSchema phải là object JSON');
    }
    const saved = await this.sources.updateReview(id, {
      enabled: body.enabled,
      prompt: typeof body.prompt === 'string' && body.prompt.trim() ? body.prompt.trim() : null,
      schema: body.extractionSchema ?? {},
    });
    if (!saved) throw new NotFoundException();
    return saved;
  }

  /** Xem secret HMAC của nguồn (chỉ admin). */
  @Get('sources/:id/secret')
  async getSourceSecret(@Param('id') id: string) {
    const secret = await this.sources.secret(id);
    if (!secret) throw new NotFoundException();
    return { sourceId: id, secret };
  }

  /** Cấp secret mới; hệ thống nguồn phải cập nhật ngay, request ký bằng secret cũ bị từ chối. */
  @Post('sources/:id/rotate-secret')
  async rotateSourceSecret(@Param('id') id: string) {
    const secret = await this.sources.rotateSecret(id);
    if (!secret) throw new NotFoundException();
    return { sourceId: id, secret };
  }

  /** Tạo/sửa collection (một kho cho một chatbot). `slug` là Knowledge ID nhập trong Dify. */
  @Put('collections/:slug')
  async putCollection(@Param('slug') slug: string, @Body() body: PutCollectionDto) {
    if (!/^[a-z0-9][a-z0-9_-]{1,99}$/.test(slug) || slug === 'all') {
      throw new BadRequestException('slug must match [a-z0-9_-], 2-100 chars, and not be "all"');
    }
    if (typeof body?.name !== 'string' || !body.name.trim()) throw new BadRequestException('name is required');
    const rules = parseRules(body.rules);
    // An toàn mặc định: luật rỗng = đọc toàn bộ dữ liệu của mọi nguồn, nên phải chủ động xác nhận.
    if (!Object.keys(rules).length && body.allowAll !== true) {
      throw new BadRequestException('rules is empty: this collection would read ALL data. Add rules, or pass "allowAll": true to confirm.');
    }
    const saved = await this.collections.upsert(slug, body.name, rules);
    return {
      ...saved,
      matchingArticles: await this.collections.count(rules, saved.tenantId ?? null),
      // Dify: API Endpoint = <host>/api/v1/kb/<slug>, API Key = apiKey (chỉ hiện khi tạo mới)
      difyEndpointPath: `/api/v1/kb/${slug}`,
    };
  }

  /** Cấp khóa mới cho collection (khóa cũ mất hiệu lực ngay). */
  @Post('collections/:slug/rotate-key')
  async rotateKey(@Param('slug') slug: string) {
    const apiKey = await this.collections.rotateKey(slug);
    if (!apiKey) throw new NotFoundException();
    return { slug, apiKey };
  }

  @Get('collections')
  async listCollections(@Query() q: Record<string, unknown>) {
    const page = await this.collections.list(q);
    const data = await Promise.all(page.data.map(async (c) => ({ ...c, matchingArticles: await this.collections.count(c.rules, c.tenantId ?? null) })));
    return { ...page, data };
  }

  @Get('collections/:slug')
  async getCollection(@Param('slug') slug: string) {
    const c = await this.collections.get(slug);
    if (!c) throw new NotFoundException();
    return { ...c, matchingArticles: await this.collections.count(c.rules, c.tenantId ?? null) };
  }

  @Delete('collections/:slug')
  async deleteCollection(@Param('slug') slug: string) {
    if (!(await this.collections.remove(slug))) throw new NotFoundException();
    return { success: true };
  }

  /** Đặt giới hạn dung lượng (byte) của nguồn; null/0 = không giới hạn. */
  @Put('sources/:id/storage-limit')
  async setStorageLimit(@Param('id') id: string, @Body() body: { limitBytes?: number | null }) {
    const v = body?.limitBytes;
    if (v != null && (typeof v !== 'number' || !Number.isFinite(v) || v < 0)) throw new BadRequestException('limitBytes không hợp lệ');
    if (!(await this.sources.setStorageLimit(id, v ? Math.floor(v) : null))) throw new NotFoundException();
    return { ok: true };
  }

  /** Dung lượng server: DB (thực tế) và ổ đĩa của máy chạy API. */
  @Get('server')
  async server() {
    const [db, q, st] = await Promise.all([
      this.pool.query(`SELECT pg_database_size(current_database())::float8 AS db`),
      this.pool.query(
        `SELECT count(*)::int AS pending, COALESCE(EXTRACT(EPOCH FROM NOW() - min(created_at)), 0)::int AS "oldestSec"
           FROM ingestion_jobs WHERE status IN ('pending','processing')`,
      ),
      statfs(process.platform === 'win32' ? process.cwd() : '/'),
    ]);
    return {
      dbBytes: db.rows[0].db as number,
      queue: q.rows[0] as { pending: number; oldestSec: number },
      disk: { totalBytes: st.blocks * st.bsize, freeBytes: st.bavail * st.bsize },
    };
  }

  @Get('status')
  async status() {
    const [articles, jobs, perSource] = await Promise.all([
      this.pool.query(`SELECT status, COUNT(*)::int AS count FROM articles GROUP BY status`),
      this.pool.query(`SELECT status, COUNT(*)::int AS count FROM ingestion_jobs GROUP BY status`),
      this.pool.query(
        `SELECT source_id AS "sourceId", status, COUNT(*)::int AS count, MAX(updated_at) AS "lastUpdated"
           FROM articles GROUP BY source_id, status ORDER BY source_id`,
      ),
    ]);
    return { articles: articles.rows, jobs: jobs.rows, perSource: perSource.rows };
  }

  @Get('jobs/:id')
  async job(@Param('id') id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('invalid job id');
    const { rows } = await this.pool.query(`SELECT * FROM ingestion_jobs WHERE id=$1`, [id]);
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  @Get('jobs-failed')
  async failedJobs(@Query() q: Record<string, unknown>) {
    const p = parseList(q, { createdAt: 'created_at', attempts: 'attempts', sourceId: 'source_id' }, 'createdAt.desc', 'id');
    const where = `status='failed' AND ($1::text IS NULL OR external_id ILIKE $1 OR error_message ILIKE $1)
       AND ($2::text IS NULL OR source_id = $2)`;
    const params = [p.like, qs(q.sourceId)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT id, article_id, source_id, external_id, attempts, error_message, created_at
           FROM ingestion_jobs WHERE ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM ingestion_jobs WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  /** Xếp lại hàng đợi: bài có pipeline_version cũ, bài failed. Gọi sau khi đổi PIPELINE_VERSION. */
  @Post('reindex')
  async reindex() {
    const cfg = getConfig();
    const { rowCount } = await this.pool.query(
      `INSERT INTO ingestion_jobs (id, article_id, source_id, external_id, operation, source_version)
       SELECT gen_random_uuid(), a.id, a.source_id, a.external_id, 'reindex', a.source_version
         FROM articles a
        WHERE a.status <> 'deleted' AND (a.pipeline_version <> $1 OR a.status = 'failed')
          AND NOT EXISTS (SELECT 1 FROM ingestion_jobs j WHERE j.article_id = a.id AND j.status IN ('pending','processing'))`,
      [cfg.pipelineVersion],
    );
    return { queued: rowCount };
  }
}
