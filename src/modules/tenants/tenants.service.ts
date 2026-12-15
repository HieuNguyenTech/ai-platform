import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { invalidateCollection, keyCache, searchCache } from '../../common/cache';
import { paginated, parseList } from '../../common/pagination';
import { InjectPool } from '../../db/db.module';
import { clearSessionCache } from '../auth/sessions';
import { UsersService } from '../auth/users.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isStr = (v: unknown): v is string => typeof v === 'string';

/** Thông tin công ty (đều tùy chọn): trường -> [cột, độ dài tối đa]. */
const PROFILE: Record<string, [string, number]> = {
  taxCode: ['tax_code', 20],
  address: ['address', 255],
  phone: ['phone', 30],
  email: ['email', 120],
  website: ['website', 200],
  contactName: ['contact_name', 120],
  note: ['note', 2000],
};

const kindOf = (v: unknown) => {
  if (v === undefined) return null;
  if (v !== 'company' && v !== 'individual') throw new BadRequestException("kind phải là 'company' hoặc 'individual'");
  return v;
};

/** Trả về { cột: giá trị | null } cho các trường có trong body; chuỗi rỗng = xóa (null). */
function profile(body: Record<string, unknown>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [k, [col, max]] of Object.entries(PROFILE)) {
    const v = body[k];
    if (v === undefined) continue;
    if (v !== null && !isStr(v)) throw new BadRequestException(`${k} phải là chuỗi`);
    const t = (v ?? '').trim();
    if (t.length > max) throw new BadRequestException(`${k}: tối đa ${max} ký tự`);
    if (k === 'email' && t && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) throw new BadRequestException('email không hợp lệ');
    out[col] = t || null;
  }
  return out;
}

/** Quản lý doanh nghiệp (tenant). Chỉ tài khoản nền tảng (không thuộc tenant nào) được gọi: xem tenant-access.ts. */
@Injectable()
export class TenantsService {
  constructor(
    @InjectPool() private readonly pool: Pool,
    private readonly users: UsersService,
  ) {}

  async list(q: Record<string, unknown>) {
    const p = parseList(q, { name: 't.name', createdAt: 't.created_at' }, 'name.asc', 't.id');
    const where = `($1::text IS NULL OR t.name ILIKE $1 OR t.tax_code ILIKE $1 OR t.contact_name ILIKE $1)`;
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT t.id, t.name, t.kind, t.active, t.created_at AS "createdAt",
                t.tax_code AS "taxCode", t.address, t.phone, t.email, t.website, t.contact_name AS "contactName", t.note,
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
  async create(body: Record<string, unknown> & { admin?: { username?: unknown; name?: unknown; password?: unknown } }) {
    const name = isStr(body.name) ? body.name.trim() : '';
    if (!name || name.length > 120) throw new BadRequestException('name: 1–120 ký tự');
    const extra = profile(body);
    const kind = kindOf(body.kind) ?? 'company';
    try {
      const id = randomUUID();
      const cols = ['id', 'name', 'kind', ...Object.keys(extra)];
      await this.pool.query(`INSERT INTO tenants (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')})`, [id, name, kind, ...Object.values(extra)]);
      if (!body.admin) return { id, name, kind };
      try {
        const admin = await this.users.create({ ...body.admin, role: 'admin', tenantId: id });
        return { id, name, kind, admin: { id: admin.id, username: admin.username } };
      } catch (e) {
        await this.pool.query(`DELETE FROM tenants WHERE id = $1`, [id]);
        throw e;
      }
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Mã số thuế đã tồn tại');
      throw e;
    }
  }

  async update(id: string, body: Record<string, unknown>) {
    if (!UUID_RE.test(id)) throw new NotFoundException();
    const name = body.name === undefined ? null : isStr(body.name) ? body.name.trim() : '';
    if (name !== null && (!name || name.length > 120)) throw new BadRequestException('name: 1–120 ký tự');
    if (body.active !== undefined && typeof body.active !== 'boolean') throw new BadRequestException('active phải là true/false');
    const extra = profile(body);
    const kind = kindOf(body.kind);
    const sets = ['name = COALESCE($2, name)', 'active = COALESCE($3, active)', 'kind = COALESCE($4, kind)', ...Object.keys(extra).map((c, i) => `${c} = ${i + 5}`)];
    try {
      const r = await this.pool.query(`UPDATE tenants SET ${sets.join(', ')} WHERE id = $1`, [id, name, body.active ?? null, kind, ...Object.values(extra)]);
      if (!r.rowCount) throw new NotFoundException();
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Mã số thuế đã tồn tại');
      throw e;
    }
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
