import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { invalidateCollection, keyCache, searchCache } from '../../common/cache';
import { paginated, parseList } from '../../common/pagination';
import { InjectPool } from '../../db/db.module';
import { clearSessionCache } from '../auth/sessions';
import { UsersService } from '../auth/users.service';

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,49}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isStr = (v: unknown): v is string => typeof v === 'string';

/** Quản lý doanh nghiệp (tenant). Chỉ tài khoản nền tảng (không thuộc tenant nào) được gọi: xem tenant-access.ts. */
@Injectable()
export class TenantsService {
  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly users: UsersService,
  ) {}

  async list(q: Record<string, unknown>) {
    const p = parseList(q, { name: 't.name', createdAt: 't.created_at' }, 'name.asc', 't.id');
    const where = `($1::text IS NULL OR t.name ILIKE $1 OR t.slug ILIKE $1)`;
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT t.id, t.slug, t.name, t.active, t.created_at AS "createdAt",
                (SELECT count(*)::int FROM users u WHERE u.tenant_id = t.id) AS users,
                (SELECT count(*)::int FROM collections c WHERE c.tenant_id = t.id) AS collections,
                (SELECT count(*)::int FROM sources s WHERE s.tenant_id = t.id) AS sources
           FROM tenants t WHERE ${where} ORDER BY ${p.orderBy} LIMIT $2 OFFSET $3`,
        [p.like, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM tenants t WHERE ${where}`, [p.like]),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  /**
   * Tạo công ty. Nếu có `admin` ({ username, name?, password }) thì tạo luôn tài khoản admin đầu tiên của công ty đó;
   * tạo tài khoản lỗi (trùng tên, mật khẩu yếu...) thì hủy cả công ty vừa tạo để có thể thử lại.
   */
  async create(body: { slug?: unknown; name?: unknown; admin?: { username?: unknown; name?: unknown; password?: unknown } }) {
    const slug = isStr(body.slug) ? body.slug.trim().toLowerCase() : '';
    const name = isStr(body.name) ? body.name.trim() : '';
    if (!SLUG_RE.test(slug)) throw new BadRequestException('slug: chữ thường, số, - hoặc _, 2–50 ký tự');
    if (!name || name.length > 120) throw new BadRequestException('name: 1–120 ký tự');
    try {
      const id = randomUUID();
      await this.pool.query(`INSERT INTO tenants (id, slug, name) VALUES ($1,$2,$3)`, [id, slug, name]);
      if (!body.admin) return { id, slug, name };
      try {
        const admin = await this.users.create({ ...body.admin, role: 'admin', tenantId: id });
        return { id, slug, name, admin: { id: admin.id, username: admin.username } };
      } catch (e) {
        await this.pool.query(`DELETE FROM tenants WHERE id = $1`, [id]);
        throw e;
      }
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('slug đã tồn tại');
      throw e;
    }
  }

  async update(id: string, body: { name?: unknown; active?: unknown }) {
    if (!UUID_RE.test(id)) throw new NotFoundException();
    const name = body.name === undefined ? null : isStr(body.name) ? body.name.trim() : '';
    if (name !== null && (!name || name.length > 120)) throw new BadRequestException('name: 1–120 ký tự');
    if (body.active !== undefined && typeof body.active !== 'boolean') throw new BadRequestException('active phải là true/false');
    const r = await this.pool.query(`UPDATE tenants SET name = COALESCE($2, name), active = COALESCE($3, active) WHERE id = $1`, [id, name, body.active ?? null]);
    if (!r.rowCount) throw new NotFoundException();
    clearSessionCache(); // khóa doanh nghiệp thì phiên của mọi người trong đó mất hiệu lực ngay
    return { id };
  }

  async remove(id: string) {
    if (!UUID_RE.test(id)) throw new NotFoundException();
    const c = await this.pool.query(
      `SELECT (SELECT count(*)::int FROM users WHERE tenant_id=$1) AS users, (SELECT count(*)::int FROM collections WHERE tenant_id=$1) AS collections,
              (SELECT count(*)::int FROM sources WHERE tenant_id=$1) AS sources, (SELECT count(*)::int FROM media WHERE tenant_id=$1) AS media`,
      [id],
    );
    const n = c.rows[0];
    if (n.users || n.collections || n.sources || n.media) {
      throw new ConflictException(`Doanh nghiệp còn ${n.users} tài khoản, ${n.collections} chatbot, ${n.sources} nguồn, ${n.media} file: hãy chuyển hoặc xóa trước`);
    }
    const r = await this.pool.query(`DELETE FROM tenants WHERE id = $1`, [id]);
    if (!r.rowCount) throw new NotFoundException();
    return { deleted: true };
  }

  /** Toàn bộ chatbot và nguồn kèm doanh nghiệp đang sở hữu, để chọn gán. */
  async resources() {
    const [c, s] = await Promise.all([
      this.pool.query(`SELECT slug, name, tenant_id AS "tenantId" FROM collections ORDER BY name`),
      this.pool.query(`SELECT source_id AS "sourceId", name, tenant_id AS "tenantId" FROM sources ORDER BY name`),
    ]);
    return { collections: c.rows, sources: s.rows };
  }

  /**
   * Gán chatbot và nguồn cho một doanh nghiệp (tenantId = null: trả về nền tảng). Chatbot của doanh nghiệp chỉ đọc được
   * dữ liệu của các nguồn thuộc doanh nghiệp đó, nên gán chatbot mà không gán nguồn thì chatbot sẽ không tìm thấy gì.
   */
  async assign(body: { tenantId?: unknown; collections?: unknown; sources?: unknown }) {
    const tenantId = body.tenantId === null || body.tenantId === undefined ? null : String(body.tenantId);
    if (tenantId !== null) {
      if (!UUID_RE.test(tenantId) || !(await this.pool.query(`SELECT 1 FROM tenants WHERE id=$1`, [tenantId])).rowCount) {
        throw new BadRequestException('Doanh nghiệp không tồn tại');
      }
    }
    const list = (v: unknown, f: string) => {
      if (v === undefined) return [];
      if (!Array.isArray(v) || !v.every(isStr) || v.length > 500) throw new BadRequestException(`${f} phải là danh sách chuỗi`);
      return v as string[];
    };
    const collections = list(body.collections, 'collections');
    const sources = list(body.sources, 'sources');
    if (!collections.length && !sources.length) throw new BadRequestException('Không có gì để gán');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const c = collections.length ? await client.query(`UPDATE collections SET tenant_id=$1, updated_at=NOW() WHERE slug = ANY($2)`, [tenantId, collections]) : null;
      const s = sources.length ? await client.query(`UPDATE sources SET tenant_id=$1 WHERE source_id = ANY($2)`, [tenantId, sources]) : null;
      await client.query('COMMIT');
      for (const slug of collections) invalidateCollection(slug);
      keyCache.clear(); // phạm vi nguồn của chatbot đổi theo chủ sở hữu nguồn
      searchCache.clear();
      return { collections: c?.rowCount ?? 0, sources: s?.rowCount ?? 0 };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }
}
