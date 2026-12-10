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
  allowed_types: string[];
}

@Injectable()
export class SourcesService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async findActive(sourceId: string): Promise<Source | null> {
    const { rows } = await this.pool.query(
      `SELECT source_id, name, secret, status, allowed_types FROM sources WHERE source_id = $1 AND status = 'active'`,
      [sourceId],
    );
    return rows[0] ?? null;
  }

  async create(sourceId: string, name: string, allowedTypes: string[]) {
    const secret = randomBytes(32).toString('hex');
    await this.pool.query(
      `INSERT INTO sources (source_id, name, secret, allowed_types) VALUES ($1, $2, $3, $4)`,
      [sourceId, name, secret, JSON.stringify(allowedTypes)],
    );
    return { sourceId, name, allowedTypes, secret };
  }

  async get(sourceId: string) {
    const { rows } = await this.pool.query(
      `SELECT source_id AS "sourceId", name, status, allowed_types AS "allowedTypes", created_at AS "createdAt"
         FROM sources WHERE source_id = $1`,
      [sourceId],
    );
    return rows[0] ?? null;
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
    const p = parseList(q, { name: 's.name', sourceId: 's.source_id', createdAt: 's.created_at', articles: '"articleCount"' }, 'createdAt.desc', 's.id DESC');
    const where = `($1::text IS NULL OR s.name ILIKE $1 OR s.source_id ILIKE $1) AND ($2::text IS NULL OR s.status = $2)`;
    const params = [p.like, qs(q.status)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT s.source_id AS "sourceId", s.name, s.status, s.allowed_types AS "allowedTypes", s.created_at AS "createdAt",
                (SELECT count(*)::int FROM articles a WHERE a.source_id = s.source_id AND a.status <> 'deleted') AS "articleCount"
           FROM sources s WHERE ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM sources s WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }
}
