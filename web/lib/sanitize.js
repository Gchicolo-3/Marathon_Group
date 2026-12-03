// Input cleaning shared by the browser importer, the server import route,
// the People page edits and the Gmail send path. Pure, no I/O, unit tested
// in scripts/test-sanitize.js.
//
// The rule for email addresses is strict on purpose: one plain address,
// nothing else. A value with a line break, a space, angle brackets, a comma
// or a semicolon could smuggle a second recipient or a whole extra header
// into the message we build, so it is refused rather than "fixed".
//
// This file is plain ASCII on purpose: the Unicode line and paragraph
// separators are built from char codes below.

const MAX_EMAIL = 254;
const MAX_LOCAL = 64;

const LS = String.fromCharCode(0x2028); // LINE SEPARATOR
const PS = String.fromCharCode(0x2029); // PARAGRAPH SEPARATOR

// C0 and C1 control characters (includes NUL, tab, CR, LF) plus LS and PS.
const CONTROL_CLASS = '\\x00-\\x1f\\x7f-\\x9f' + LS + PS;
const CONTROL_RE = new RegExp('[' + CONTROL_CLASS + ']', 'g');
// Same, but keeps LF for multi line notes.
const CONTROL_EXCEPT_LF_RE = new RegExp('[\\x00-\\x09\\x0b-\\x1f\\x7f-\\x9f]', 'g');
const LINE_SEPARATORS_RE = new RegExp('[' + LS + PS + ']', 'g');
const HEADER_BREAK_RE = new RegExp('[\\x00\\x0a\\x0d' + LS + PS + ']');

// Characters that never belong in a single bare address: control chars
// (including CR and LF), spaces, and the RFC 5322 specials we do not allow:
// < > , ; : " ( ) [ ] backslash.
const FORBIDDEN_EMAIL_CHARS = new RegExp('[' + CONTROL_CLASS + ' <>,;:"()\\[\\]\\\\]');

// local@domain.tld. Local part: the usual unquoted characters, no leading,
// trailing or doubled dots. Domain: dot separated labels of letters, digits
// and inner hyphens, ending in a letters-only TLD of 2+ characters.
// (No lookbehind, so it also runs in older iPhone Safari for the importer.)
const STRICT_EMAIL_RE = /^(?!\.)(?!.*\.\.)[a-z0-9!#$%&'*+/=?^_`{|}~.-]*[a-z0-9!#$%&'*+/=?^_`{|}~-]@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

// Returns the cleaned address (trimmed, lowercased, "mailto:" dropped), or
// '' when the value is empty or is not exactly one valid address.
function cleanEmail(value) {
  if (value == null) return '';
  let e = String(value).trim().toLowerCase();
  if (e.startsWith('mailto:')) e = e.slice(7).trim();
  if (!e || e.length > MAX_EMAIL) return '';
  if (FORBIDDEN_EMAIL_CHARS.test(e)) return '';
  if (!STRICT_EMAIL_RE.test(e)) return '';
  if (e.indexOf('@') > MAX_LOCAL) return '';
  return e;
}

function isValidEmail(value) {
  return cleanEmail(value) !== '';
}

// Single line text (name, company, title, phone, tab): control characters
// and line breaks become spaces, runs of whitespace collapse, then capped.
function cleanLine(value, max = 200) {
  if (value == null) return '';
  return String(value)
    .replace(CONTROL_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

// Multi line text (Mike's note about a person): keeps line breaks (as LF),
// drops every other control character, then capped.
function cleanMultiline(value, max = 1000) {
  if (value == null) return '';
  return String(value)
    .replace(/\r\n?/g, '\n')
    .replace(LINE_SEPARATORS_RE, '\n')
    .replace(CONTROL_EXCEPT_LF_RE, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
    .trim();
}

// True when a value would break out of a single MIME header line.
function hasHeaderBreak(value) {
  return HEADER_BREAK_RE.test(String(value ?? ''));
}

const LIMITS = { name: 200, company: 200, title: 200, phone: 60, note: 1000, tab: 100 };

function cleanCadence(value) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n >= 7 ? Math.min(n, 730) : null;
}

// Server side pass over one imported row. The browser already normalized it,
// but the route accepts JSON from anyone with a session, so every field is
// cleaned again here. Returns { row, emailRejected } or null for a row with
// no usable name. A bad email is dropped (the person is still imported and
// shows as "needs email") rather than stored.
function sanitizeImportRow(input) {
  if (!input || typeof input !== 'object') return null;
  const rawEmail = input.email == null ? '' : String(input.email).trim();
  const email = cleanEmail(rawEmail);
  const emailRejected = rawEmail !== '' && email === '';
  let name = cleanLine(input.name, LIMITS.name);
  if (!name && email) name = email.split('@')[0];
  if (!name) return null;
  return {
    emailRejected,
    row: {
      name,
      email,
      company: cleanLine(input.company, LIMITS.company),
      title: cleanLine(input.title, LIMITS.title),
      phone: cleanLine(input.phone, LIMITS.phone),
      note: cleanMultiline(input.note, LIMITS.note),
      cadence_days: cleanCadence(input.cadence_days),
      tab: cleanLine(input.tab, LIMITS.tab) || null,
    },
  };
}

module.exports = {
  MAX_EMAIL, LIMITS, STRICT_EMAIL_RE,
  cleanEmail, isValidEmail, cleanLine, cleanMultiline, cleanCadence, hasHeaderBreak, sanitizeImportRow,
};
