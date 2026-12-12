'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { callAdmin, callAuth, SESSION_COOKIE, sessionToken } from '@/lib/backend';

export type LoginState = { error?: string };

async function startSession(res: Response, next: string): Promise<LoginState> {
  const j = await res.json().catch(() => ({}));
  if (!res.ok) return { error: j.message ?? `API trả lỗi ${res.status}.` };
  (await cookies()).set(SESSION_COOKIE, j.token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    expires: new Date(j.expiresAt)
  });
  redirect(next.startsWith('/dashboard') ? next : '/dashboard');
}

async function post(path: string, body: unknown): Promise<Response | LoginState> {
  try {
    return await callAuth(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    return { error: 'Không kết nối được API platform.' };
  }
}

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const username = String(form.get('username') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (!username || !password) return { error: 'Nhập tên đăng nhập và mật khẩu.' };
  const res = await post('login', { username, password });
  if (!(res instanceof Response)) return res;
  return startSession(res, String(form.get('next') ?? ''));
}

/** Tạo admin đầu tiên (chỉ khi chưa có tài khoản nào), xác nhận bằng ADMIN_API_KEY. */
export async function setup(_: LoginState, form: FormData): Promise<LoginState> {
  const password = String(form.get('password') ?? '');
  if (password !== String(form.get('password2') ?? '')) return { error: 'Hai mật khẩu không giống nhau.' };
  const res = await post('setup', {
    adminKey: String(form.get('adminKey') ?? '').trim(),
    username: String(form.get('username') ?? '').trim(),
    name: String(form.get('name') ?? '').trim(),
    password
  });
  if (!(res instanceof Response)) return res;
  return startSession(res, '');
}

export async function logout() {
  const token = await sessionToken();
  if (token) await callAdmin('me/logout', token, { method: 'POST' }).catch(() => undefined);
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/login');
}
