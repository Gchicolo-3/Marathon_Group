import { handler } from '../_util';
import { setupStatus } from '../../../../lib/keepwarm';
import { senderStatus, allowedEmails } from '../../../../lib/signin';
import { COOKIE_NAME, sessionEmail, sessionSecretIsSet } from '../../../../lib/auth';

export const dynamic = 'force-dynamic';

// sender: { email, owner, is_owner } for the "Sending from" line on This Week
// and Settings. Only signed in, allowed people reach this route.
// warnings: setup problems shown only to the owner (first address on
// ALLOWED_EMAILS). Never includes any secret value, only whether it is set.
export const GET = handler(async (request) => {
  const s = await setupStatus();
  const who = await sessionEmail(request.cookies.get(COOKIE_NAME)?.value);
  const isOwner = !!who && who === allowedEmails()[0];
  const warnings = isOwner && !sessionSecretIsSet() ? { session_secret_missing: true } : {};
  return { ...s, sender: senderStatus(s.gmail?.email), warnings };
});
