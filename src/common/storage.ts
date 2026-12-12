import { Pool } from 'pg';
import type { ArticleFilters } from '../modules/articles/articles.service';

/** Dung lượng một bài: số đã đo sau khi index, chưa có thì ước bằng độ dài nội dung. */
export const ARTICLE_BYTES = `COALESCE(stored_bytes, octet_length(content))`;

/** Tổng dung lượng các bài của nguồn (SQL con, dùng với bảng `sources`/alias chứa cột source_id). */
export const sourceUsageSql = (alias: string) =>
  `(SELECT COALESCE(sum(${ARTICLE_BYTES}), 0)::float8 FROM articles WHERE source_id = ${alias}.source_id AND status <> 'deleted')`;

const nz = (a?: string[]) => (a && a.length ? a : null);

/** Tổng dung lượng các bài khớp luật của một chatbot. */
export async function rulesUsageBytes(pool: Pool, rules: ArticleFilters): Promise<number> {
  const { rows } = await pool.query(
    `SELECT COALESCE(sum(${ARTICLE_BYTES}), 0)::float8 AS used FROM articles
      WHERE status <> 'deleted'
        AND ($1::text[] IS NULL OR language = ANY($1)) AND ($2::text[] IS NULL OR category = ANY($2))
        AND ($3::text[] IS NULL OR source_type = ANY($3)) AND ($4::text[] IS NULL OR source_id = ANY($4))
        AND ($5::text[] IS NULL OR metadata->'tags' ?| $5)`,
    [nz(rules.languages), nz(rules.categories), nz(rules.sourceTypes), nz(rules.sourceIds), nz(rules.tags)],
  );
  return rows[0].used;
}

/** Lý do không nhận thêm bài vào nguồn (hết hạn mức của nguồn hoặc của chatbot dùng nguồn đó); null = được nhận. */
export async function storageBlockReason(pool: Pool, sourceId: string): Promise<string | null> {
  const s = (
    await pool.query(
      `SELECT storage_limit_bytes::float8 AS lim, ${sourceUsageSql('sources')} AS used FROM sources WHERE source_id = $1`,
      [sourceId],
    )
  ).rows[0];
  if (s?.lim != null && s.used >= s.lim) return 'Đã hết dung lượng lưu trữ của nguồn này';
  const bots = (
    await pool.query(`SELECT slug, name, rules, storage_limit_bytes::float8 AS lim FROM collections WHERE storage_limit_bytes IS NOT NULL`)
  ).rows;
  for (const b of bots) {
    const ids: string[] | undefined = b.rules?.sourceIds;
    if (ids?.length && !ids.includes(sourceId)) continue;
    if ((await rulesUsageBytes(pool, b.rules ?? {})) >= b.lim) return `Chatbot "${b.name}" đã hết dung lượng lưu trữ`;
  }
  return null;
}
