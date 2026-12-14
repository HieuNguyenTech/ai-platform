import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Doanh nghiệp (tenant) của người đang gọi API quản trị. null = quản trị nền tảng (thấy tất cả) hoặc tác vụ nền không có request.
 * Được đặt một lần cho mỗi request bởi TenantContextInterceptor; mọi truy vấn danh sách của khu vực quản trị phải dùng
 * `slugScope` / `tenantScope` để chỉ trả dữ liệu của doanh nghiệp đó.
 */
const als = new AsyncLocalStorage<{ tenantId: string | null }>();

export const runWithTenant = <T>(tenantId: string | null, fn: () => T): T => als.run({ tenantId }, fn);
export const currentTenant = (): string | null => als.getStore()?.tenantId ?? null;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** UUID đã kiểm tra định dạng nên nhúng thẳng vào SQL được (không đổi số thứ tự tham số của câu truy vấn). */
function literal(): string | null {
  const t = currentTenant();
  if (!t) return null;
  if (!UUID_RE.test(t)) throw new Error('tenant id không hợp lệ');
  return `'${t}'::uuid`;
}

/** Điều kiện SQL: cột chứa slug collection phải thuộc doanh nghiệp hiện tại. Quản trị nền tảng: TRUE. */
export function slugScope(col: string): string {
  const t = literal();
  return t ? `${col} IN (SELECT slug FROM collections WHERE tenant_id = ${t})` : 'TRUE';
}

/** Điều kiện SQL cho bảng có cột tenant_id trực tiếp. */
export function tenantScope(col: string): string {
  const t = literal();
  return t ? `${col} = ${t}` : 'TRUE';
}
