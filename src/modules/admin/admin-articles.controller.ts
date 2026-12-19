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
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { paginated, parseList, qs } from '../../common/pagination';
import { invalidateContent } from '../../common/cache';
import { sha256 } from '../../common/text';
import { InjectPool, toVector, withTx } from '../../db/db.module';
import { AdminKeyGuard } from '../auth/key.guards';
import { SourcesService } from '../auth/sources.service';
import { EmbedderService } from '../ingestion/embedder.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { crawl, crawlId } from './crawler';
import { MANUAL_SOURCE_TYPE, ManualDoc, toIngestItem } from './manual-import';
import { FAQ_SOURCE_TYPE } from '../training/training.service';
import { ReviewService } from './review.service';

const MAX_IMPORT_DOCS = 20;
const MAX_CRAWL_PAGES = 30;
const WEB_SOURCE_TYPE = 'web';
/** Loại tài liệu của nguồn: crawl từ website, nhập thủ công, hoặc đồng bộ từ hệ thống khác (mọi sourceType còn lại). */
const KINDS: Record<string, string> = {
  crawl: `a.source_type = '${WEB_SOURCE_TYPE}'`,
  manual: `a.source_type = '${MANUAL_SOURCE_TYPE}'`,
  faq: `a.source_type = '${FAQ_SOURCE_TYPE}'`,
  sync: `a.source_type NOT IN ('${WEB_SOURCE_TYPE}','${MANUAL_SOURCE_TYPE}','${FAQ_SOURCE_TYPE}')`,
};

const isStr = (v: unknown): v is string => typeof v === 'string';
const ID = (v: string) => {
  if (!/^\d+$/.test(v)) throw new BadRequestException('invalid article id');
  return Number(v);
};
const STATUSES = ['pending', 'indexed', 'failed', 'deleted'];

