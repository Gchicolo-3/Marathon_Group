import { handler } from '../_util';
import { setupStatus } from '../../../../lib/keepwarm';
import { senderStatus } from '../../../../lib/signin';

export const dynamic = 'force-dynamic';

// sender: { email, owner, is_owner } for the "Sending from" line on This Week
// and Settings. Only signed in, allowed people reach this route.
export const GET = handler(async () => {
  const s = await setupStatus();
  return { ...s, sender: senderStatus(s.gmail?.email) };
});
