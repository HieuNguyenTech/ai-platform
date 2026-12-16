import { BadRequestException, Body, Controller, HttpCode, Module, Post, Req, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Pool } from 'pg';
import { InjectPool } from '../../db/db.module';
import { ArticleFilters } from '../articles/articles.service';
import { CollectionKeyGuard } from '../auth/key.guards';
import { CollectionsModule } from '../collections/collections.module';
import { DealerList, mergeDealers, recommendDealers, splitProducts } from './dealers';

/** Công cụ cho Dify: đại lý gần một địa điểm, lấy từ các file danh sách mà chatbot được đọc. */
@ApiTags('Dealers')
@ApiSecurity('bearer-key')
@Controller('api/v1/dealers/:slug')
export class DealersController {
  constructor(@InjectPool() private readonly pool: Pool) {}

  @Post('nearest')
  @UseGuards(CollectionKeyGuard)
  @HttpCode(200)
  async nearest(@Req() req: { collectionRules: ArticleFilters }, @Body() body: { place?: unknown; limit?: unknown; product?: unknown }) {
    const place = typeof body?.place === 'string' ? body.place.trim() : '';
    if (!place || place.length > 200) throw new BadRequestException('Thiếu tham số place (tối đa 200 ký tự)');
    const limit = Math.min(Math.max(Math.trunc(Number(body.limit)) || 3, 1), 5);
    const products = typeof body.product === 'string' ? splitProducts(body.product.slice(0, 200)).slice(0, 5) : [];
    const dealers = mergeDealers(await this.lists(req.collectionRules));
    if (!dealers.length) return { ok: false, reason: 'no_data', message: 'Chưa có danh sách đại lý.' };
    return recommendDealers(place, dealers, products, limit);
  }

  private async lists(f: ArticleFilters): Promise<DealerList[]> {
    const any = (v?: string[]) => (v?.length ? v : null);
    const { rows } = await this.pool.query(
      `SELECT title, metadata->'dealers' AS dealers FROM articles
        WHERE metadata ? 'dealers' AND status <> 'deleted' AND visibility = 'public'
          AND ($1::text[] IS NULL OR language = ANY($1)) AND ($2::text[] IS NULL OR category = ANY($2))
          AND ($3::text[] IS NULL OR source_type = ANY($3)) AND ($4::text[] IS NULL OR source_id = ANY($4))
          AND ($5::text[] IS NULL OR metadata->'tags' ?| $5)
        ORDER BY source_updated_at DESC NULLS LAST, id DESC LIMIT 200`,
      [any(f.languages), any(f.categories), any(f.sourceTypes), any(f.sourceIds), any(f.tags)],
    );
    return rows;
  }
}

@Module({ imports: [CollectionsModule], controllers: [DealersController] })
export class DealersModule {}
