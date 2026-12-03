// Email and text cleaning for the keep warm import and People edits.
// No network, no database. Run: npm run test:sanitize
const test = require('node:test');
const assert = require('node:assert');
const { cleanEmail, isValidEmail, cleanLine, cleanMultiline, hasHeaderBreak, sanitizeImportRow } = require('../lib/sanitize');
const { normalizeRow, mapHeaders } = require('../lib/keepwarm-parse');

const CR = String.fromCharCode(13);
const LF = String.fromCharCode(10);
const NUL = String.fromCharCode(0);
const LS = String.fromCharCode(0x2028);

test('cleanEmail accepts one plain address, trimmed and lowercased', () => {
  assert.strictEqual(cleanEmail('  Jane.Doe@Example.COM '), 'jane.doe@example.com');
  assert.strictEqual(cleanEmail('MAILTO:jane@example.com'), 'jane@example.com');
  assert.strictEqual(cleanEmail("o'brien+keep@sub.example.co.uk"), "o'brien+keep@sub.example.co.uk");
  assert.strictEqual(cleanEmail('a@b.io'), 'a@b.io');
});

test('cleanEmail rejects line breaks and anything that could add a recipient or header', () => {
  const bad = [
    `jane@example.com${LF}Bcc: x@evil.test`,
    `jane@example.com${CR}${LF}Bcc: x@evil.test`,
    `jane@exa${LF}mple.com`,
    `jane@example.com${CR}x`,
    `jane@example.com${NUL}`,
    `jane@example.com${LS}x`,
    'jane doe@example.com',
    'jane@example.com x@evil.test',
    'Jane <jane@example.com>',
    '<jane@example.com>',
    'jane@example.com,x@evil.test',
    'jane@example.com;x@evil.test',
    'jane@example.com:25',
    '"jane"@example.com',
    'jane@[127.0.0.1]',
    'jane@example',
    'jane@@example.com',
    'jane@example..com',
    '.jane@example.com',
    'jane.@example.com',
    'ja..ne@example.com',
    'jane@-example.com',
    'jane@example.c',
    '@example.com',
    'jane@',
    'nope',
    '',
    null,
    undefined,
  ];
  for (const b of bad) assert.strictEqual(cleanEmail(b), '', JSON.stringify(b));
});

test('cleanEmail caps length at 254 and the local part at 64', () => {
  const domain = '@' + 'a'.repeat(63) + '.' + 'b'.repeat(63) + '.' + 'c'.repeat(63) + '.com';
  const ok = 'x'.repeat(254 - domain.length) + domain;
  assert.strictEqual(ok.length, 254);
  assert.strictEqual(cleanEmail(ok), ok);
  assert.strictEqual(cleanEmail('y' + ok), '');
  assert.strictEqual(cleanEmail('a'.repeat(64) + '@example.com'), 'a'.repeat(64) + '@example.com');
  assert.strictEqual(cleanEmail('a'.repeat(65) + '@example.com'), '');
  assert.strictEqual(isValidEmail('jane@example.com'), true);
  assert.strictEqual(isValidEmail(`jane@example.com${LF}x`), false);
});

test('cleanLine strips control characters and line breaks, then caps', () => {
  assert.strictEqual(cleanLine(`Jane${CR}${LF}Bcc: x`), 'Jane Bcc: x');
  assert.strictEqual(cleanLine(`  Acme${NUL}  Corp ${LS} `), 'Acme Corp');
  assert.strictEqual(cleanLine('x'.repeat(500), 200).length, 200);
  assert.strictEqual(cleanLine(null), '');
});

test('cleanMultiline keeps line breaks but drops other control characters', () => {
  assert.strictEqual(cleanMultiline(`met at JLL${CR}${LF}kids play hockey${NUL}!`), `met at JLL${LF}kids play hockey !`);
  assert.strictEqual(cleanMultiline(`a${LF}${LF}${LF}${LF}b`), `a${LF}${LF}b`);
  assert.strictEqual(cleanMultiline('y'.repeat(2000), 1000).length, 1000);
});

test('hasHeaderBreak spots CR, LF, NUL and Unicode line separators', () => {
  for (const v of [`a${CR}b`, `a${LF}b`, `a${NUL}b`, `a${LS}b`]) assert.ok(hasHeaderBreak(v), JSON.stringify(v));
  assert.ok(!hasHeaderBreak('quick hello, Jane'));
});

test('sanitizeImportRow (server side) nulls a bad email and cleans every field', () => {
  const out = sanitizeImportRow({
    name: `Jane${LF}Doe`,
    email: `jane@example.com${LF}Bcc: x@evil.test`,
    company: `Acme${NUL}`,
    title: 'x'.repeat(300),
    phone: '555',
    note: `line one${CR}${LF}line two`,
    cadence_days: '3',
    tab: `Tab${CR}`,
  });
  assert.strictEqual(out.emailRejected, true);
  assert.deepStrictEqual(out.row, {
    name: 'Jane Doe', email: '', company: 'Acme', title: 'x'.repeat(200), phone: '555',
    note: `line one${LF}line two`, cadence_days: null, tab: 'Tab',
  });
  assert.strictEqual(sanitizeImportRow({ name: '', email: 'Sam@X.com' }).row.name, 'sam');
  assert.strictEqual(sanitizeImportRow({ name: '', email: 'bad' }), null);
  assert.strictEqual(sanitizeImportRow(null), null);
  assert.strictEqual(sanitizeImportRow({ name: 'Bo', cadence_days: 9999 }).row.cadence_days, 730);
  assert.strictEqual(sanitizeImportRow({ name: 'Bo', email: '' }).emailRejected, false);
});

test('normalizeRow (browser importer) drops an email with an embedded line break', () => {
  const map = mapHeaders(['Name', 'Email', 'Company']);
  const row = normalizeRow(['Jane Doe', `jane@example.com${LF}cc@evil.test`, `Acme${CR}${LF}Corp`], map, null);
  assert.strictEqual(row.email, '');
  assert.strictEqual(row.company, 'Acme Corp');
});
