'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADMIN_COOKIE, callAdmin } from '@/lib/backend';

export type LoginState = { error?: string };

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const key = String(form.get('key') ?? '').trim();
  const next = String(form.get('next') ?? '');
  if (!key) return { error: 'Nhập khóa quản trị.' };
  let res: Response;
  try {
    res = await callAdmin('status', key);
  } catch {
    return { error: 'Không kết nối được API platform.' };
  }
  if (res.status === 401 || res.status === 403) return { error: 'Khóa không đúng.' };
  if (!res.ok) return { error: `API trả lỗi ${res.status}.` };
  (await cookies()).set(ADMIN_COOKIE, key, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 60 * 60 * 12
  });
  redirect(next.startsWith('/dashboard') ? next : '/dashboard');
}

export async function logout() {
  (await cookies()).delete(ADMIN_COOKIE);
  redirect('/login');
}
