import { Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { searchCache } from '../../common/cache';
import { getConfig } from '../../common/config';
import { InjectPool, toVector } from '../../db/db.module';
import { EmbedderService } from '../ingestion/embedder.service';
import { ArticleFilters, nz } from '../articles/articles.service';

const CANDIDATES = 50;
const RRF_K = 60;

export interface SearchHit {
  articleId: number;
  title: string;
  heading: string | null;
  content: string;
  similarity: number;
  score: number;
  url: string | null;
  language: string;
  category: string | null;
  updatedAt: Date | null;
  chunkHash: string | null;
}

@Injectable()
export class SearchService {
  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly embedder: EmbedderService,
  ) {}

  /**
   * Hybrid: pgvector cosine + keyword (tsvector), gộp bằng Reciprocal Rank Fusion.
   * Nhánh từ khóa có trọng số thấp (KEYWORD_WEIGHT): câu hỏi tự nhiên chứa nhiều từ phổ biến nên
   * ngữ nghĩa phải là chính, từ khóa chỉ hỗ trợ khi trùng từ hiếm (mã sản phẩm, tên riêng).
   */
  async search(rawQuery: string, topK: number, filters: ArticleFilters, visibilities: string[]): Promise<SearchHit[]> {
    // Máy Mac/iOS có thể gửi dấu tiếng Việt ở dạng tách rời, làm vỡ từ khóa; kho lưu dạng dựng sẵn.
    const query = rawQuery.normalize('NFC');
    const key = JSON.stringify([query.trim().toLowerCase(), topK, filters, visibilities]);
    return searchCache.wrap(key, () => this.run(query, topK, filters, visibilities));
  }

  private async run(query: string, topK: number, filters: ArticleFilters, visibilities: string[]): Promise<SearchHit[]> {
    const vec = toVector(await this.embedder.embedOne(query));
    // Chỉ giữ chữ/số nên an toàn khi ghép vào to_tsquery; OR để câu hỏi dài vẫn khớp.
    const tokens = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].slice(0, 20);
    const tsq = tokens.join(' | ');

    const base = `FROM article_chunks c JOIN articles a ON a.id = c.article_id
       WHERE a.status='indexed' AND a.visibility = ANY($2)
         AND ($3::text[] IS NULL OR a.language = ANY($3)) AND ($4::text[] IS NULL OR a.category = ANY($4))
         AND ($5::text[] IS NULL OR a.source_type = ANY($5)) AND ($6::text[] IS NULL OR a.source_id = ANY($6))
         AND ($9::text[] IS NULL OR a.metadata->'tags' ?| $9)`;

    // Lọc hẹp có thể làm index HNSW trả thiếu kết quả; quét lặp (pgvector >= 0.8) khắc phục. Bản cũ thì bỏ qua.
    await this.pool.query(`SET hnsw.iterative_scan = relaxed_order`).catch(() => undefined);

    const { rows } = await this.pool.query(
      `WITH v AS (
         SELECT c.id, ROW_NUMBER() OVER (ORDER BY c.embedding <=> $1::vector) AS rnk ${base}
          ORDER BY c.embedding <=> $1::vector LIMIT ${CANDIDATES}
       ), k AS (
         SELECT c.id, ROW_NUMBER() OVER (ORDER BY ts_rank(c.tsv, to_tsquery('simple', immutable_unaccent($7))) DESC) AS rnk
           ${base}
            AND c.tsv @@ to_tsquery('simple', immutable_unaccent($7))
          ORDER BY ts_rank(c.tsv, to_tsquery('simple', immutable_unaccent($7))) DESC LIMIT ${CANDIDATES}
       )
       SELECT c.article_id, c.embed_hash, c.heading, c.content, a.title, a.language, a.category, a.metadata, a.source_updated_at,
              1 - (c.embedding <=> $1::vector) AS similarity,
              COALESCE(1.0/(${RRF_K}+v.rnk),0) + $10::float8 * COALESCE(1.0/(${RRF_K}+k.rnk),0) AS score
         FROM (SELECT id FROM v UNION SELECT id FROM k) ids
         JOIN article_chunks c ON c.id = ids.id
         JOIN articles a ON a.id = c.article_id
         LEFT JOIN v ON v.id = c.id
         LEFT JOIN k ON k.id = c.id
        ORDER BY score DESC LIMIT $8`,
      [vec, visibilities, nz(filters.languages), nz(filters.categories), nz(filters.sourceTypes),
        nz(filters.sourceIds), tsq || 'zzzzzzzzzz', topK, nz(filters.tags), getConfig().keywordWeight],
    );

    return rows.map((r) => ({
      articleId: Number(r.article_id),
      title: r.title,
      heading: r.heading,
      content: r.content,
      similarity: Number(Number(r.similarity).toFixed(4)),
      score: Number(Number(r.score).toFixed(5)),
      url: r.metadata?.url ?? null,
      language: r.language,
      category: r.category,
      updatedAt: r.source_updated_at,
      chunkHash: r.embed_hash,
    }));
  }
}
