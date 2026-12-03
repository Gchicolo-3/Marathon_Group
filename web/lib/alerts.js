// Failure alerts for the scheduled jobs. OFF unless JOB_ALERTS=1.
//
// When a cron job throws, or finishes with errors, one plain email goes to
// ALERT_EMAIL_TO through Resend (RESEND_API_KEY, sender DIGEST_FROM). It says
// which job and what went wrong in one line. No contact names, no note text,
// no secrets. The same job alerts at most once every 6 hours, so a broken
// key does not flood anyone's inbox.
// db is loaded on first use, so tests that pass their own query never open it.
const dbQuery = (...args) => require('./db').query(...args);

const THROTTLE_HOURS = 6;

function alertsConfigured(env = process.env) {
  return String(env.JOB_ALERTS || '').trim() === '1'
    && !!String(env.RESEND_API_KEY || '').trim()
    && !!String(env.ALERT_EMAIL_TO || '').trim();
}

// Keep the message short and free of anything that looks like a key.
function scrub(text) {
  return String(text || '')
    .replace(/sk-[A-Za-z0-9_-]{6,}/g, '[redacted]')
    .replace(/[A-Za-z0-9_-]{40,}/g, '[redacted]')
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 300);
}

async function recentlyAlerted(job, { query = dbQuery } = {}) {
  const r = await query(
    `SELECT 1 FROM app_settings WHERE key = $1 AND updated_at > now() - ($2 || ' hours')::interval`,
    [`alert_last:${job}`, String(THROTTLE_HOURS)]
  );
  return r.rows.length > 0;
}

async function markAlerted(job, { query = dbQuery } = {}) {
  await query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, 'true'::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET updated_at = now()`,
    [`alert_last:${job}`]
  );
}

// Returns 'sent', or a short reason it did not send. Never throws: an alert
// problem must not make the job it is reporting on fail harder.
async function alertOwner(job, problem, { env = process.env, fetchImpl = fetch, query } = {}) {
  try {
    if (!alertsConfigured(env)) return 'skipped: alerts are off';
    const q = query ? { query } : {};
    if (await recentlyAlerted(job, q)) return 'skipped: already alerted recently';
    const baseUrl = String(env.APP_URL || '').replace(/\/$/, '');
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.DIGEST_FROM || 'Marathon CRM <onboarding@resend.dev>',
        to: [String(env.ALERT_EMAIL_TO).trim()],
        subject: `Marathon CRM: the ${job} job had a problem`,
        text:
          `The ${job} job did not finish cleanly.\n\n` +
          `What it said: ${scrub(problem)}\n\n` +
          (baseUrl ? `App: ${baseUrl}\n` : '') +
          `This alert is sent at most once every ${THROTTLE_HOURS} hours per job.`,
      }),
    });
    if (!res.ok) return `failed: Resend ${res.status}`;
    await markAlerted(job, q);
    return 'sent';
  } catch (err) {
    console.error('alertOwner:', err.message);
    return `failed: ${scrub(err.message)}`;
  }
}

module.exports = { alertOwner, alertsConfigured, scrub, THROTTLE_HOURS };
