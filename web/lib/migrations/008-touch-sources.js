// Migration 008: where a keep warm note and its reply came from.
//
//   touches.draft_source: 'ai' (written by the model) or 'template' (the
//                         plain fallback used when the AI was unavailable).
//                         NULL on rows written before this migration.
//   touches.reply_source: 'gmail' (found by the reply reader) or 'manual'
//                         (Mike ticked "Replied").
//
// Purely additive and idempotent, same as 005 to 007.
async function run(db) {
  await db.query(`ALTER TABLE touches ADD COLUMN IF NOT EXISTS draft_source text`);
  await db.query(`ALTER TABLE touches ADD COLUMN IF NOT EXISTS reply_source text`);
  const check = await db.query(
    `SELECT count(*)::int AS columns FROM information_schema.columns
     WHERE table_name = 'touches' AND column_name IN ('draft_source', 'reply_source')`
  );
  return check.rows[0];
}

module.exports = { run };
