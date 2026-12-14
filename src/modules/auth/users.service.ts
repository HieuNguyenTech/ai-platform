import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { paginated, parseList, qs } from '../../common/pagination';
import { currentTenant, tenantScope } from '../../common/tenant';
import { InjectPool } from '../../db/db.module';
import {
  clearSessionCache,
  createSession,
  DUMMY_HASH,
  hashPassword,
  revokeUserSessions,
  Role,
  ROLES,
  verifyPassword,
} from './sessions';

const USERNAME_RE = /^[a-z0-9._-]{3,50}$/;

function checkPassword(pw: unknown): string {
  if (typeof pw !== 'string' || pw.length < 8 || pw.length > 200) throw new BadRequestException('Mật khẩu cần từ 8 đến 200 ký tự');
  return pw;
}

function checkRole(role: unknown): Role {
  if (!ROLES.includes(role as Role)) throw new BadRequestException('Vai trò phải là admin, editor hoặc viewer');
  return role as Role;
}

@Injectable()
export class UsersService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async needsSetup(): Promise<boolean> {
    return (await this.pool.query(`SELECT 1 FROM users LIMIT 1`)).rowCount === 0;
  }

  /** tenantId: gắn tài khoản vào một doanh nghiệp (null/bỏ trống = tài khoản quản trị nền tảng). */
  private async checkTenant(v: unknown): Promise<string | null> {
    if (v === undefined || v === null || v === '') return null;
    if (typeof v !== 'string' || !/^[0-9a-f-]{36}$/i.test(v)) throw new BadRequestException('tenantId không hợp lệ');
    if (!(await this.pool.query(`SELECT 1 FROM tenants WHERE id=$1`, [v])).rowCount) throw new BadRequestException('Doanh nghiệp không tồn tại');
    return v;
  }

  async create(input: { username?: unknown; name?: unknown; password?: unknown; role?: unknown; tenantId?: unknown }) {
    const username = String(input.username ?? '').trim().toLowerCase();
    if (!USERNAME_RE.test(username)) throw new BadRequestException('Tên đăng nhập 3-50 ký tự gồm chữ thường, số, . _ -');
    const name = String(input.name ?? '').trim() || username;
    if (name.length > 100) throw new BadRequestException('Tên hiển thị tối đa 100 ký tự');
    const role = checkRole(input.role);
    const hash = await hashPassword(checkPassword(input.password));
    // Admin của một công ty chỉ tạo được tài khoản trong công ty mình (bỏ qua tenantId gửi lên); quản trị nền tảng chọn tùy ý.
    const tenantId = currentTenant() ?? (await this.checkTenant(input.tenantId));
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO users (id, username, name, password_hash, role, tenant_id) VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING id, username, name, role, active, tenant_id AS "tenantId", created_at AS "createdAt"`,
        [randomUUID(), username, name, hash, role, tenantId],
      );
      return rows[0];
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Tên đăng nhập đã tồn tại');
      throw e;
    }
  }

  async login(username: string, password: string) {
    const { rows } = await this.pool.query(
      `SELECT u.id, u.username, u.name, u.role, u.active AND (u.tenant_id IS NULL OR t.active) AS active, u.password_hash, u.tenant_id AS "tenantId", t.name AS "tenantName"
         FROM users u LEFT JOIN tenants t ON t.id = u.tenant_id WHERE u.username=$1`,
      [username.trim().toLowerCase()],
    );
    const u = rows[0];
    const ok = await verifyPassword(password, u?.password_hash ?? DUMMY_HASH);
    if (!u || !ok || !u.active) throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu');
    await this.pool.query(`UPDATE users SET last_login_at=NOW() WHERE id=$1`, [u.id]);
    const s = await createSession(this.pool, u.id);
    return { token: s.token, expiresAt: s.expiresAt, user: { id: u.id, username: u.username, name: u.name, role: u.role, tenantId: u.tenantId, tenantName: u.tenantName } };
  }

  async list(q: Record<string, unknown>) {
    const p = parseList(q, { username: 'u.username', name: 'u.name', role: 'u.role', createdAt: 'u.created_at', lastLogin: 'u.last_login_at' }, 'createdAt.asc', 'u.id');
    const where = `($1::text IS NULL OR u.username ILIKE $1 OR u.name ILIKE $1) AND ($2::text IS NULL OR u.role = $2) AND ($3::text IS NULL OR u.tenant_id::text = $3) AND ${tenantScope('u.tenant_id')}`;
    const params = [p.like, qs(q.role), qs(q.tenant)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT u.id, u.username, u.name, u.role, u.active, u.tenant_id AS "tenantId", t.name AS "tenantName",
                u.created_at AS "createdAt", u.last_login_at AS "lastLoginAt"
           FROM users u LEFT JOIN tenants t ON t.id = u.tenant_id WHERE ${where} ORDER BY ${p.orderBy} LIMIT $4 OFFSET $5`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM users u WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  /** Không để nền tảng, hoặc một công ty, không còn admin nào hoạt động (tenantId null = nền tảng). */
  private async assertNotLastAdmin(id: string, tenantId: string | null) {
    const { rows } = await this.pool.query(
      `SELECT count(*)::int AS n FROM users WHERE role='admin' AND active AND tenant_id IS NOT DISTINCT FROM $2 AND id <> $1`,
      [id, tenantId],
    );
    if (rows[0].n === 0) throw new BadRequestException(tenantId ? 'Công ty phải còn ít nhất một admin đang hoạt động' : 'Phải còn ít nhất một admin đang hoạt động');
  }

  async update(id: string, actorId: string | null, input: { name?: unknown; role?: unknown; active?: unknown; password?: unknown; tenantId?: unknown }) {
    const cur = (await this.pool.query(`SELECT id, role, active, tenant_id FROM users WHERE id=$1`, [id])).rows[0];
    if (!cur) throw new NotFoundException();
    // Admin công ty không chuyển được người dùng sang công ty khác (bỏ qua tenantId gửi lên).
    const tenantId = currentTenant() || input.tenantId === undefined ? cur.tenant_id : await this.checkTenant(input.tenantId);
    const role = input.role === undefined ? cur.role : checkRole(input.role);
    const active = input.active === undefined ? cur.active : input.active === true;
    if (id === actorId && (!active || role !== 'admin')) throw new BadRequestException('Không thể tự hạ quyền hoặc khóa chính mình');
    if (cur.role === 'admin' && cur.active && (role !== 'admin' || !active || tenantId !== cur.tenant_id)) await this.assertNotLastAdmin(id, cur.tenant_id);
    const name = input.name === undefined ? null : String(input.name).trim().slice(0, 100) || null;
    const hash = input.password === undefined ? null : await hashPassword(checkPassword(input.password));
    await this.pool.query(
      `UPDATE users SET name=COALESCE($2,name), role=$3, active=$4, password_hash=COALESCE($5,password_hash), tenant_id=$6 WHERE id=$1`,
      [id, name, role, active, hash, tenantId],
    );
    // Đổi mật khẩu, khóa hoặc đổi quyền thì buộc đăng nhập lại.
    if (hash || !active || role !== cur.role || tenantId !== cur.tenant_id) await revokeUserSessions(this.pool, id);
    else clearSessionCache();
    return { ok: true };
  }

  async remove(id: string, actorId: string | null) {
    if (id === actorId) throw new BadRequestException('Không thể xóa chính mình');
    const cur = (await this.pool.query(`SELECT role, active, tenant_id FROM users WHERE id=$1`, [id])).rows[0];
    if (!cur) throw new NotFoundException();
    if (cur.role === 'admin' && cur.active) await this.assertNotLastAdmin(id, cur.tenant_id);
    await this.pool.query(`DELETE FROM users WHERE id=$1`, [id]);
    clearSessionCache();
    return { ok: true };
  }

  async changePassword(id: string, oldPassword: string, newPassword: string) {
    const u = (await this.pool.query(`SELECT password_hash FROM users WHERE id=$1`, [id])).rows[0];
    if (!u || !(await verifyPassword(oldPassword, u.password_hash))) throw new BadRequestException('Mật khẩu hiện tại không đúng');
    await this.pool.query(`UPDATE users SET password_hash=$2 WHERE id=$1`, [id, await hashPassword(checkPassword(newPassword))]);
    await revokeUserSessions(this.pool, id);
  }

  async audit(e: { userId: string | null; username: string; action: string; target: string; status?: number; ip?: string; tenantId?: string | null }) {
    await this.pool
      .query(`INSERT INTO audit_logs (user_id, username, action, target, status, ip, tenant_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [
        e.userId,
        e.username,
        e.action,
        e.target.slice(0, 500),
        e.status ?? null,
        e.ip ?? null,
        e.tenantId ?? null,
      ])
      .catch(() => undefined);
  }

  async listAudit(q: Record<string, unknown>) {
    const p = parseList(q, { createdAt: 'created_at', username: 'username', action: 'action' }, 'createdAt.desc', 'id DESC');
    const where = `($1::text IS NULL OR username ILIKE $1 OR target ILIKE $1) AND ($2::text IS NULL OR username = $2) AND ${tenantScope('tenant_id')}`;
    const params = [p.like, qs(q.user)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT id, username, action, target, status, ip, created_at AS "createdAt"
           FROM audit_logs WHERE ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }
}
