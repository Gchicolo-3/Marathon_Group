// Keep warm drafting with a mocked Anthropic client and an in-memory fake
// of the few SQL statements involved. No network, no database.
// Run: npm run test:drafts
const test = require('node:test');
const assert = require('node:assert');

process.env.DATABASE_URL = 'postgresql://unused:unused@localhost/unused';
delete process.env.GMAIL_REPLY_DETECTION;

const db = require('../lib/db');
const keepwarm = require('../lib/keepwarm');

const LF = String.fromCharCode(10);

// ---- fake database ---------------------------------------------------------
function fakeDb(contacts, { ignorePendingInDue = false } = {}) {
  const state = { contacts: contacts.map((c) => ({ keep_warm: true, company: 'Acme', ...c })), touches: [], log: [] };
  const pendingFor = (id) => state.touches.some((t) => t.contact_id === id && t.status === 'pending');
  db.query = async (sql, params = []) => {
    state.log.push(sql);
    if (/FROM app_settings/.test(sql)) return { rows: [{ key: 'sign_off', value: 'Mike' }] };
    if (/SELECT count\(\*\)::int AS n FROM touches/.test(sql)) {
      return { rows: [{ n: state.touches.filter((t) => t.status === 'pending').length }] };
    }
    if (/SELECT c\.id FROM contacts c/.test(sql)) {
      const due = state.contacts.filter((c) => c.keep_warm && c.email && (ignorePendingInDue || !pendingFor(c.id)));
      return { rows: due.slice(0, params[0]).map((c) => ({ id: c.id })) };
    }
    if (/FROM contacts c JOIN companies co ON co\.id = c\.company_id WHERE c\.id = \$1/.test(sql)) {
      return { rows: state.contacts.filter((c) => c.id === params[0]) };
    }
    if (/^\s*INSERT INTO touches/.test(sql)) {
      // touches_one_pending_uidx: one pending note per person.
      if (pendingFor(params[0])) return { rows: [] };
      const t = { id: state.touches.length + 1, contact_id: params[0], subject: params[1], body: params[2], draft_source: params[3], status: 'pending' };
      state.touches.push(t);
      return { rows: [{ id: t.id }] };
    }
    if (/SELECT \* FROM touches WHERE id = \$1/.test(sql)) return { rows: state.touches.filter((t) => t.id === params[0]) };
    if (/UPDATE touches SET replied_at = now\(\)/.test(sql)) {
      const t = state.touches.find((x) => x.id === params[0] && x.status === 'sent' && !x.replied_at);
      if (!t) return { rows: [] };
      Object.assign(t, { replied_at: 'now', reply_snippet: params[1], reply_source: params[2] });
      return { rows: [{ contact_id: t.contact_id }] };
    }
    if (/SELECT id FROM touches WHERE contact_id = \$1 AND status = 'sent' AND replied_at IS NULL/.test(sql)) {
      return { rows: state.touches.filter((t) => t.contact_id === params[0] && t.status === 'sent' && !t.replied_at).map((t) => ({ id: t.id })) };
    }
    if (/SELECT cadence_days FROM contacts WHERE id = \$1/.test(sql)) {
      return { rows: state.contacts.filter((c) => c.id === params[0]).map((c) => ({ cadence_days: c.cadence_days || null })) };
    }
    if (/UPDATE contacts SET next_touch_at = now\(\) \+/.test(sql)) {
      const c = state.contacts.find((x) => x.id === params[0]);
      if (c) c.next_touch_in_days = Number(params[1]);
      return { rows: [] };
    }
    if (/UPDATE touches SET subject = \$2, body = \$3/.test(sql)) {
      state.redrafted = true;
      return { rows: [] };
    }
    return { rows: [] };
  };
  return state;
}

function mockClient(impl) {
  const calls = [];
  return {
    calls,
    messages: {
      create: async (args) => {
        calls.push(args);
        return impl(args, calls.length);
      },
    },
  };
}

