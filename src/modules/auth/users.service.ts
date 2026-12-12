import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { paginated, parseList, qs } from '../../common/pagination';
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

  async create(input: { username?: unknown; name?: unknown; password?: unknown; role?: unknown }) {
    const username = String(input.username ?? '').trim().toLowerCase();
    if (!USERNAME_RE.test(username)) throw new BadRequestException('Tên đăng nhập 3-50 ký tự gồm chữ thường, số, . _ -');
    const name = String(input.name ?? '').trim() || username;
    if (name.length > 100) throw new BadRequestException('Tên hiển thị tối đa 100 ký tự');
    const role = checkRole(input.role);
    const hash = await hashPassword(checkPassword(input.password));
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO users (id, username, name, password_hash, role) VALUES ($1,$2,$3,$4,$5)
         RETURNING id, username, name, role, active, created_at AS "createdAt"`,
        [randomUUID(), username, name, hash, role],
      );
      return rows[0];
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Tên đăng nhập đã tồn tại');
      throw e;
    }
  }

  async login(username: string, password: string) {
    const { rows } = await this.pool.query(
      `SELECT id, username, name, role, active, password_hash FROM users WHERE username=$1`,
      [username.trim().toLowerCase()],
    );
    const u = rows[0];
    const ok = await verifyPassword(password, u?.password_hash ?? DUMMY_HASH);
    if (!u || !ok || !u.active) throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu');
    await this.pool.query(`UPDATE users SET last_login_at=NOW() WHERE id=$1`, [u.id]);
    const s = await createSession(this.pool, u.id);
    return { token: s.token, expiresAt: s.expiresAt, user: { id: u.id, username: u.username, name: u.name, role: u.role } };
  }

  async list(q: Record<string, unknown>) {
    const p = parseList(q, { username: 'username', name: 'name', role: 'role', createdAt: 'created_at', lastLogin: 'last_login_at' }, 'createdAt.asc', 'id');
    const where = `($1::text IS NULL OR username ILIKE $1 OR name ILIKE $1) AND ($2::text IS NULL OR role = $2)`;
    const params = [p.like, qs(q.role)];
    const [rows, total] = await Promise.all([
      this.pool.query(
        `SELECT id, username, name, role, active, created_at AS "createdAt", last_login_at AS "lastLoginAt"
           FROM users WHERE ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`,
        [...params, p.limit, p.offset],
      ),
      this.pool.query(`SELECT count(*)::int AS n FROM users WHERE ${where}`, params),
    ]);
    return paginated(rows.rows, total.rows[0].n, p);
  }

  /** Không để hệ thống không còn admin nào hoạt động. */
  private async assertNotLastAdmin(id: string) {
    const { rows } = await this.pool.query(`SELECT count(*)::int AS n FROM users WHERE role='admin' AND active AND id <> $1`, [id]);
    if (rows[0].n === 0) throw new BadRequestException('Phải còn ít nhất một admin đang hoạt động');
  }

  async update(id: string, actorId: string | null, input: { name?: unknown; role?: unknown; active?: unknown; password?: unknown }) {
    const cur = (await this.pool.query(`SELECT id, role, active FROM users WHERE id=$1`, [id])).rows[0];
    if (!cur) throw new NotFoundException();
    const role = input.role === undefined ? cur.role : checkRole(input.role);
    const active = input.active === undefined ? cur.active : input.active === true;
    if (id === actorId && (!active || role !== 'admin')) throw new BadRequestException('Không thể tự hạ quyền hoặc khóa chính mình');
    if (cur.role === 'admin' && cur.active && (role !== 'admin' || !active)) await this.assertNotLastAdmin(id);
    const name = input.name === undefined ? null : String(input.name).trim().slice(0, 100) || null;
    const hash = input.password === undefined ? null : await hashPassword(checkPassword(input.password));
    await this.pool.query(
      `UPDATE users SET name=COALESCE($2,name), role=$3, active=$4, password_hash=COALESCE($5,password_hash) WHERE id=$1`,
      [id, name, role, active, hash],
    );
    // Đổi mật khẩu, khóa hoặc đổi quyền thì buộc đăng nhập lại.
    if (hash || !active || role !== cur.role) await revokeUserSessions(this.pool, id);
    else clearSessionCache();
    return { ok: true };
  }

  async remove(id: string, actorId: string | null) {
    if (id === actorId) throw new BadRequestException('Không thể xóa chính mình');
    const cur = (await this.pool.query(`SELECT role, active FROM users WHERE id=$1`, [id])).rows[0];
    if (!cur) throw new NotFoundException();
    if (cur.role === 'admin' && cur.active) await this.assertNotLastAdmin(id);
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

  async audit(e: { userId: string | null; username: string; action: string; target: string; status?: number; ip?: string }) {
    await this.pool
      .query(`INSERT INTO audit_logs (user_id, username, action, target, status, ip) VALUES ($1,$2,$3,$4,$5,$6)`, [
        e.userId,
        e.username,
        e.action,
        e.target.slice(0, 500),
        e.status ?? null,
        e.ip ?? null,
      ])
      .catch(() => undefined);
  }

  async listAudit(q: Record<string, unknown>) {
    const p = parseList(q, { createdAt: 'created_at', username: 'username', action: 'action' }, 'createdAt.desc', 'id DESC');
    const where = `($1::text IS NULL OR username ILIKE $1 OR target ILIKE $1) AND ($2::text IS NULL OR username = $2)`;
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
