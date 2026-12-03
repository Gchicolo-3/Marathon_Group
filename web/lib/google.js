// Google OAuth + Gmail API for the connected sender account.
//
// One account is connected at a time (Mike's). Tokens live in gmail_accounts
// encrypted with TOKEN_ENC_KEY, see lib/token-crypto.js. Nothing in this file
// logs a token. All HTTP goes through `http` so tests can swap in a mock.
//
// Pure helpers (buildMime, extractText, replyMessagesInThread) have no I/O
// and are unit tested in scripts/test-gmail.js.
const crypto = require('crypto');
const db = require('./db');
const { encrypt, decrypt } = require('./token-crypto');
const { cleanEmail, isValidEmail, hasHeaderBreak } = require('./sanitize');
const { replyDetectionEnabled } = require('./flags');

const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
// Scopes with reply detection ON (GMAIL_REPLY_DETECTION=1): exactly what the
// app asked for before the flag existed.
const SCOPES = [SEND_SCOPE, READ_SCOPE];
// Scopes with reply detection OFF (the default): send only, plus the
// non-sensitive openid + email scopes so we can learn the mailbox address
// (Gmail's /profile call needs a read scope).
const SEND_ONLY_SCOPES = ['openid', 'email', SEND_SCOPE];
const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

function scopesFor(env = process.env) {
  return replyDetectionEnabled(env) ? [...SCOPES] : [...SEND_ONLY_SCOPES];
}

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const STATE_COOKIE = 'google_oauth_state';

// Swappable for tests: setHttp(async (url, init) => Response-like)
let http = (...args) => fetch(...args);
function setHttp(fn) { http = fn || ((...args) => fetch(...args)); }

// GOOGLE_REDIRECT_URI is optional: without it (or when the request comes in
// on a different host, e.g. a preview deploy) the callback URL is built from
// the request's own origin. Google only accepts URIs registered on the OAuth
// client, so each host used must be added in the Google Cloud console.
function isConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.TOKEN_ENC_KEY);
}

function missingConfig() {
  return ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'TOKEN_ENC_KEY']
    .filter((k) => !process.env[k]);
}

function redirectUriFor(origin) {
  const fixed = (process.env.GOOGLE_REDIRECT_URI || '').trim();
  if (fixed) {
    try {
      if (!origin || new URL(fixed).origin === origin) return fixed;
    } catch { /* malformed env value: fall through */ }
  }
  return `${origin}/api/google/callback`;
}

/* ------------------------------- OAuth -------------------------------- */

function newState() {
  return crypto.randomBytes(16).toString('base64url');
}

function authUrl(state, redirectUri) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopesFor().join(' '),
    access_type: 'offline',
    prompt: 'select_account consent',
    include_granted_scopes: 'false',
    state,
  });
  return `${AUTH_URL}?${p.toString()}`;
}

async function tokenRequest(params) {
  const res = await http(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      ...params,
    }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Google's error bodies carry no secrets ("invalid_grant" etc.).
    const err = new Error(`Google token endpoint ${res.status}: ${data.error || 'unknown'} ${data.error_description || ''}`.trim());
    err.googleError = data.error || null;
    throw err;
  }
  return data;
}

// Shown to Mike when the stored Gmail permission no longer works (Google
// answers invalid_grant: he revoked access, changed his password, or the
// grant expired). The raw Google text goes to the server log only.
const RECONNECT_MESSAGE = 'Gmail needs to be reconnected. Go to Settings and tap Reconnect Gmail, then try again.';

function reconnectError() {
  const err = new Error(RECONNECT_MESSAGE);
  err.code = 'GMAIL_RECONNECT';
  return err;
}

function isReconnectError(err) {
  return !!err && (err.code === 'GMAIL_RECONNECT' || err.googleError === 'invalid_grant');
}

// Authorization code -> tokens. Returns { access_token, refresh_token, expires_in, scope }.
function exchangeCode(code, redirectUri) {
  return tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri });
}

function refreshAccessToken(refreshToken) {
  return tokenRequest({ refresh_token: refreshToken, grant_type: 'refresh_token' });
}

/* ------------------------------ accounts ------------------------------ */

