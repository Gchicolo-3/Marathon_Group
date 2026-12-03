import { handler } from '../../_util';
import { sendTouch, sendTestTouch, redraftTouch, skipTouch, markTouchReplied } from '../../../../../lib/keepwarm';

export const maxDuration = 60;

// { action: 'send' | 'test' | 'redo' | 'skip' | 'replied', subject?, body?, instructions? }
// 'replied' is the manual "Replied" tick on a sent note: it records the reply
// and restarts the person's cadence, the same as a reply the Gmail reader
// finds (lib/keepwarm.js recordTouchReply).
export const POST = handler(async (request, { params }) => {
  const { id } = await params;
  const b = await request.json().catch(() => ({}));
  if (b.action === 'send') return sendTouch(Number(id), { subject: b.subject, body: b.body });
  if (b.action === 'test') return sendTestTouch(Number(id), { subject: b.subject, body: b.body });
  if (b.action === 'redo') return redraftTouch(Number(id), b.instructions);
  if (b.action === 'skip') return skipTouch(Number(id));
  if (b.action === 'replied') return markTouchReplied(Number(id));
  throw new Error('Unknown action');
});
