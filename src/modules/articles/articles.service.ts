import { Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { parseBlocks, renderBlocks } from '../../common/html-blocks';
import { InjectPool } from '../../db/db.module';

/** Mỗi trường là danh sách cho phép (OR); bỏ trống = không lọc. Các trường kết hợp bằng AND. */
export interface ArticleFilters {
  languages?: string[];
  categories?: string[];
  sourceTypes?: string[];
  sourceIds?: string[];
  tags?: string[];
}

export const nz = (a?: string[]) => (a && a.length ? a : null);

/** `visibilities` luôn do tầng gọi (MCP/Dify) quyết định, không bao giờ lấy từ LLM. */
@Injectable()
export class ArticlesService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async get(id: number, visibilities: string[], filters: ArticleFilters = {}) {
    const { rows } = await this.pool.query(
      `SELECT id, source_id, source_type, external_id, language, title, content, summary, author, category,
              metadata, published_at, source_updated_at
         FROM articles a
        WHERE id=$1 AND status='indexed' AND visibility = ANY($2)
          AND ($3::text[] IS NULL OR language = ANY($3)) AND ($4::text[] IS NULL OR category = ANY($4))
          AND ($5::text[] IS NULL OR source_type = ANY($5)) AND ($6::text[] IS NULL OR source_id = ANY($6))
          AND ($7::text[] IS NULL OR metadata->'tags' ?| $7)`,
      [id, visibilities, nz(filters.languages), nz(filters.categories), nz(filters.sourceTypes),
        nz(filters.sourceIds), nz(filters.tags)],
    );
    return rows[0] ? this.shape(rows[0], true) : null;
  }

  async latest(limit: number, filters: ArticleFilters, visibilities: string[]) {
    const { rows } = await this.pool.query(
      `SELECT id, source_id, source_type, external_id, language, title, summary, author, category,
              metadata, published_at, source_updated_at
         FROM articles
        WHERE status='indexed' AND visibility = ANY($1)
          AND ($2::text[] IS NULL OR language = ANY($2)) AND ($3::text[] IS NULL OR category = ANY($3))
          AND ($4::text[] IS NULL OR source_type = ANY($4)) AND ($5::text[] IS NULL OR source_id = ANY($5))
          AND ($7::text[] IS NULL OR metadata->'tags' ?| $7)
        ORDER BY published_at DESC NULLS LAST, id DESC LIMIT $6`,
      [visibilities, nz(filters.languages), nz(filters.categories), nz(filters.sourceTypes),
        nz(filters.sourceIds), limit, nz(filters.tags)],
    );
    return rows.map((r) => this.shape(r, false));
  }

  private shape(r: any, withContent: boolean) {
    return {
      id: Number(r.id),
      title: r.title,
      language: r.language,
      category: r.category,
      author: r.author,
      summary: r.summary,
      url: r.metadata?.url ?? null,
      tags: r.metadata?.tags ?? [],
      publishedAt: r.published_at,
      updatedAt: r.source_updated_at,
      source: { sourceId: r.source_id, sourceType: r.source_type, externalId: r.external_id },
      ...(withContent ? { content: renderBlocks(parseBlocks(r.content)) } : {}),
    };
  }
}
