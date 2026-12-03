import { handler } from '../../_util';
import { updatePerson, markPersonReplied } from '../../../../../lib/keepwarm';

// Body: fields to change, or { replied: true } for the manual "They replied"
// tick (marks their latest sent note as replied and restarts the cadence).
export const PATCH = handler(async (request, { params }) => {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  if (body && body.replied === true) return markPersonReplied(Number(id));
  const r = await updatePerson(Number(id), body);
  if (!r) throw new Error('Nothing changed');
  return { ok: true };
});
