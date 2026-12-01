// Session cookie + allowlist checks. Run: node scripts/test-auth.mjs
import assert from 'node:assert';
process.env.TOKEN_ENC_KEY = 'test-only-passphrase-0123456789abcdef';
process.env.ALLOWED_EMAILS = 'owner@example.com, Tester@Example.com';
const auth = await import('../lib/auth.js');
const google = await import('../lib/google.js');

const c = await auth.sessionFor('owner@example.com');
assert.strictEqual(await auth.sessionEmail(c), 'owner@example.com', 'valid session');
assert.strictEqual(await auth.sessionEmail(await auth.sessionFor('tester@example.com')), 'tester@example.com', 'case-insensitive allowlist');
assert.strictEqual(await auth.sessionEmail(await auth.sessionFor('stranger@example.com')), null, 'not on list');
const [p, s] = c.split('.');
assert.strictEqual(await auth.sessionEmail(`${p}.${s.slice(0, -2)}xx`), null, 'tampered signature');
assert.strictEqual(await auth.sessionEmail('a'.repeat(64)), null, 'old password-style cookie rejected');
process.env.ALLOWED_EMAILS = 'tester@example.com';
assert.strictEqual(await auth.sessionEmail(c), null, 'removing an address revokes its session');

process.env.GOOGLE_REDIRECT_URI = 'https://prod.example.com/api/google/callback';
assert.strictEqual(google.redirectUriFor('https://prod.example.com'), 'https://prod.example.com/api/google/callback');
assert.strictEqual(google.redirectUriFor('https://preview.example.com'), 'https://preview.example.com/api/google/callback');
// Sending from: the first address on ALLOWED_EMAILS is the owner.
const { senderStatus } = await import('../lib/signin.js');
process.env.ALLOWED_EMAILS = ' Owner@Example.com , helper@example.com';
assert.deepStrictEqual(senderStatus('owner@example.com'), { email: 'owner@example.com', owner: 'owner@example.com', is_owner: true });
assert.deepStrictEqual(senderStatus('OWNER@example.com '), { email: 'owner@example.com', owner: 'owner@example.com', is_owner: true });
assert.strictEqual(senderStatus('helper@example.com').is_owner, false, 'second address is not the owner');
assert.strictEqual(senderStatus(null).is_owner, false, 'nothing connected');
assert.strictEqual(senderStatus(null).email, null);
process.env.ALLOWED_EMAILS = '';
assert.deepStrictEqual(senderStatus('owner@example.com'), { email: 'owner@example.com', owner: null, is_owner: false });

// Header hides nav / avatar / sign out on public pages only.
const { isPublicPage } = await import('../lib/public-pages.js');
for (const p of ['/login', '/privacy', '/terms', '/privacy/']) assert.ok(isPublicPage(p), p);
for (const p of ['/', '/keep-warm', '/settings', '/people', '/loginx', '/privacy/x', '', undefined]) assert.ok(!isPublicPage(p), String(p));

console.log('auth tests passed');
