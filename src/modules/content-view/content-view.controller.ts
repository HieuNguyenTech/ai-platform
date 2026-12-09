import { SearchPreviewDto } from '../../common/dto';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { BadRequestException, Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ArticleFilters } from '../articles/articles.service';
import { CollectionKeyGuard } from '../auth/key.guards';
import { HmacGuard } from '../auth/hmac.guard';
import { Source } from '../auth/sources.service';
import { SearchService } from '../search/search.service';
import { ContentViewService } from './content-view.service';

/** Đối tác xem dữ liệu của chính source mình (xác thực HMAC như API đẩy). */
@ApiTags('Content view (HMAC)')
@ApiSecurity('hmac-source-id')
@ApiSecurity('hmac-timestamp')
@ApiSecurity('hmac-nonce')
@ApiSecurity('hmac-signature')
@Controller('api/v1/ingest')
@UseGuards(HmacGuard)
export class SourceViewController {
  constructor(private readonly view: ContentViewService) {}

  /** Danh sách bài đã đẩy, kèm trạng thái xử lý. Phân trang bằng `cursor`. */
  @Get('articles')
  list(
    @Req() req: { source: Source },
    @Query('status') status?: string,
    @Query('language') language?: string,
    @Query('sourceType') sourceType?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.view.listSourceArticles(req.source.source_id, { status, language, sourceType, limit, cursor });
  }

  /** Nội dung gốc + các đoạn đã chia. `includeVectors=true` để lấy cả vector embedding (giới hạn 50 đoạn/bài). */
  @Get('articles/:id')
  async detail(
    @Req() req: { source: Source },
    @Param('id') id: string,
    @Query('sourceType') sourceType?: string,
    @Query('language') language?: string,
    @Query('includeVectors') includeVectors?: string,
  ) {
    const res = await this.view.sourceArticleDetail(req.source.source_id, id, {
      sourceType, language, includeVectors: includeVectors === 'true',
    });
    if (!res.items.length) throw new NotFoundException('Article not found');
    return res;
  }

  @Get('jobs/:id')
  async job(@Req() req: { source: Source }, @Param('id') id: string) {
    const job = await this.view.sourceJob(req.source.source_id, id);
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }
}

/** Người quản lý chatbot xem chatbot đọc được gì và thử truy vấn (xác thực bằng khóa của collection). */
@ApiTags('Content view (collection key)')
@ApiSecurity('bearer-key')
@Controller('api/v1/kb/:slug')
@UseGuards(CollectionKeyGuard)
export class CollectionViewController {
  constructor(
    private readonly view: ContentViewService,
    private readonly search: SearchService,
  ) {}

  @Get('articles')
  list(@Req() req: { collectionRules: ArticleFilters }, @Query('limit') limit?: string, @Query('cursor') cursor?: string) {
    return this.view.listCollectionArticles(req.collectionRules, { limit, cursor }, ['public']);
  }

  /** Gõ thử một câu hỏi: xem chatbot sẽ lấy đoạn nào, điểm bao nhiêu, thuộc bài nào. */
  @Post('search-preview')
  @HttpCode(200)
  async preview(@Req() req: { collectionRules: ArticleFilters }, @Body() body: SearchPreviewDto) {
    const query = typeof body?.query === 'string' ? body.query.trim() : '';
    if (!query || query.length > 500) throw new BadRequestException('query is required (max 500 chars)');
    const topK = Math.min(Math.max(Number(body?.topK) || 5, 1), 10);
    const t0 = Date.now();
    const results = await this.search.search(query, topK, req.collectionRules, ['public']);
    return { query, topK, latencyMs: Date.now() - t0, results };
  }
}
