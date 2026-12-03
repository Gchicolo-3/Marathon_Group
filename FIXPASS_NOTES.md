# Fix pass: must fix before anyone pays (2026-12-03)

Branch `chet/must-fix-2026-12-03`, stacked on PR #14 (`chet/session-1-2026-12-01`). Nothing was deployed and no Vercel, Neon or Google setting was touched.

## What changed (plain English)
1. **Next.js upgraded to 15.5.29** (was 15.5.20, which had a critical security hole). **Fonts are now self-hosted** from the `@fontsource` packages (IBM Plex, open license), so the build no longer downloads fonts from Google. That download was the likely cause of the failed Vercel preview (`next/font/google` error). The built output has no `fonts.googleapis.com` or `fonts.gstatic.com` references.
2. **Import emails are validated on the server** (`web/lib/sanitize.js`). Anything that is not exactly one plain address (line breaks, spaces, angle brackets, commas, semicolons, over 254 characters) is dropped and counted as `bad_email`; the person is still imported. Names, companies, titles, notes get control characters stripped and length caps. Sending also refuses a bad address or a line break in the subject, so old bad rows cannot be used to inject headers.
3. **Template fallback when AI is down.** If the key is missing or the AI fails, the weekly job writes a plain template note in Mike's sign-off instead of nothing. It is still a draft he reviews, tagged "Template, AI was unavailable". After two AI failures in one run it stops calling the AI. Re-running does not create duplicates (one pending note per person). Redo does not fall back, it shows a plain message.
4. **Privacy page and support contact.** The privacy text now matches the code, including the scope flag and the template fallback. The support email is a visible placeholder `[GEORGE: fill in support email]`, defined in one place (`web/lib/support.js`, set by `NEXT_PUBLIC_SUPPORT_EMAIL`). It also shows as "Help" on the login page and "Contact support" in Settings. No address was invented.
5. **Gmail read scope is now behind a flag.** `GMAIL_REPLY_DETECTION` is off by default: sign-in asks Google only for `openid`, `email` and `gmail.send`, the replies cron does nothing, and Mike taps a manual **Replied** button on a sent note (or "They replied" on the People page), which records the reply and resets the cadence. Set `GMAIL_REPLY_DETECTION=1` to get the old behavior back (needs `gmail.readonly` and signing in again). **The final choice is George's.**
6. **SESSION_SECRET messaging.** The fallback to `TOKEN_ENC_KEY` still works (nobody is signed out), but the server now logs a clear one-time warning, `.env.example` and the README say it needs its own random value, and Settings shows the owner a small warning while it is missing.

New database migration `008-touch-sources` is additive (adds `draft_source` and `reply_source` columns).

## Verified
- `npm test`: 36 node:test cases plus the keep-warm and auth scripts, all pass. `npm run build`: clean after `rm -rf .next`.
- Ran the app locally against a local Postgres with a mocked Anthropic service, including a forced AI outage:
  - Import with a CRLF address and an angle-bracket address stored both as no email (`bad_email: 2`); a good address was lowercased and saved.
  - Weekly job with AI failing wrote one template draft tagged `template`; a second run drafted 0 (no duplicates).
  - Replies job with the flag off returned `skipped` and touched nothing.
  - Manual Replied tick worked and recorded `reply_source = manual`.
  - Privacy page, login, keep-warm, settings and people screens render (desktop and phone screenshots).
- `npm audit --omit=dev`: critical is gone. Remaining: 1 moderate on `next` and 1 high on the `postcss` copy bundled inside Next (both only fixed by Next 16, a major upgrade), and 2 high on `xlsx` (no fix exists; it only parses files in the browser).

## Not verified
- A real Vercel build (the preview is the real test, please check it goes green).
- Real Google sign-in, so the send-only scope set (openid, email, gmail.send) and the userinfo address lookup have not run against Google.
- The Settings SESSION_SECRET warning in a live browser (covered by unit tests).
- Anything with a real Anthropic key.

## George must do manually
1. **Decide the Gmail read scope.** Pilot default is OFF (no replies read, manual Replied tick). Turning it on needs the restricted `gmail.readonly` scope: a published Google app needs Google verification plus a yearly security assessment, and while the Google app is in Testing mode, Gmail logins expire after 7 days.
2. **Fill in the support email:** set `NEXT_PUBLIC_SUPPORT_EMAIL` in Vercel and redeploy. Open `/privacy` and confirm the yellow marker is gone.
3. **Set `SESSION_SECRET`** in Vercel to its own random value (run `openssl rand -hex 32` yourself). Everyone signs in once more.
4. **Clean up unused env vars** on the Marathon Vercel project: `DASHBOARD_PASSWORD`, `EXPLORIUM_API_KEY`, `PERPLEXITY_API_KEY` appear unused by the keep-warm product, but Phase B code still references `EXPLORIUM_API_KEY` and `PERPLEXITY_API_KEY`, so only remove them if Phase B stays off for good.
5. After merging PR #14 and this one, run the new migration (it runs automatically on first use) and check the Vercel preview is green.

## Should-fix pass (2026-12-03)

- Header avatar shows the signed-in user's initials, clock uses the browser's own timezone.
- Favicon (app/icon.svg, allowed through middleware so the login page has it too).
- Note box grows to fit its text (fixes the cut-off sign-off on phones).
- First real Send asks to send a test to yourself first (Skip is one tap). Setting `test_sent` remembers it.
- Failure alerts: lib/alerts.js, off unless JOB_ALERTS=1 + RESEND_API_KEY + ALERT_EMAIL_TO.
- migrate-001 no longer fails on a fresh database (creates agent_runs, skips legacy copy when there is no legacy table). Migrations 001-006 ran clean on an empty DB.
- Setup page: progress bar, "still to do" line, heads-up about the test note.
- Tests: `npm test` now includes scripts/test-alerts.js.
