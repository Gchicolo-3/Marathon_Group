import { NextResponse } from 'next/server';
import { COOKIE_NAME, sessionEmail } from '../../../../lib/auth';
import { initialsFromEmail } from '../../../../lib/initials';

export const dynamic = 'force-dynamic';

// Who is signed in: just the email and initials, for the header avatar.
// Middleware already requires a valid session; this re-checks it so the route
// is safe even if the matcher changes.
export async function GET(request) {
  const email = await sessionEmail(request.cookies.get(COOKIE_NAME)?.value);
  if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ email, initials: initialsFromEmail(email) });
}
