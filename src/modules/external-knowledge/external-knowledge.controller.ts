import { rememberHits } from '../../common/citations';
import { LegacyRetrievalBodyDto, RetrievalBodyDto } from '../../common/dto';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { BadRequestException, Body, Controller, HttpCode, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ArticleFilters } from '../articles/articles.service';
import { CollectionKeyGuard, DifyKeyGuard } from '../auth/key.guards';
import { CollectionsService } from '../collections/collections.service';
import { Pool } from 'pg';
import { InjectPool } from '../../db/db.module';
import { isEvalQuery } from '../../common/eval-context';
import { SearchService } from '../search/search.service';

/** Cùng nguyên tắc với MCP: quyền xem do hệ thống ép, không nhận từ request. */
const VISIBILITIES = ['public'];

/**
 * External Knowledge API của Dify: Dify gọi `POST {API Endpoint}/retrieval`
 * với `Authorization: Bearer <API Key>` (dùng chung MCP_API_KEY).
 *
 * `knowledge_id` là slug của collection (mỗi chatbot một collection), hoặc `all` để tìm toàn kho.
 */
@ApiTags('Dify External Knowledge')
@ApiSecurity('bearer-key')
@Controller()
export class ExternalKnowledgeController {
  constructor(
    private readonly search: SearchService,
    private readonly collections: CollectionsService,
    @InjectPool() private readonly pool: Pool,
  ) {}

  /** Cách cũ: một link chung + khóa chung, chọn kho bằng knowledge_id. */
  @Post('retrieval')
  @UseGuards(DifyKeyGuard)
  @HttpCode(200)
  async retrieval(@Body() body: LegacyRetrievalBodyDto) {
    const query = typeof body?.query === 'string' ? body.query.trim() : '';
    // Dify chỉ coi là lỗi khi HTTP status khác 200, nên lỗi phải trả status thật.
    if (!query) throw new BadRequestException({ error_code: 400, error_msg: 'query is required' });

    const filters = await this.collections.resolve(String(body?.knowledge_id ?? ''));
    if (!filters) throw new NotFoundException({ error_code: 2001, error_msg: 'Knowledge base not found' });

    return this.run(query, filters, body);
  }

  /**
   * Mỗi chatbot một link + một khóa riêng: Dify điền API Endpoint = `http://host:3100/api/v1/kb/<slug>`.
   * Phạm vi tìm kiếm do collection quyết định; `knowledge_id` Dify gửi lên bị bỏ qua.
   */
  @Post('api/v1/kb/:slug/retrieval')
  @UseGuards(CollectionKeyGuard)
  @HttpCode(200)
  async collectionRetrieval(@Param('slug') slug: string, @Req() req: { collectionRules: ArticleFilters }, @Body() body: RetrievalBodyDto) {
    const query = typeof body?.query === 'string' ? body.query.trim() : '';
    if (!query) throw new BadRequestException({ error_code: 400, error_msg: 'query is required' });
    return this.run(query, req.collectionRules, body, slug);
  }

  private async run(query: string, filters: ArticleFilters, body: any, slug?: string) {
    const topK = Math.min(Math.max(Number(body?.retrieval_setting?.top_k) || 5, 1), 20);
    const threshold = Number(body?.retrieval_setting?.score_threshold) || 0;
    const hits = await this.search.search(query, topK, filters, VISIBILITIES);
    const kept = hits.filter((h) => h.similarity >= threshold);
    if (slug) rememberHits(slug, query, kept.map((h) => ({ articleId: h.articleId, title: h.title, url: h.url, similarity: h.similarity, chunk: h.chunkHash })), isEvalQuery(slug, query));
    // Ghi lại để biết chatbot nào bị hỏi mà không tìm được nội dung (không chặn câu trả lời nếu ghi lỗi).
    if (slug && !isEvalQuery(slug, query)) {
      void this.pool
        .query(`INSERT INTO retrieval_logs (collection_slug, query, hits, top_similarity) VALUES ($1,$2,$3,$4)`, [
          slug,
          query.slice(0, 1000),
          kept.length,
          hits[0] ? Math.max(...hits.map((h) => h.similarity)) : null,
        ])
        .catch(() => undefined);
    }
    return {
      records: kept
        .map((h) => ({
          // Dify thường chỉ đưa content cho LLM, nên kèm tên bài để biết thông tin thuộc sản phẩm nào.
          content: `${h.heading ? `${h.title} - ${h.heading}` : h.title}\n${h.content}`,
          score: h.similarity, // RRF score quá nhỏ để so với ngưỡng của Dify nên dùng cosine similarity
          title: h.heading ? `${h.title} - ${h.heading}` : h.title,
          metadata: {
            path: h.url ?? `article:${h.articleId}`,
            description: h.title,
            articleId: h.articleId,
            language: h.language,
            category: h.category,
            updatedAt: h.updatedAt,
          },
        })),
    };
  }
}