/** Quản trị bài viết: xem, sửa nội dung, xem và sửa các đoạn đã tạo embedding. */
@ApiTags('Admin')
@ApiSecurity('admin-key')
@Controller('api/v1/admin')
@UseGuards(AdminKeyGuard)
export class AdminArticlesController {
  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly embedder: EmbedderService,
    private readonly ingestion: IngestionService,
    private readonly sources: SourcesService,
    private readonly reviewer: ReviewService,
  ) {}

  /**
   * Nhập tài liệu thủ công vào một nguồn (không cần hệ thống nguồn ký request).
   * Mỗi tài liệu là một bài mới (sourceType "manual"), được chia đoạn và tạo embedding như bài đồng bộ.
   */
  @Post('sources/:id/import')
  async importDocs(@Param('id') sourceId: string, @Body() body: { documents?: ManualDoc[] }) {
    const source = await this.sources.findActive(sourceId);
    if (!source) throw new NotFoundException('Nguồn không tồn tại hoặc đã tắt');
    const docs = body?.documents;
    if (!Array.isArray(docs) || !docs.length) throw new BadRequestException('Cần ít nhất một tài liệu');
    if (docs.length > MAX_IMPORT_DOCS) throw new BadRequestException(`Tối đa ${MAX_IMPORT_DOCS} tài liệu mỗi lần`);
    const results = [];
    for (const doc of docs) {
      try {
        const item = await toIngestItem(doc);
        const [r] = await this.ingestion.ingest(source, MANUAL_SOURCE_TYPE, [item]);
        results.push({ title: item.title, ...r });
      } catch (e) {
        results.push({ title: String(doc?.title ?? ''), status: 'failed' as const, reason: (e as Error).message });
      }
    }
    return { results };
  }

  /**
   * Crawl nội dung từ website khác về nguồn này. Mỗi trang là một bài (sourceType "web", mã theo URL nên crawl lại là cập nhật),
   * lưu metadata.url để chatbot dẫn chứng khi trả lời bằng đúng trang đó.
   */
  @Post('sources/:id/crawl')
  async crawlSite(
    @Param('id') sourceId: string,
    @Body() body: { url?: string; mode?: 'page' | 'site'; maxPages?: number; category?: string; tags?: string[]; reviewPrompt?: string; aiReview?: boolean; preview?: boolean },
  ) {
    const source = await this.sources.findActive(sourceId);
    if (!source) throw new NotFoundException('Nguồn không tồn tại hoặc đã tắt');
    if (!isStr(body?.url) || !body.url.trim()) throw new BadRequestException('Cần nhập URL');
    const mode = body.mode === 'site' ? 'site' : 'page';
    const maxPages = mode === 'site' ? Math.min(Math.max(Number(body.maxPages) || 10, 1), MAX_CRAWL_PAGES) : 1;
    const category = isStr(body.category) && body.category.trim() ? body.category.trim() : null;
    const tags = Array.isArray(body.tags) ? body.tags.filter(isStr).map((t) => t.trim()).filter(Boolean) : [];
    const results: { url: string; title: string; content: string; status: string; reason?: string }[] = [];
    const { skipped } = await crawl(body.url.trim(), { mode, maxPages }, async (page) => {
      const now = new Date();
      const item = {
        id: crawlId(page.url),
        title: page.title,
        content: page.html,
        language: page.language === 'en' ? 'en' : 'vi',
        category,
        metadata: { crawled: true, url: page.url, ...(tags.length ? { tags } : {}) },
        publishedAt: now.toISOString(),
        updatedAt: now.toISOString(),
        version: now.getTime(),
      };
      if ((source as any).review_enabled || isStr(body.reviewPrompt)) {
        const review = await this.reviewer.review({ sourceId, url: page.url, title: page.title, content: page.html, prompt: isStr(body.reviewPrompt) ? body.reviewPrompt : (source as any).review_prompt, schema: (source as any).extraction_schema });
        if (!review.keep) {
          results.push({ url: page.url, title: page.title, content: page.html, status: 'rejected', reason: review.reason ?? 'AI loại nội dung' });
          return;
        }
        if (review.cleanContent) item.content = review.cleanContent;
      }
      if (body.preview) {
        results.push({ url: page.url, title: page.title, content: item.content, status: 'preview', reason: 'Chỉ xem thử, không lưu vào tài liệu' });
      } else {
        const [r] = await this.ingestion.ingest(source, WEB_SOURCE_TYPE, [item]);
        results.push({ url: page.url, title: page.title, content: page.html, ...r });
      }
    });
    for (const s of skipped) results.push({ url: s.url, title: '', content: '', status: 'failed', reason: s.reason });
    return { results };
  }

  /** Số bài (chưa xóa) theo từng loại tài liệu, để hiện trên các tab. */
  @Get('sources/:id/article-counts')
  async counts(@Param('id') sourceId: string) {
    const { rows } = await this.pool.query(
      `SELECT count(*) FILTER (WHERE ${KINDS.sync})::int AS sync,
              count(*) FILTER (WHERE ${KINDS.crawl})::int AS crawl,
              count(*) FILTER (WHERE ${KINDS.manual})::int AS manual,
              count(*) FILTER (WHERE ${KINDS.faq})::int AS faq
         FROM articles a WHERE a.source_id=$1 AND a.status <> 'deleted'`,
      [sourceId],
    );
    return rows[0] as { sync: number; crawl: number; manual: number; faq: number };
  }

  @Get('sources/:id/articles')
  async list(@Param('id') sourceId: string, @Query() q: Record<string, unknown>) {
    const p = parseList(
      q,
      { title: 'a.title', updatedAt: 'a.updated_at', language: 'a.language', status: 'a.status', chunks: '"chunkCount"', size: '"sizeBytes"' },
      'updatedAt.desc',
      'a.id DESC',
    );
    const status = qs(q.status);
    if (status && !STATUSES.includes(status)) throw new BadRequestException('invalid status');
    const kind = qs(q.kind);
    if (kind && !KINDS[kind]) throw new BadRequestException('invalid kind');
    const where = `a.source_id=$1 AND ($2::text IS NULL OR a.status=$2) AND ($3::text IS NULL OR a.language=$3)
       AND ($4::text IS NULL OR a.title ILIKE $4 OR a.external_id ILIKE $4)
       AND ($2::text IS NOT NULL OR a.status <> 'deleted')${kind ? ` AND ${KINDS[kind]}` : ''}`;
    const params = [sourceId, status, qs(q.language), p.like];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT a.id, a.external_id AS "externalId", a.source_type AS "sourceType", a.language, a.title,
                a.category, a.visibility, a.status, a.source_version AS "sourceVersion",
                a.updated_at AS "updatedAt", a.metadata->>'url' AS url,
                octet_length(a.content) AS "sizeBytes",
                (SELECT count(*)::int FROM article_chunks c WHERE c.article_id=a.id) AS "chunkCount"
           FROM articles a WHERE ${where}
          ORDER BY ${p.orderBy} LIMIT $5 OFFSET $6`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM articles a WHERE ${where}`, params),
    ]);
    return paginated(rows.rows.map((r) => ({ ...r, id: Number(r.id), sizeBytes: Number(r.sizeBytes) })), total.rows[0].n, p);
  }

  @Get('articles/:id')
  async get(@Param('id') idRaw: string) {
    const id = ID(idRaw);
    const { rows } = await this.pool.query(
      `SELECT id, source_id AS "sourceId", source_type AS "sourceType", external_id AS "externalId", language,
              title, content, octet_length(content) AS "sizeBytes", summary, author, category, visibility, metadata, status,
              source_version AS "sourceVersion", pipeline_version AS "pipelineVersion",
              content_hash = indexed_hash AS "upToDate", published_at AS "publishedAt",
              created_at AS "createdAt", updated_at AS "updatedAt"
         FROM articles WHERE id=$1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Không tìm thấy bài');
    const [chunks, job] = await Promise.all([
      this.pool.query(
        `SELECT chunk_index AS "index", heading, content, embedding::text AS emb, created_at AS "createdAt"
           FROM article_chunks WHERE article_id=$1 ORDER BY chunk_index`,
        [id],
      ),
      this.pool.query(
        `SELECT id, status, attempts, error_message AS "errorMessage", created_at AS "createdAt", completed_at AS "completedAt"
           FROM ingestion_jobs WHERE article_id=$1 ORDER BY created_at DESC LIMIT 1`,
        [id],
      ),
    ]);
    return {
      ...rows[0],
      id: Number(rows[0].id),
      sizeBytes: Number(rows[0].sizeBytes),
      chunks: chunks.rows.map(({ emb, ...c }) => ({ ...c, chars: c.content.length, embedding: preview(emb) })),
      lastJob: job.rows[0] ?? null,
    };
  }

  /** Sửa nội dung bài; bài được chia đoạn và tạo embedding lại. Nguồn gửi version mới hơn sẽ ghi đè. */
  @Put('articles/:id')
  async update(@Param('id') idRaw: string, @Body() body: any) {
    const id = ID(idRaw);
    if (!isStr(body?.title) || !body.title.trim()) throw new BadRequestException('Thiếu tiêu đề');
    if (!isStr(body?.content) || !body.content.trim()) throw new BadRequestException('Thiếu nội dung');
    return withTx(this.pool, async (c) => {
      const cur = (await c.query(`SELECT * FROM articles WHERE id=$1 FOR UPDATE`, [id])).rows[0];
      if (!cur) throw new NotFoundException('Không tìm thấy bài');
      if (cur.status === 'deleted') throw new BadRequestException('Bài đã bị xóa');
      const summary = isStr(body.summary) && body.summary.trim() ? body.summary : null;
      const category = isStr(body.category) && body.category.trim() ? body.category.trim() : null;
      const visibility = isStr(body.visibility) && body.visibility ? body.visibility : cur.visibility;
      const metadata = { ...(cur.metadata ?? {}) };
      if (Array.isArray(body.tags)) metadata.tags = body.tags.filter(isStr).map((t: string) => t.trim()).filter(Boolean);
      if (isStr(body.url)) {
        if (body.url.trim()) metadata.url = body.url.trim();
        else delete metadata.url;
      }
      // Cùng công thức hash với API ingest để lần gửi lại giống hệt không tạo job thừa.
      const hash = sha256(JSON.stringify([body.title, body.content, summary, category, visibility, metadata]));
      if (hash === cur.content_hash) return { changed: false };
      await c.query(
        `UPDATE articles SET title=$2, content=$3, summary=$4, category=$5, visibility=$6, metadata=$7,
                content_hash=$8, status='pending', updated_at=NOW() WHERE id=$1`,
        [id, body.title, body.content, summary, category, visibility, metadata, hash],
      );
      const jobId = randomUUID();
      await c.query(
        `INSERT INTO ingestion_jobs (id, article_id, source_id, external_id, operation, source_version)
         VALUES ($1,$2,$3,$4,'reindex',$5)`,
        [jobId, id, cur.source_id, cur.external_id, cur.source_version],
      );
      return { changed: true, jobId };
    });
  }

  /** Sửa một đoạn và tạo embedding lại ngay. Mất khi bài được chia đoạn lại (sửa bài, reindex, nguồn gửi bản mới). */
  @Put('articles/:id/chunks/:index')
  async updateChunk(@Param('id') idRaw: string, @Param('index') indexRaw: string, @Body() body: any) {
    const id = ID(idRaw);
    const index = Number(indexRaw);
    if (!Number.isInteger(index) || index < 0) throw new BadRequestException('invalid chunk index');
    if (!isStr(body?.content) || !body.content.trim()) throw new BadRequestException('Thiếu nội dung đoạn');
    const heading = isStr(body.heading) && body.heading.trim() ? body.heading.trim() : null;
    const a = (await this.pool.query(`SELECT title FROM articles WHERE id=$1`, [id])).rows[0];
    if (!a) throw new NotFoundException('Không tìm thấy bài');
    const [vector] = await this.embedder.embed([[a.title, heading, body.content].filter(Boolean).join('\n')]);
    const { rowCount } = await this.pool.query(
      `UPDATE article_chunks SET heading=$3, content=$4, embedding=$5::vector, embed_hash=NULL, created_at=NOW()
        WHERE article_id=$1 AND chunk_index=$2`,
      [id, index, heading, body.content, toVector(vector)],
    );
    if (!rowCount) throw new NotFoundException('Không tìm thấy đoạn');
    invalidateContent();
    return { ok: true, embedding: preview(toVector(vector)) };
  }

  @Post('articles/:id/reindex')
  async reindex(@Param('id') idRaw: string) {
    const id = ID(idRaw);
    const { rows } = await this.pool.query(
      `UPDATE articles SET indexed_hash=NULL, status=CASE WHEN status='deleted' THEN status ELSE 'pending' END
        WHERE id=$1 RETURNING source_id, external_id, source_version, status`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Không tìm thấy bài');
    if (rows[0].status === 'deleted') throw new BadRequestException('Bài đã bị xóa');
    const jobId = randomUUID();
    await this.pool.query(
      `INSERT INTO ingestion_jobs (id, article_id, source_id, external_id, operation, source_version)
       VALUES ($1,$2,$3,$4,'reindex',$5)`,
      [jobId, id, rows[0].source_id, rows[0].external_id, rows[0].source_version],
    );
    return { jobId };
  }

  /** Ẩn bài khỏi chatbot. Nguồn gửi lại version mới hơn sẽ khôi phục. */
  @Delete('articles/:id')
  async remove(@Param('id') idRaw: string) {
    const id = ID(idRaw);
    return withTx(this.pool, async (c) => {
      const { rowCount } = await c.query(
        `UPDATE articles SET status='deleted', deleted_at=NOW(), indexed_hash=NULL, updated_at=NOW() WHERE id=$1`,
        [id],
      );
      if (!rowCount) throw new NotFoundException('Không tìm thấy bài');
      await c.query(`DELETE FROM article_chunks WHERE article_id=$1`, [id]);
      invalidateContent();
      return { ok: true };
    });
  }
}

function preview(text: string) {
  const v = text.slice(1, -1).split(',').map(Number);
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return { dims: v.length, norm: Number(norm.toFixed(4)), head: v.slice(0, 12).map((x) => Number(x.toFixed(5))) };
}