const okReply = () => ({ content: [{ text: JSON.stringify({ subject: 'coffee soon?', body: 'Jane,\nHow is the Lenox job going? Coffee next week?' }) }] });

const people = [
  { id: 1, name: 'Jane Doe', email: 'jane@example.com' },
  { id: 2, name: 'Bob Roe', email: 'bob@example.com', cadence_days: 60 },
  { id: 3, name: 'Sam Poe', email: 'sam@example.com' },
];

test.afterEach(() => {
  keepwarm.setClient(null);
  delete process.env.ANTHROPIC_API_KEY;
});

test('AI configured and working: drafts are written by the AI and marked ai', async () => {
  const state = fakeDb(people);
  const client = mockClient(okReply);
  keepwarm.setClient(client);
  const out = await keepwarm.createWeeklyTouches();
  assert.strictEqual(out.drafted, 3);
  assert.strictEqual(out.templated, 0);
  assert.deepStrictEqual(out.errors, []);
  assert.strictEqual(client.calls.length, 3);
  assert.ok(state.touches.every((t) => t.draft_source === 'ai'));
  assert.strictEqual(state.touches[0].subject, 'coffee soon?');
  assert.ok(state.touches[0].body.endsWith(`${LF}${LF}Mike`), 'sign off appended');
});

test('AI fails: template drafts are written instead, and the AI is not hammered', async () => {
  const state = fakeDb(people);
  const client = mockClient(() => { throw new Error('529 overloaded'); });
  keepwarm.setClient(client);
  const out = await keepwarm.createWeeklyTouches();
  assert.strictEqual(out.drafted, 3, 'every due person still gets a draft');
  assert.strictEqual(out.templated, 3);
  assert.strictEqual(client.calls.length, 2, 'stops calling the AI after two failures in one run');
  assert.ok(state.touches.every((t) => t.draft_source === 'template' && t.status === 'pending'), 'drafts only, never sent');
  assert.match(state.touches[0].body, /^Jane,/);
  assert.ok(state.touches[0].body.endsWith(`${LF}${LF}Mike`));
  const dashes = [String.fromCharCode(0x2013), String.fromCharCode(0x2014)];
  assert.ok(!dashes.some((d) => state.touches[0].body.includes(d)), 'no em or en dashes');
  assert.ok(out.errors.some((e) => /template used \(529 overloaded\)/.test(e)));
});

test('AI returns junk JSON: falls back to the template for that person', async () => {
  const state = fakeDb(people.slice(0, 1));
  keepwarm.setClient(mockClient(() => ({ content: [{ text: 'not json at all' }] })));
  const out = await keepwarm.createWeeklyTouches();
  assert.strictEqual(out.templated, 1);
  assert.strictEqual(state.touches[0].draft_source, 'template');
});

test('AI not configured: template drafts, no AI call attempted', async () => {
  delete process.env.ANTHROPIC_API_KEY;
  keepwarm.setClient(null);
  assert.strictEqual(keepwarm.aiConfigured(), false);
  const state = fakeDb(people);
  const out = await keepwarm.createWeeklyTouches();
  assert.strictEqual(out.drafted, 3);
  assert.strictEqual(out.templated, 3);
  assert.ok(state.touches.every((t) => t.draft_source === 'template'));
  assert.ok(out.errors.every((e) => /ANTHROPIC_API_KEY is not set/.test(e)));
});

test('re-running the cron does not create duplicate drafts', async () => {
  const state = fakeDb(people);
  keepwarm.setClient(mockClient(() => { throw new Error('down'); }));
  await keepwarm.createWeeklyTouches();
  const again = await keepwarm.createWeeklyTouches();
  assert.strictEqual(again.drafted, 0);
  assert.strictEqual(state.touches.length, 3);
});

