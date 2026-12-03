// Failure alerts and header initials. Run with: node --test scripts/test-alerts.js
const test = require('node:test');
const assert = require('node:assert');

// lib/db is never opened here: every alert test passes its own query function.
const { alertOwner, alertsConfigured, scrub } = require('../lib/alerts');
const { initialsFromEmail } = require('../lib/initials');

const ON = { JOB_ALERTS: '1', RESEND_API_KEY: 're_test_key', ALERT_EMAIL_TO: 'owner@example.com', APP_URL: 'https://app.example.com' };

test('alerts are off unless JOB_ALERTS=1 and the key and recipient are set', () => {
  assert.strictEqual(alertsConfigured({}), false);
  assert.strictEqual(alertsConfigured({ ...ON, JOB_ALERTS: '' }), false);
  assert.strictEqual(alertsConfigured({ ...ON, RESEND_API_KEY: '' }), false);
  assert.strictEqual(alertsConfigured({ ...ON, ALERT_EMAIL_TO: '' }), false);
  assert.strictEqual(alertsConfigured(ON), true);
});

test('does nothing and makes no network call when alerts are off', async () => {
  let called = false;
  const out = await alertOwner('keep warm', 'boom', { env: {}, fetchImpl: async () => { called = true; } });
  assert.match(out, /^skipped/);
  assert.strictEqual(called, false);
});

test('sends one plain email and records the time', async () => {
  const calls = [];
  const queries = [];
  const query = async (sql, params) => { queries.push(sql); return { rows: sql.startsWith('SELECT') ? [] : [] }; };
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200 }; };
  const out = await alertOwner('keep warm', 'AI said no', { env: ON, fetchImpl, query });
  assert.strictEqual(out, 'sent');
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, 'https://api.resend.com/emails');
  const body = JSON.parse(calls[0].init.body);
  assert.deepStrictEqual(body.to, ['owner@example.com']);
  assert.match(body.subject, /keep warm/);
  assert.match(body.text, /AI said no/);
  assert.ok(queries.some((q) => /INSERT INTO app_settings/.test(q)));
  assert.match(calls[0].init.headers.Authorization, /^Bearer re_test_key$/);
});

test('does not alert again inside the throttle window', async () => {
  let called = false;
  const query = async (sql) => ({ rows: sql.startsWith('SELECT') ? [{ 1: 1 }] : [] });
  const out = await alertOwner('keep warm', 'again', { env: ON, fetchImpl: async () => { called = true; return { ok: true }; }, query });
  assert.match(out, /already alerted/);
  assert.strictEqual(called, false);
});

test('a failing email service never throws and is not marked as sent', async () => {
  const queries = [];
  const query = async (sql) => { queries.push(sql); return { rows: [] }; };
  const out = await alertOwner('keep warm', 'x', { env: ON, fetchImpl: async () => ({ ok: false, status: 500 }), query });
  assert.match(out, /^failed/);
  assert.ok(!queries.some((q) => /INSERT INTO app_settings/.test(q)));
  const out2 = await alertOwner('keep warm', 'x', { env: ON, fetchImpl: async () => { throw new Error('network down'); }, query });
  assert.match(out2, /^failed/);
});

test('scrub removes key-looking strings and line breaks, and caps length', () => {
  const s = scrub('bad key sk-ant-api03-abcdefghijklmnop and ' + 'a'.repeat(60) + '\r\nBcc: x');
  assert.ok(!/sk-ant/.test(s));
  assert.ok(!/a{40}/.test(s));
  assert.ok(!/[\r\n]/.test(s));
  assert.ok(scrub('z'.repeat(1000)).length <= 300);
});

test('initials come from the email, not a fixed pair', () => {
  assert.strictEqual(initialsFromEmail('mike.sullivan@example.com'), 'MS');
  assert.strictEqual(initialsFromEmail('jane_doe@example.com'), 'JD');
  assert.strictEqual(initialsFromEmail('msullivan@example.com'), 'MS');
  assert.strictEqual(initialsFromEmail('al@example.com'), 'AL');
  assert.strictEqual(initialsFromEmail('x@example.com'), 'X');
  assert.strictEqual(initialsFromEmail('1234@example.com'), '?');
  assert.strictEqual(initialsFromEmail(''), '?');
  assert.strictEqual(initialsFromEmail(null), '?');
});
