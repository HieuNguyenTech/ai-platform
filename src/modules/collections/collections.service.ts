import { BadRequestException, Injectable } from '@nestjs/common';
import { paginated, parseList, qs } from '../../common/pagination';
import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import { invalidateCollection, keyCache } from '../../common/cache';
import { safeEqual, sha256 } from '../../common/text';
import { currentTenant, tenantScope } from '../../common/tenant';
import { InjectPool } from '../../db/db.module';
import { ArticleFilters } from '../articles/articles.service';

const FIELDS = ['languages', 'categories', 'sourceTypes', 'sourceIds', 'tags'] as const;

/** Kiểm tra và chuẩn hóa rules do admin gửi. */
export function parseRules(input: unknown): ArticleFilters {
  if (input === undefined || input === null) return {};
  if (typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('rules must be an object');
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(input)) {
    if (!(FIELDS as readonly string[]).includes(k)) throw new BadRequestException(`Unknown rule "${k}"`);
    if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' && x)) {
      throw new BadRequestException(`rules.${k} must be string[]`);
    }
    if (v.length) out[k] = v;
  }
  return out;
}

@Injectable()
export class CollectionsService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  /**
   * Chatbot của một doanh nghiệp chỉ được đọc dữ liệu của các nguồn thuộc doanh nghiệp đó, bất kể luật lọc ghi gì
   * (luật trống không có nghĩa là đọc cả kho của doanh nghiệp khác). Doanh nghiệp chưa có nguồn nào thì không đọc được gì.
   */
  async clamp(tenantId: string | null, rules: ArticleFilters): Promise<ArticleFilters> {
    if (!tenantId) return rules;
    const { rows } = await this.pool.query(`SELECT source_id FROM sources WHERE tenant_id=$1`, [tenantId]);
    const own = rows.map((r: { source_id: string }) => r.source_id);
    const wanted = rules.sourceIds?.length ? rules.sourceIds.filter((s) => own.includes(s)) : own;
    return { ...rules, sourceIds: wanted.length ? wanted : ['__none__'] };
  }

  /** `all` = toàn bộ kho (chỉ khóa nền tảng); còn lại là slug của collection. Trả null nếu không tồn tại. */
  async resolve(slug: string): Promise<ArticleFilters | null> {
    if (slug === 'all') return {};
    const { rows } = await this.pool.query(`SELECT rules, tenant_id FROM collections WHERE slug=$1`, [slug]);
    return rows[0] ? this.clamp(rows[0].tenant_id, rows[0].rules) : null;
  }

  async get(slug: string) {
    const { rows } = await this.pool.query(
      `SELECT slug, name, rules, chat_enabled AS "chatEnabled", tenant_id AS "tenantId", created_at AS "createdAt", updated_at AS "updatedAt"
         FROM collections WHERE slug=$1`,
      [slug],
    );
    return rows[0] ?? null;
  }

  async list(q: Record<string, unknown> = {}) {
    const p = parseList(q, { name: 'name', slug: 'slug', createdAt: 'created_at', updatedAt: 'updated_at' }, 'updatedAt.desc');
    const chat = qs(q.chat);
    const where = `($1::text IS NULL OR name ILIKE $1 OR slug ILIKE $1) AND ($2::boolean IS NULL OR chat_enabled = $2) AND ${tenantScope('tenant_id')}`;
    const params = [p.like, chat === 'on' ? true : chat === 'off' ? false : null];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT slug, name, rules, chat_enabled AS "chatEnabled", tenant_id AS "tenantId", created_at AS "createdAt", updated_at AS "updatedAt"
           FROM collections WHERE ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM collections WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  /** Tạo mới thì sinh khóa (trả về đúng một lần); sửa thì giữ nguyên khóa cũ. */
  async upsert(slug: string, name: string, rules: ArticleFilters) {
    const existing = (await this.pool.query(`SELECT 1 FROM collections WHERE slug=$1`, [slug])).rowCount;
    if (existing) {
      const { rows } = await this.pool.query(
        `UPDATE collections SET name=$2, rules=$3, updated_at=NOW() WHERE slug=$1 RETURNING slug, name, rules, tenant_id AS "tenantId"`,
        [slug, name, rules],
      );
      invalidateCollection(slug);
      return { ...rows[0], created: false };
    }
    const apiKey = this.newKey();
    const { rows } = await this.pool.query(
      `INSERT INTO collections (slug, name, rules, api_key_hash, tenant_id) VALUES ($1,$2,$3,$4,$5) RETURNING slug, name, rules, tenant_id AS "tenantId"`,
      [slug, name, rules, sha256(apiKey), currentTenant()],
    );
    return { ...rows[0], created: true, apiKey };
  }

  /** Cấp khóa mới (khóa cũ mất hiệu lực ngay). Trả null nếu collection không tồn tại. */
  async rotateKey(slug: string): Promise<string | null> {
    const apiKey = this.newKey();
    const { rowCount } = await this.pool.query(
      `UPDATE collections SET api_key_hash=$2, updated_at=NOW() WHERE slug=$1`,
      [slug, sha256(apiKey)],
    );
    invalidateCollection(slug);
    return rowCount ? apiKey : null;
  }

  /** Kiểm tra khóa của collection; đúng thì trả luật lọc, sai hoặc không tồn tại thì null (không phân biệt). */
  async verifyKey(slug: string, key: string): Promise<ArticleFilters | null> {
    // Khóa nằm trong cache chỉ dưới dạng hash; sai khóa vẫn truy vấn DB (không cache) nên không bị dò qua cache.
    const ck = `${slug}|${sha256(key)}`;
    const hit = keyCache.get(ck);
    if (hit) return hit;
    const rules = await this.loadVerify(slug, key);
    if (rules) keyCache.set(ck, rules);
    return rules;
  }

  private async loadVerify(slug: string, key: string): Promise<ArticleFilters | null> {
    const { rows } = await this.pool.query(`SELECT rules, api_key_hash, tenant_id FROM collections WHERE slug=$1`, [slug]);
    const row = rows[0];
    if (!row?.api_key_hash || !safeEqual(row.api_key_hash, sha256(key))) return null;
    return this.clamp(row.tenant_id, row.rules);
  }

  private newKey() {
    return 'kb_' + randomBytes(24).toString('hex');
  }

  async remove(slug: string) {
    const { rowCount } = await this.pool.query(`DELETE FROM collections WHERE slug=$1`, [slug]);
    invalidateCollection(slug);
    return (rowCount ?? 0) > 0;
  }

  /** Số bài đang khớp luật, để admin kiểm tra collection có đúng ý không. */
  async count(input: ArticleFilters, tenantId: string | null = null) {
    const rules = await this.clamp(tenantId, input);
    const n = (a?: string[]) => (a && a.length ? a : null);
    const { rows } = await this.pool.query(
      `SELECT COUNT(*)::int AS articles FROM articles
        WHERE status='indexed' AND visibility='public'
          AND ($1::text[] IS NULL OR language = ANY($1)) AND ($2::text[] IS NULL OR category = ANY($2))
          AND ($3::text[] IS NULL OR source_type = ANY($3)) AND ($4::text[] IS NULL OR source_id = ANY($4))
          AND ($5::text[] IS NULL OR metadata->'tags' ?| $5)`,
      [n(rules.languages), n(rules.categories), n(rules.sourceTypes), n(rules.sourceIds), n(rules.tags)],
    );
    return rows[0].articles as number;
  }
}