test('an overlapping run that races past the due check still inserts nothing twice', async () => {
  const state = fakeDb(people, { ignorePendingInDue: true });
  keepwarm.setClient(null);
  await keepwarm.createWeeklyTouches();
  const again = await keepwarm.createWeeklyTouches();
  assert.strictEqual(again.drafted, 0, 'ON CONFLICT DO NOTHING keeps one pending note per person');
  assert.strictEqual(state.touches.length, 3);
});

test('a stored email with a line break gets no draft (and could not be sent)', async () => {
  const state = fakeDb([{ id: 9, name: 'Eve', email: `eve@example.com${LF}Bcc: x@evil.test` }]);
  const out = await keepwarm.createWeeklyTouches();
  assert.strictEqual(out.drafted, 0);
  assert.strictEqual(state.touches.length, 0);
  assert.ok(out.errors.some((e) => /not valid/.test(e)));
});

test('Redo with the AI down keeps the note and shows a plain message', async () => {
  const state = fakeDb(people.slice(0, 1));
  state.touches.push({ id: 1, contact_id: 1, status: 'pending', subject: 's', body: 'b' });
  keepwarm.setClient(mockClient(() => { throw new Error('down'); }));
  const realError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(keepwarm.redraftTouch(1, 'shorter'), /did not answer/);
  } finally {
    console.error = realError;
  }
  assert.ok(!state.redrafted, 'note left unchanged');
});

test('templateNote never uses the private relationship note', () => {
  const t = keepwarm.templateNote({ name: 'Jane Doe', relationship_note: 'secret detail' }, { sign_off: 'Mike Sullivan' });
  assert.strictEqual(t.source, 'template');
  assert.ok(!t.body.includes('secret'));
  assert.ok(t.body.endsWith('Mike Sullivan'));
  assert.ok(!t.subject.includes(LF));
});

test('manual Replied tick records the reply and restarts the cadence once', async () => {
  const state = fakeDb(people);
  state.touches.push({ id: 1, contact_id: 2, status: 'sent' });
  const out = await keepwarm.markTouchReplied(1);
  assert.deepStrictEqual(out, { ok: true });
  assert.strictEqual(state.touches[0].reply_source, 'manual');
  assert.strictEqual(state.contacts[1].next_touch_in_days, 60, 'uses the person cadence');
  state.contacts[1].next_touch_in_days = null;
  assert.deepStrictEqual(await keepwarm.markTouchReplied(1), { ok: true, already: true });
  assert.strictEqual(state.contacts[1].next_touch_in_days, null, 'second tick changes nothing');
});

test('Replied on a person marks their latest unreplied sent note; default cadence applies', async () => {
  const state = fakeDb(people);
  state.touches.push({ id: 1, contact_id: 1, status: 'sent' });
  const out = await keepwarm.markPersonReplied(1);
  assert.strictEqual(out.touch_id, 1);
  assert.strictEqual(state.contacts[0].next_touch_in_days, 90);
  await assert.rejects(keepwarm.markPersonReplied(1), /No sent note/);
});

test('a pending note cannot be marked as replied', async () => {
  const state = fakeDb(people);
  state.touches.push({ id: 1, contact_id: 1, status: 'pending' });
  await assert.rejects(keepwarm.markTouchReplied(1), /Only a sent note/);
});

test('reply reader is a clean no-op while GMAIL_REPLY_DETECTION is off', async () => {
  const state = fakeDb(people);
  const out = await keepwarm.checkTouchReplies();
  assert.strictEqual(out.checked, 0);
  assert.match(out.skipped, /reply detection is off/);
  assert.strictEqual(state.log.length, 0, 'no database calls');
});

test('send refuses a stored address with a line break before claiming the note', async () => {
  const state = fakeDb([{ id: 9, name: 'Eve', email: `eve@example.com${LF}Bcc: x@evil.test` }]);
  state.touches.push({ id: 1, contact_id: 9, status: 'pending', subject: 's', body: 'b' });
  await assert.rejects(keepwarm.sendTouch(1, {}), /does not look right/);
  assert.ok(!state.log.some((s) => /status = 'sending'/.test(s)));
});