// Mailbox address via Gmail (needs gmail.readonly). Used when reply
// detection is on, same as before the flag existed.
async function profileEmail(accessToken) {
  const profile = await gmailFetch(accessToken, '/profile');
  return (profile.emailAddress || '').toLowerCase();
}

// Mailbox address via OpenID Connect userinfo (needs openid + email). Used
// when reply detection is off and the app holds no Gmail read scope.
async function userinfoEmail(accessToken) {
  const res = await http(USERINFO_URL, { headers: { Authorization: `Bearer ${accessToken}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google userinfo ${res.status}: ${data.error || 'unknown'}`);
  if (data.email_verified === false || data.email_verified === 'false') {
    throw new Error('Google says this email address is not verified');
  }
  return String(data.email || '').toLowerCase();
}

// Completes a connection: exchanges the code, checks the scopes Google
// actually granted, looks up the mailbox address, and stores the tokens.
// Only one account is kept; connecting a new one replaces the old.
// authorize(email) runs before anything is stored; throw from it to refuse
// the account (used by Sign in with Google to enforce the allowlist).
// With keepExisting, a plain sign in by a second allowed person (George
// testing) does not replace a mailbox that is already connected (Mike's).
async function connectWithCode(code, { authorize, redirectUri, keepExisting = false } = {}) {
  const tokens = await exchangeCode(code, redirectUri);
  const granted = (tokens.scope || '').split(/\s+/);
  const reading = replyDetectionEnabled();
  // Only the Gmail scopes are checked here. Google reports "email" back as
  // .../userinfo.email; the userinfo lookup below fails if it is missing.
  const missing = scopesFor().filter((s) => s.includes('/auth/gmail.') && !granted.includes(s));
  if (missing.length) {
    throw new Error(reading
      ? 'Google did not grant the Gmail send and read permissions. Click Connect again and tick both boxes.'
      : 'Google did not grant the Gmail send permission. Click Connect again and tick the box to send email.');
  }
  if (!tokens.refresh_token) {
    throw new Error('Google did not return a refresh token. Remove the app at myaccount.google.com/permissions and connect again.');
  }

  const email = reading ? await profileEmail(tokens.access_token) : await userinfoEmail(tokens.access_token);
  if (!email) throw new Error('Could not read the mailbox address');
  if (authorize) await authorize(email);

  if (typeof keepExisting === 'function' ? keepExisting(email) : keepExisting) {
    const cur = await db.query(`SELECT email FROM gmail_accounts ORDER BY connected_at DESC LIMIT 1`);
    const current = cur.rows[0]?.email;
    if (current && current !== email) return { email, connected: false, keptEmail: current };
  }

  const expiresAt = new Date(Date.now() + (Number(tokens.expires_in) || 3600) * 1000);
  await db.query(`DELETE FROM gmail_accounts WHERE email <> $1`, [email]);
  await db.query(
    `INSERT INTO gmail_accounts (email, refresh_token_enc, access_token_enc, expires_at, connected_at)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (email) DO UPDATE
       SET refresh_token_enc = EXCLUDED.refresh_token_enc,
           access_token_enc = EXCLUDED.access_token_enc,
           expires_at = EXCLUDED.expires_at,
           connected_at = now()`,
    [email, encrypt(tokens.refresh_token), encrypt(tokens.access_token), expiresAt]
  );
  return { email, connected: true };
}

// Public shape for the UI. Never includes tokens. Returns null when the
// table does not exist yet (migration 006 not run) or nothing is connected.
async function getStatus() {
  if (!isConfigured()) return { connected: false, configured: false, missing: missingConfig() };
  try {
    const r = await db.query(`SELECT email, connected_at FROM gmail_accounts ORDER BY connected_at DESC LIMIT 1`);
    const row = r.rows[0];
    const reply_detection = replyDetectionEnabled();
    return row
      ? { connected: true, configured: true, email: row.email, connected_at: row.connected_at, reply_detection }
      : { connected: false, configured: true, reply_detection };
  } catch (err) {
    console.error('gmail status:', err.message);
    return { connected: false, configured: true, error: 'Run migration 006 first' };
  }
}

async function isConnected() {
  return (await getStatus()).connected === true;
}

async function disconnect() {
  await db.query(`DELETE FROM gmail_accounts`);
}

// Returns { email, accessToken }, refreshing (and persisting) when the
// stored access token has under a minute left.
async function getAccount() {
  if (!isConfigured()) throw new Error(`Gmail is not configured: set ${missingConfig().join(', ')}`);
  const r = await db.query(
    `SELECT id, email, refresh_token_enc, access_token_enc, expires_at
     FROM gmail_accounts ORDER BY connected_at DESC LIMIT 1`
  );
  const row = r.rows[0];
  if (!row) throw new Error('Gmail is not connected');

  const fresh = row.access_token_enc && row.expires_at &&
    new Date(row.expires_at).getTime() - Date.now() > 60 * 1000;
  if (fresh) return { email: row.email, accessToken: decrypt(row.access_token_enc) };

  let t;
  try {
    t = await refreshAccessToken(decrypt(row.refresh_token_enc));
  } catch (err) {
    if (isReconnectError(err)) {
      console.error('gmail refresh refused by Google:', err.message);
      throw reconnectError();
    }
    throw err;
  }
  const expiresAt = new Date(Date.now() + (Number(t.expires_in) || 3600) * 1000);
  await db.query(
    `UPDATE gmail_accounts SET access_token_enc = $2, expires_at = $3 WHERE id = $1`,
    [row.id, encrypt(t.access_token), expiresAt]
  );
  return { email: row.email, accessToken: t.access_token };
}

/* ------------------------------ Gmail API ----------------------------- */

async function gmailFetch(accessToken, path, init = {}) {
  const res = await http(`${GMAIL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error?.message || data.error || `HTTP ${res.status}`;
    const err = new Error(`Gmail API ${path} ${res.status}: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function encodeHeaderWord(s) {
  // RFC 2047 for non-ASCII subjects / names.
  return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
}

// Display names: plain letters, digits, spaces, dots, apostrophes and
// hyphens go as is. Anything else (commas, angle brackets, quotes, "@",
// non-ASCII) is RFC 2047 encoded so it can never read as a second address.
function encodeDisplayName(s) {
  const v = String(s);
  return /^[A-Za-z0-9 .'-]*$/.test(v) ? v : `=?UTF-8?B?${Buffer.from(v, 'utf8').toString('base64')}?=`;
}

function newMessageId(fromEmail) {
  const domain = (fromEmail.split('@')[1] || 'marathon.local').toLowerCase();
  return `<${crypto.randomUUID()}@${domain}>`;
}

// Thrown when a header value could break out of its line (header injection).
function unsafeHeaderError(field) {
  const err = new Error(`Not sent: the ${field} contains a line break or an invalid address.`);
  err.code = 'UNSAFE_HEADER';
  return err;
}

// RFC 2822 message, text/plain. Returns { raw (base64url), messageId }.
// Defense in depth: refuses (throws) when any header value has CR or LF,
// or when To / From is not exactly one plain address. Callers should have
// cleaned these already; this is the last check before Gmail.
function buildMime({ from, fromName, to, toName, subject, body, inReplyTo, references, messageId }) {
  const headerValues = { recipient: to, 'recipient name': toName, sender: from, 'sender name': fromName, subject, 'reply id': inReplyTo, references, 'message id': messageId };
  for (const [field, v] of Object.entries(headerValues)) {
    if (v != null && hasHeaderBreak(v)) throw unsafeHeaderError(field);
  }
  if (!isValidEmail(to)) throw unsafeHeaderError('recipient');
  if (!isValidEmail(from)) throw unsafeHeaderError('sender');
  to = cleanEmail(to);
  from = cleanEmail(from);
  const id = messageId || newMessageId(from);
  const fromHeader = fromName ? `${encodeDisplayName(fromName)} <${from}>` : from;
  const toHeader = toName ? `${encodeDisplayName(toName)} <${to}>` : to;
  const lines = [
    `From: ${fromHeader}`,
    `To: ${toHeader}`,
    `Subject: ${encodeHeaderWord(subject || '')}`,
    `Message-ID: ${id}`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
  ];
  if (inReplyTo) lines.push(`In-Reply-To: ${inReplyTo}`);
  if (references) lines.push(`References: ${references}`);
  const text = Buffer.from((body || '').replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64');
  const mime = `${lines.join('\r\n')}\r\n\r\n${text.match(/.{1,76}/g)?.join('\r\n') || ''}\r\n`;
  return { raw: Buffer.from(mime, 'utf8').toString('base64url'), messageId: id };
}

// Sends through users.messages.send. Returns { id, threadId, messageId } where
// id/threadId are Gmail's and messageId is the RFC Message-ID header.
async function sendMail({ to, toName, subject, body, inReplyTo, references, threadId }) {
  const { email, accessToken } = await getAccount();
  const { raw, messageId } = buildMime({ from: email, to, toName, subject, body, inReplyTo, references });
  const payload = threadId ? { raw, threadId } : { raw };
  const sent = await gmailFetch(accessToken, '/messages/send', { method: 'POST', body: JSON.stringify(payload) });
  return { id: sent.id, threadId: sent.threadId, messageId, from: email };
}

async function getThread(threadId) {
  // Reading threads needs gmail.readonly, which is only requested when
  // reply detection is on.
  if (!replyDetectionEnabled()) throw new Error('Gmail reply detection is off (GMAIL_REPLY_DETECTION)');
  const { email, accessToken } = await getAccount();
  const thread = await gmailFetch(accessToken, `/threads/${encodeURIComponent(threadId)}?format=full`);
  return { thread, ownEmail: email };
}

/* ---------------------------- thread parsing --------------------------- */

function header(message, name) {
  const h = (message.payload?.headers || []).find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : '';
}

function decodeBody(data) {
  return data ? Buffer.from(data, 'base64url').toString('utf8') : '';
}

function stripHtml(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

// Plain text of a message: first text/plain part, else stripped text/html.
function extractText(message) {
  let plain = '', html = '';
  const walk = (part) => {
    if (!part) return;
    const mime = part.mimeType || '';
    if (mime === 'text/plain' && part.body?.data && !plain) plain = decodeBody(part.body.data);
    else if (mime === 'text/html' && part.body?.data && !html) html = decodeBody(part.body.data);
    (part.parts || []).forEach(walk);
  };
  walk(message.payload);
  return (plain || stripHtml(html)).trim();
}

// Drops the quoted original from a reply so the classifier sees only the
// new text. Conservative: only cuts at the usual "On ... wrote:" line or a
// run of quoted lines.
function newTextOnly(text) {
  const lines = text.split('\n');
  const cut = lines.findIndex((l, i) =>
    /^On .{6,200}wrote:\s*$/.test(l.trim()) ||
    /^-{2,}\s*Original Message\s*-{2,}$/i.test(l.trim()) ||
    (l.trim().startsWith('>') && i > 0 && lines.slice(i, i + 3).every((x) => x.trim().startsWith('>') || x.trim() === ''))
  );
  return (cut > 0 ? lines.slice(0, cut) : lines).join('\n').trim();
}

function addressOf(headerValue) {
  const m = /<([^>]+)>/.exec(headerValue || '');
  return (m ? m[1] : headerValue || '').trim().toLowerCase();
}

// Messages in a thread that are replies to us: not sent by the connected
// account, not in a seen set, and newer than `afterMs` (the intro's send
// time, when known). Each item: { id, threadId, from, date, text }.
function replyMessagesInThread(thread, { ownEmail, seen = new Set(), afterMs = 0 } = {}) {
  const own = (ownEmail || '').toLowerCase();
  const out = [];
  for (const m of thread.messages || []) {
    if (!m || seen.has(m.id)) continue;
    if ((m.labelIds || []).includes('SENT') || (m.labelIds || []).includes('DRAFT')) continue;
    const from = addressOf(header(m, 'From'));
    if (own && from === own) continue;
    const date = Number(m.internalDate) || 0;
    if (afterMs && date && date < afterMs) continue;
    out.push({ id: m.id, threadId: m.threadId, from, date, text: newTextOnly(extractText(m)) });
  }
  return out.sort((a, b) => a.date - b.date);
}

module.exports = {
  SCOPES, SEND_ONLY_SCOPES, scopesFor, STATE_COOKIE, RECONNECT_MESSAGE, isReconnectError, isConfigured, missingConfig, redirectUriFor, setHttp,
  newState, authUrl, exchangeCode, refreshAccessToken,
  connectWithCode, getStatus, isConnected, disconnect, getAccount,
  buildMime, sendMail, getThread,
  extractText, newTextOnly, replyMessagesInThread,
};
