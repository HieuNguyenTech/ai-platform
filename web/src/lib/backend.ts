import { cookies } from 'next/headers';

/** Cookie giữ token phiên đăng nhập (httpOnly, trình duyệt không đọc được). */
export const SESSION_COOKIE = 'gst_session';

/** Địa chỉ API platform, ví dụ http://app:3100/api/v1 trong docker. */
export function backendUrl(path: string) {
  const base = (process.env.BACKEND_URL ?? 'http://localhost:3100/api/v1').replace(/\/+$/, '');
  return `${base}/${path.replace(/^\/+/, '')}`;
}

export async function sessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** Gọi API admin từ phía server bằng phiên trong cookie. */
export function callAdmin(path: string, token: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('X-Session', token);
  return fetch(backendUrl(`admin/${path}`), { ...init, headers, cache: 'no-store' });
}

/** Gọi API đăng nhập (không cần phiên). */
export function callAuth(path: string, init: RequestInit = {}) {
  return fetch(backendUrl(`auth/${path}`), { ...init, cache: 'no-store' });
}
