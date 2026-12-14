import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Pool } from 'pg';
import { TtlCache } from '../../common/cache';
import { sha256 } from '../../common/text';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export type Role = 'admin' | 'editor' | 'viewer';
export const ROLES: Role[] = ['admin', 'editor', 'viewer'];
export const ROLE_RANK: Record<Role, number> = { viewer: 1, editor: 2, admin: 3 };

export interface AdminUser {
  /** null = đăng nhập bằng ADMIN_API_KEY (script/API) */
  id: string | null;
  username: string;
  name: string;
  role: Role;
  /** null = quản trị nền tảng (thấy mọi doanh nghiệp); có giá trị = chỉ thấy dữ liệu của doanh nghiệp đó. */
  tenantId: string | null;
  tenantName?: string | null;
}

export const SESSION_DAYS = 7;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const h = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${h.toString('hex')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, saltHex, hashHex] = stored.split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const got = await scrypt(pw, Buffer.from(saltHex, 'hex'), expected.length);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Hash giả để thời gian đăng nhập không lộ tài khoản có tồn tại hay không. */
export const DUMMY_HASH = `scrypt$${'00'.repeat(16)}$${'00'.repeat(64)}`;

/** Cache 30 giây cho phiên đã xác thực; xóa khi đăng xuất hoặc đổi người dùng. */
const sessionCache = new TtlCache<AdminUser>(30_000, 500);
export const clearSessionCache = () => sessionCache.clear();

export async function lookupSession(pool: Pool, token: string): Promise<AdminUser | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const th = sha256(token);
  const hit = sessionCache.get(th);
  if (hit) return hit;
  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.name, u.role, u.tenant_id AS "tenantId", t.name AS "tenantName"
       FROM user_sessions s JOIN users u ON u.id = s.user_id LEFT JOIN tenants t ON t.id = u.tenant_id
      WHERE s.token_hash = $1 AND s.expires_at > NOW() AND u.active AND (u.tenant_id IS NULL OR t.active)`,
    [th],
  );
  if (!rows[0]) return null;
  return sessionCache.set(th, rows[0] as AdminUser);
}

export async function createSession(pool: Pool, userId: string) {
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await pool.query(`INSERT INTO user_sessions (token_hash, user_id, expires_at) VALUES ($1,$2,$3)`, [sha256(token), userId, expiresAt]);
  // Dọn phiên hết hạn của người này cho gọn bảng.
  await pool.query(`DELETE FROM user_sessions WHERE user_id=$1 AND expires_at < NOW()`, [userId]);
  return { token, expiresAt };
}

export async function revokeSession(pool: Pool, token: string) {
  await pool.query(`DELETE FROM user_sessions WHERE token_hash=$1`, [sha256(token)]);
  clearSessionCache();
}

export async function revokeUserSessions(pool: Pool, userId: string) {
  await pool.query(`DELETE FROM user_sessions WHERE user_id=$1`, [userId]);
  clearSessionCache();
}

/** Quyền tối thiểu cho một request admin. */
export function requiredRole(method: string, rawUrl: string): Role {
  const path = rawUrl.split('?')[0].replace(/\/+$/, '');
  const m = method.toUpperCase();
  // Tài khoản của chính mình (xem, đổi mật khẩu, đăng xuất): ai cũng được.
  if (/\/admin\/me(\/|$)/.test(path)) return 'viewer';
  if (/\/admin\/(users|audit|tenants)(\/|$)/.test(path)) return 'admin';
  if (/\/secret$|\/rotate-secret$|\/public-key$|\/rotate-key$/.test(path)) return 'admin';
  if (m === 'POST' && /\/admin\/sources$/.test(path)) return 'admin';
  if (m === 'DELETE' && /\/admin\/(collections|sources)\/[^/]+$/.test(path)) return 'admin';
  // Công cụ gọi API ngoài kèm khóa bí mật: chỉ admin được tạo, sửa, xóa, thử.
  if (m !== 'GET' && m !== 'HEAD' && /\/admin\/tools(\/|$)/.test(path)) return 'admin';
  if (m === 'GET' || m === 'HEAD') return 'viewer';
  return 'editor';
}
