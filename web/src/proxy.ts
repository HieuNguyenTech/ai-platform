import { NextResponse, type NextRequest } from 'next/server';

const ADMIN_COOKIE = 'gst_admin_key';

/** Chưa đăng nhập thì không vào được /dashboard. API tự trả 401. */
export function proxy(request: NextRequest) {
  if (!request.cookies.has(ADMIN_COOKIE)) {
    const url = new URL('/login', request.url);
    url.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/dashboard/:path*'] };
