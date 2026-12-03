// Unit tests for the keep warm pure helpers. No network, no database.
//   npm run test:keepwarm
const assert = require('assert');
const { mapHeaders, normalizeRow, spreadOffsetDays, findHeaderRow } = require('../lib/keepwarm-parse');

const map = mapHeaders(['First Name', 'Last Name', 'E-mail', 'Company / Firm', 'Notes', 'Cell']);
assert.deepStrictEqual(map, { first: 0, last: 1, email: 2, company: 3, note: 4, phone: 5 });
assert.strictEqual(findHeaderRow([['My contacts'], ['Name', 'Email']]), 1);
assert.strictEqual(findHeaderRow([['a', 'b']]), -1);

const row = normalizeRow(['Jane', 'Doe', ' MAILTO:Jane@Example.com ', 'Northwell', 'met at JLL', '555'], map, 'Health');
assert.deepStrictEqual(row, {
  name: 'Jane Doe', email: 'jane@example.com', company: 'Northwell', title: '', phone: '555',
  note: 'met at JLL', cadence_days: null, tab: 'Health',
});
assert.strictEqual(normalizeRow(['', '', '', '', '', ''], map), null);
assert.strictEqual(normalizeRow(['Bob', '', 'nope', '', '', ''], map).email, '');
assert.strictEqual(normalizeRow(['', '', 'sam@x.com', '', '', ''], map).name, 'sam');

assert.strictEqual(spreadOffsetDays(0, 90), 0);
assert.strictEqual(spreadOffsetDays(3, 90), 21);
assert.strictEqual(spreadOffsetDays(12, 90), 0);
assert.strictEqual(spreadOffsetDays(5, 7), 0);

console.log('keep warm parse tests passed');

// Phase B cron switch: off unless exactly "1".
const { phaseBCronsEnabled } = require('../lib/flags');
assert.strictEqual(phaseBCronsEnabled({}), false);
assert.strictEqual(phaseBCronsEnabled({ ENABLE_PHASE_B_CRONS: '' }), false);
assert.strictEqual(phaseBCronsEnabled({ ENABLE_PHASE_B_CRONS: 'true' }), false);
assert.strictEqual(phaseBCronsEnabled({ ENABLE_PHASE_B_CRONS: '0' }), false);
assert.strictEqual(phaseBCronsEnabled({ ENABLE_PHASE_B_CRONS: '1' }), true);
assert.strictEqual(phaseBCronsEnabled({ ENABLE_PHASE_B_CRONS: ' 1 ' }), true);

// Gmail reply detection: off unless exactly "1".
const { replyDetectionEnabled } = require('../lib/flags');
assert.strictEqual(replyDetectionEnabled({}), false);
assert.strictEqual(replyDetectionEnabled({ GMAIL_REPLY_DETECTION: 'true' }), false);
assert.strictEqual(replyDetectionEnabled({ GMAIL_REPLY_DETECTION: '0' }), false);
assert.strictEqual(replyDetectionEnabled({ GMAIL_REPLY_DETECTION: '1' }), true);
assert.strictEqual(replyDetectionEnabled({ GMAIL_REPLY_DETECTION: ' 1 ' }), true);

// vercel.json still schedules the Phase A jobs.
const crons = require('../vercel.json').crons.map((c) => c.path);
assert.ok(crons.includes('/api/cron/keepwarm'), 'keep warm Sunday cron is scheduled');
assert.ok(crons.includes('/api/cron/replies'), 'reply reader cron is scheduled');

console.log('flag tests passed');

// People removed from keep warm drop out of the waiting notes. The database
// is stubbed: these check the SQL and the guard, not Postgres.
(async () => {
  const db = require('../lib/db');
  const keepwarm = require('../lib/keepwarm');
  const seen = [];
  db.query = async (sql, params) => {
    seen.push(sql);
    if (/FROM touches WHERE id = \$1/.test(sql)) return { rows: [{ id: params[0], status: 'pending', contact_id: 7 }] };
    if (/FROM contacts c JOIN companies co ON co.id = c.company_id WHERE c.id = \$1/.test(sql)) {
      return { rows: [{ id: 7, name: 'Removed Person', email: 'removed@example.com', keep_warm: false }] };
    }
    return { rows: [] };
  };

  await keepwarm.listQueue();
  assert.match(seen.pop(), /t\.status = 'pending' AND c\.keep_warm/, 'listQueue filters on keep_warm');

  await assert.rejects(keepwarm.sendTouch(1, { subject: 's', body: 'b' }), /removed from keep warm/);
  assert.ok(!seen.some((s) => /status = 'sending'/.test(s)), 'a removed person is never claimed for sending');

  console.log('keep warm queue tests passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
