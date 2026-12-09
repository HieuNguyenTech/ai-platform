import { IngestBodyDto } from '../../common/dto';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { getConfig } from '../../common/config';
import { HmacGuard } from '../auth/hmac.guard';
import { Source } from '../auth/sources.service';
import { IngestionService } from './ingestion.service';

@ApiTags('Ingest (HMAC)')
@ApiSecurity('hmac-source-id')
@ApiSecurity('hmac-timestamp')
@ApiSecurity('hmac-nonce')
@ApiSecurity('hmac-signature')
@Controller('api/v1/ingest')
@UseGuards(HmacGuard)
export class IngestionController {
  constructor(private readonly ingestion: IngestionService) {}

  @Post('articles')
  @HttpCode(202)
  async ingest(@Req() req: { source: Source }, @Body() body: IngestBodyDto) {
    const { sourceId, sourceType, items } = body ?? {};
    if (sourceId !== req.source.source_id) throw new BadRequestException('sourceId does not match X-Source-Id');
    if (typeof sourceType !== 'string' || !sourceType) throw new BadRequestException('sourceType is required');
    if (!Array.isArray(items) || !items.length) throw new BadRequestException('items must be a non-empty array');
    const max = getConfig().maxItemsPerRequest;
    if (items.length > max) throw new BadRequestException(`At most ${max} items per request`);

    const results = await this.ingestion.ingest(req.source, sourceType, items);
    const count = (s: string) => results.filter((r) => r.status === s).length;
    return {
      success: count('failed') === 0,
      accepted: count('accepted'),
      ignored: count('ignored'),
      failed: count('failed'),
      items: results,
    };
  }

  @Delete('articles/:id')
  async remove(
    @Req() req: { source: Source },
    @Param('id') id: string,
    @Query('sourceType') sourceType: string,
    @Query('version') version: string,
    @Query('language') language?: string,
  ) {
    if (!sourceType) throw new BadRequestException('sourceType is required');
    if (!Number.isFinite(Number(version))) throw new BadRequestException('version must be a number');
    if (req.source.allowed_types.length && !req.source.allowed_types.includes(sourceType)) {
      throw new BadRequestException('sourceType not allowed for this source');
    }
    const items = await this.ingestion.remove(req.source.source_id, sourceType, id, Number(version), language);
    return { success: true, items };
  }
}
