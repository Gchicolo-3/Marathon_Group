// Pure spreadsheet helpers, no I/O. Shared by the browser importer and the
// server (lib/keepwarm.js), unit tested in scripts/test-keepwarm.js.

// Header text -> our field. First match wins, so order matters.
const HEADER_RULES = [
  ['email', /^(e-?mail|email address|e-?mail address|work email|personal email)$/],
  ['first', /^(first|first name|firstname|given name)$/],
  ['last', /^(last|last name|lastname|surname|family name)$/],
  ['name', /^(name|full name|contact|contact name|person)$/],
  ['company', /^(company|company name|organization|organisation|org|firm|employer|account)$/],
  ['title', /^(title|job title|position|role)$/],
  ['phone', /^(phone|phone number|mobile|cell|cell phone|telephone|tel|direct)$/],
  ['note', /^(notes?|comments?|relationship|how we met|context|remarks)$/],
  ['cadence', /^(cadence|frequency|touch every|every \(days\)|days)$/],
];

// Returns { field: columnIndex } for a header row.
function mapHeaders(headers) {
  const map = {};
  (headers || []).forEach((h, i) => {
    const key = String(h || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key) return;
    for (const [field, re] of HEADER_RULES) {
      if (re.test(key) && map[field] === undefined) {
        map[field] = i;
        break;
      }
    }
    // Loose fallbacks for headers like "Email (work)" or "Company / Firm".
    if (map.email === undefined && key.includes('mail')) map.email = i;
    if (map.company === undefined && /(company|firm|organi[sz]ation)/.test(key)) map.company = i;
  });
  return map;
}

const { STRICT_EMAIL_RE, cleanEmail, cleanLine, cleanMultiline, cleanCadence, LIMITS } = require('./sanitize');

// Kept for older callers. The real check is cleanEmail in lib/sanitize.js.
const EMAIL_RE = STRICT_EMAIL_RE;

// One spreadsheet row (array) -> clean contact object, or null if empty.
// An email that is not exactly one valid address (line breaks, spaces,
// angle brackets, commas, semicolons, over 254 characters...) becomes ''.
function normalizeRow(cells, map, tab) {
  const raw = (f) => (map[f] === undefined ? '' : String(cells[map[f]] ?? ''));
  const get = (f) => cleanLine(raw(f), 1000);
  let name = get('name');
  if (!name) name = [get('first'), get('last')].filter(Boolean).join(' ');
  const email = cleanEmail(raw('email'));
  if (!name && email) name = email.split('@')[0];
  if (!name) return null;
  return {
    name: cleanLine(name, LIMITS.name),
    email,
    company: cleanLine(raw('company'), LIMITS.company),
    title: cleanLine(raw('title'), LIMITS.title),
    phone: cleanLine(raw('phone'), LIMITS.phone),
    note: cleanMultiline(raw('note'), LIMITS.note),
    cadence_days: cleanCadence(get('cadence')),
    tab: tab ? cleanLine(tab, LIMITS.tab) || null : null,
  };
}

// Spread first touches across the cadence so a 300 person import does not
// all come due in week one. Index i lands in week (i mod weeks).
function spreadOffsetDays(i, cadenceDays) {
  const weeks = Math.max(1, Math.floor(cadenceDays / 7));
  return (i % weeks) * 7;
}

// Finds the header row in the first few rows of a sheet: the first row that
// maps a name (or first name) or an email column. Returns -1 when none.
function findHeaderRow(rows) {
  for (let i = 0; i < Math.min(rows.length, 6); i++) {
    const m = mapHeaders(rows[i]);
    if (m.email !== undefined || m.name !== undefined || m.first !== undefined) return i;
  }
  return -1;
}

module.exports = { HEADER_RULES, mapHeaders, normalizeRow, spreadOffsetDays, findHeaderRow, EMAIL_RE };
