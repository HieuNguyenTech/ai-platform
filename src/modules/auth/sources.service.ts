import { Injectable } from '@nestjs/common';
import { paginated, parseList, qs } from '../../common/pagination';
import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import { keyCache } from '../../common/cache';
import { sourceUsageSql } from '../../common/storage';
import { currentTenant, tenantScope } from '../../common/tenant';
import { InjectPool } from '../../db/db.module';

export interface Source {
  source_id: string;
  name: string;
  secret: string;
  status: string;
  review_enabled?: boolean;
  review_prompt?: string | null;
  extraction_schema?: unknown;
}

export const USAGE_SQL = sourceUsageSql('sources');

@Injectable()
export class SourcesService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async findActive(sourceId: string): Promise<Source | null> {
    const { rows } = await this.pool.query(
      `SELECT source_id, name, secret, status, review_enabled, review_prompt, extraction_schema FROM sources WHERE source_id = $1 AND status = 'active'`,
      [sourceId],
    );
    return rows[0] ?? null;
  }

  async create(sourceId: string, name: string) {
    const secret = randomBytes(32).toString('hex');
    await this.pool.query(
      `INSERT INTO sources (source_id, name, secret, tenant_id) VALUES ($1, $2, $3, $4)`,
      [sourceId, name, secret, currentTenant()],
    );
    keyCache.clear(); // phạm vi nguồn của các chatbot thuộc doanh nghiệp này đã đổi
    return { sourceId, name, secret };
  }

  async get(sourceId: string) {
    const { rows } = await this.pool.query(
      `SELECT source_id AS "sourceId", name, status, created_at AS "createdAt",
              review_enabled AS "reviewEnabled", review_prompt AS "reviewPrompt",
              extraction_schema AS "extractionSchema", review_prompt_version AS "reviewPromptVersion",
              storage_limit_bytes::float8 AS "storageLimitBytes",
              ${sourceUsageSql('sources')} AS "sizeBytes"
         FROM sources WHERE source_id = $1`,
      [sourceId],
    );
    return rows[0] ?? null;
  }

  async updateReview(sourceId: string, input: { enabled: boolean; prompt: string | null; schema: unknown }) {
    const { rows } = await this.pool.query(
      `UPDATE sources
          SET review_enabled=$2, review_prompt=$3, extraction_schema=$4::jsonb,
              review_prompt_version=CASE WHEN review_prompt IS DISTINCT FROM $3 THEN review_prompt_version+1 ELSE review_prompt_version END
        WHERE source_id=$1
        RETURNING source_id AS "sourceId", review_enabled AS "reviewEnabled", review_prompt AS "reviewPrompt",
                  extraction_schema AS "extractionSchema", review_prompt_version AS "reviewPromptVersion"`,
      [sourceId, input.enabled, input.prompt, JSON.stringify(input.schema ?? {})],
    );
    return rows[0] ?? null;
  }

  /** Mức chiếm DB thực tế (bài + đoạn + vector) và giới hạn của nguồn. */
  async storage(sourceId: string): Promise<{ used: number; limit: number | null }> {
    const { rows } = await this.pool.query(
      `SELECT storage_limit_bytes::float8 AS "limit", ${USAGE_SQL} AS used FROM sources WHERE source_id = $1`,
      [sourceId],
    );
    return { used: rows[0]?.used ?? 0, limit: rows[0]?.limit ?? null };
  }

  async setStorageLimit(sourceId: string, limit: number | null) {
    const { rowCount } = await this.pool.query(`UPDATE sources SET storage_limit_bytes = $2 WHERE source_id = $1`, [sourceId, limit]);
    return !!rowCount;
  }

  async secret(sourceId: string): Promise<string | null> {
    const { rows } = await this.pool.query(`SELECT secret FROM sources WHERE source_id = $1`, [sourceId]);
    return rows[0]?.secret ?? null;
  }

  /** Secret mới; secret cũ hết hiệu lực ngay. */
  async rotateSecret(sourceId: string): Promise<string | null> {
    const secret = randomBytes(32).toString('hex');
    const { rowCount } = await this.pool.query(`UPDATE sources SET secret = $2 WHERE source_id = $1`, [sourceId, secret]);
    return rowCount ? secret : null;
  }

  async list(q: Record<string, unknown>) {
    const p = parseList(q, { name: 's.name', sourceId: 's.source_id', createdAt: 's.created_at', articles: '"articleCount"', size: '"sizeBytes"' }, 'createdAt.desc', 's.id DESC');
    const where = `($1::text IS NULL OR s.name ILIKE $1 OR s.source_id ILIKE $1) AND ($2::text IS NULL OR s.status = $2) AND ${tenantScope('s.tenant_id')}`;
    const params = [p.like, qs(q.status)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT s.source_id AS "sourceId", s.name, s.status, s.created_at AS "createdAt",
                (SELECT count(*)::int FROM articles a WHERE a.source_id = s.source_id AND a.status <> 'deleted') AS "articleCount",
                ${sourceUsageSql('s')} AS "sizeBytes",
                s.storage_limit_bytes::float8 AS "storageLimitBytes"
           FROM sources s WHERE ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM sources s WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  async setStatus(sourceId: string, status?: string) {
    if (status !== 'active' && status !== 'disabled') return null;
    const { rows } = await this.pool.query(`UPDATE sources SET status=$2 WHERE source_id=$1 RETURNING source_id AS "sourceId", name, status`, [sourceId, status]);
    keyCache.clear();
    return rows[0] ?? null;
  }

  async rename(sourceId: string, name?: string) {
    const value = typeof name === 'string' ? name.trim() : '';
    if (!value) return null;
    const { rows } = await this.pool.query(`UPDATE sources SET name=$2 WHERE source_id=$1 RETURNING source_id AS "sourceId", name, status`, [sourceId, value]);
    return rows[0] ?? null;
  }

  async remove(sourceId: string) {
    const { rowCount } = await this.pool.query(`DELETE FROM sources WHERE source_id=$1`, [sourceId]);
    keyCache.clear();
    return !!rowCount;
  }
}
