import { Injectable } from '@nestjs/common';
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

  async list() {
    const { rows } = await this.pool.query(
      `SELECT source_id AS "sourceId", name, status, allowed_types AS "allowedTypes", created_at AS "createdAt"
         FROM sources ORDER BY id`,
    );
    return rows;
  }
}
