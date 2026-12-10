import { NextResponse, type NextRequest } from 'next/server';
import { adminKey, callAdmin } from '@/lib/backend';

/** Chuyển tiếp /api/admin/* sang API admin của platform, gắn X-Admin-Key từ cookie. */
async function forward(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const key = await adminKey();
  if (!key) return NextResponse.json({ message: 'Chưa đăng nhập' }, { status: 401 });
  const { path } = await ctx.params;
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.text();
  let res: Response;
  try {
    res = await callAdmin(path.map(encodeURIComponent).join('/') + request.nextUrl.search, key, {
      method: request.method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body
    });
  } catch {
    return NextResponse.json({ message: 'Không kết nối được API platform' }, { status: 502 });
  }
  return new NextResponse(await res.text(), {
    status: res.status,
    headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' }
  });
}

export { forward as GET, forward as POST, forward as PUT, forward as DELETE };
