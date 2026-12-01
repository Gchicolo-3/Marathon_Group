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

module.exports = { phaseBCronsEnabled, PHASE_B_CRONS_OFF };
