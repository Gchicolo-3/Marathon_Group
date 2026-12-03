import { handler } from '../_util';
import { importContacts } from '../../../../lib/keepwarm';

export const maxDuration = 300;

// Body: { rows: [normalized contacts], startIndex }. The browser parses the
// Excel or CSV file and sends rows in chunks of 100. importContacts cleans
// every field again on the server (emails, control characters, lengths),
// see lib/sanitize.js.
export const POST = handler(async (request) => {
  const { rows, startIndex } = await request.json().catch(() => ({}));
  if (!Array.isArray(rows)) throw new Error('No rows sent');
  if (rows.length > 200) throw new Error('Send at most 200 rows at a time');
  const start = Math.min(Math.max(0, Math.floor(Number(startIndex) || 0)), 1_000_000);
  return importContacts(rows, { startIndex: start });
});
