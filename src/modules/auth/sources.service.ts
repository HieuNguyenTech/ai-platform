import { Injectable } from '@nestjs/common';
import { paginated, parseList, qs } from '../../common/pagination';
import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import { InjectPool } from '../../db/db.module';

export interface Source {
  source_id: string;
  name: string;
  secret: string;
  status: string;
}

export const USAGE_SQL = `(SELECT (COALESCE(sum(pg_column_size(a.*)), 0) + COALESCE((SELECT sum(pg_column_size(c.*)) FROM article_chunks c JOIN articles a2 ON a2.id = c.article_id WHERE a2.source_id = sources.source_id), 0))::float8 FROM articles a WHERE a.source_id = sources.source_id AND a.status <> 'deleted')`;

@Injectable()
export class SourcesService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async findActive(sourceId: string): Promise<Source | null> {
    const { rows } = await this.pool.query(
      `SELECT source_id, name, secret, status FROM sources WHERE source_id = $1 AND status = 'active'`,
      [sourceId],
    );
    return rows[0] ?? null;
  }

  async create(sourceId: string, name: string) {
    const secret = randomBytes(32).toString('hex');
    await this.pool.query(
      `INSERT INTO sources (source_id, name, secret) VALUES ($1, $2, $3)`,
      [sourceId, name, secret],
    );
    return { sourceId, name, secret };
  }

  async get(sourceId: string) {
    const { rows } = await this.pool.query(
      `SELECT source_id AS "sourceId", name, status, created_at AS "createdAt",
              storage_limit_bytes::float8 AS "storageLimitBytes",
              (SELECT (COALESCE(sum(pg_column_size(a.*)), 0) + COALESCE((SELECT sum(pg_column_size(c.*)) FROM article_chunks c JOIN articles a2 ON a2.id = c.article_id WHERE a2.source_id = sources.source_id), 0))::float8 FROM articles a WHERE a.source_id = sources.source_id AND a.status <> 'deleted') AS "sizeBytes"
         FROM sources WHERE source_id = $1`,
      [sourceId],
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
    const where = `($1::text IS NULL OR s.name ILIKE $1 OR s.source_id ILIKE $1) AND ($2::text IS NULL OR s.status = $2)`;
    const params = [p.like, qs(q.status)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT s.source_id AS "sourceId", s.name, s.status, s.created_at AS "createdAt",
                (SELECT count(*)::int FROM articles a WHERE a.source_id = s.source_id AND a.status <> 'deleted') AS "articleCount",
                (SELECT (COALESCE(sum(pg_column_size(a.*)), 0) + COALESCE((SELECT sum(pg_column_size(c.*)) FROM article_chunks c JOIN articles a2 ON a2.id = c.article_id WHERE a2.source_id = s.source_id), 0))::float8 FROM articles a WHERE a.source_id = s.source_id AND a.status <> 'deleted') AS "sizeBytes",
                s.storage_limit_bytes::float8 AS "storageLimitBytes"
           FROM sources s WHERE ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM sources s WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }
}
