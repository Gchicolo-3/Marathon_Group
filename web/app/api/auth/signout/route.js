import { NextResponse } from 'next/server';
import { COOKIE_NAME, sessionCookieOptions } from '../../../../lib/auth';

// Sign out: clears the session cookie and goes back to /login. POST only, so
// a link prefetch can never sign anyone out. Open without a session (see
// middleware) so an expired session still lands cleanly on /login. Does not
// touch the connected Gmail: notes keep sending from it after the next sign in.
export async function POST(request) {
  const dest = request.nextUrl.clone();
  dest.pathname = '/login';
  dest.search = '';
  // 303 so the browser follows with a GET.
  const res = NextResponse.redirect(dest, 303);
  res.cookies.set(COOKIE_NAME, '', { ...sessionCookieOptions(), maxAge: 0 });
  return res;
}
