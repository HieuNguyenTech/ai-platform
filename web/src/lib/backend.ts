import { cookies } from 'next/headers';

/** Cookie giữ ADMIN_API_KEY (httpOnly, trình duyệt không đọc được). */
export const ADMIN_COOKIE = 'gst_admin_key';

/** Địa chỉ API platform, ví dụ http://app:3100/api/v1 trong docker. */
export function backendUrl(path: string) {
  const base = (process.env.BACKEND_URL ?? 'http://localhost:3100/api/v1').replace(/\/+$/, '');
  return `${base}/${path.replace(/^\/+/, '')}`;
}

export async function adminKey() {
  return (await cookies()).get(ADMIN_COOKIE)?.value;
}

/** Gọi API admin từ phía server bằng khóa trong cookie. */
export function callAdmin(path: string, key: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('X-Admin-Key', key);
  return fetch(backendUrl(`admin/${path}`), { ...init, headers, cache: 'no-store' });
}
