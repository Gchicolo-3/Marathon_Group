// Feature switches read from Vercel env vars. Pure, no I/O, unit tested in
// scripts/test-keepwarm.js.

// Phase B (prospecting / outbound) scheduled jobs: /api/cron/pipeline,
// /api/cron/digest and /api/cron/enrich. They stay listed in vercel.json so
// turning them on is one env change, but each route returns "skipped" before
// doing any work unless ENABLE_PHASE_B_CRONS=1 is set. Phase A (keep warm
// Sunday job and the reply reader) does not look at this flag.
function phaseBCronsEnabled(env = process.env) {
  return String(env.ENABLE_PHASE_B_CRONS || '').trim() === '1';
}

const PHASE_B_CRONS_OFF = {
  skipped: 'Phase B crons are off. Set ENABLE_PHASE_B_CRONS=1 in Vercel to turn them on.',
};

// Gmail reply detection. OFF unless GMAIL_REPLY_DETECTION=1.
//   Off (the pilot default): sign in asks Google only for openid, email and
//   gmail.send. The reply reader cron (/api/cron/replies) returns "skipped"
//   without touching Gmail, and Mike marks replies by hand with the
//   "Replied" tick on a sent note or a person.
//   On: sign in also asks for gmail.readonly and the reply reader opens the
//   threads of notes this app sent, as before. gmail.readonly is a
//   restricted scope: a published app needs Google verification and a yearly
//   security assessment to use it.
function replyDetectionEnabled(env = process.env) {
  return String(env.GMAIL_REPLY_DETECTION || '').trim() === '1';
}

const REPLY_DETECTION_OFF = {
  skipped: 'Gmail reply detection is off. Set GMAIL_REPLY_DETECTION=1 in Vercel to turn it on.',
};

module.exports = { phaseBCronsEnabled, PHASE_B_CRONS_OFF, replyDetectionEnabled, REPLY_DETECTION_OFF };
