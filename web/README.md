# Marathon Group CRM Dashboard

Next.js dashboard over the Marathon pipeline's Neon Postgres database.
Dark navy "operator's cockpit" theme (IBM Plex Sans/Mono, electric blue
accents) implemented from the Claude Design handoff.

## Pages

- `/` — dashboard home: Today's Brief (the morning-brief agent's daily
  write-up), stat cards, pending email drafts with inline **Approve** /
  **Edit**, recent signals, and the agent-run activity feed.
- `/pipeline` — kanban board of all deals; drag cards between stages.
- `/queue` — approval flow for pending drafts (edit → approve / regenerate / skip).
- `/signals` — trigger events the news agent found (capital projects,
  funding, expansions, acquisitions, leadership changes).
- `/activity` — full audit trail: deal activities interleaved with agent runs.
- `/companies`, `/contacts` — directory CRUD.
- `/runs` — agent run history + manual pipeline trigger.
- `/deal/[id]` — full deal detail with draft editor, Approve, and Send.

## API

- `GET  /api/prospects` — list prospects + latest draft
- `GET  /api/prospects/[id]` — single prospect + draft
- `PUT  /api/prospects/[id]/draft` — save edited subject/body
- `POST /api/prospects/[id]/approve` — set draft status to `approved`
- `POST /api/prospects/[id]/send` — set status to `sent`, returns `mailto:` link

All pages and API routes sit behind Google sign in. Only addresses on
`ALLOWED_EMAILS` get in; `/login` sets a signed httpOnly session cookie.
There is no shared password any more.

## Local development

```bash
cd web
cp .env.example .env   # fill in the required values listed at the top of the file
npm install
npm run introspect     # sanity-check the live schema + data
npm run dev            # http://localhost:3000
npm test               # unit tests, no database or network needed
```

## Settings that matter before anyone pays

- `SESSION_SECRET` (required in production). Signs the sign in cookie. Give
  it its own random value, for example the output of `openssl rand -hex 32`.
  Do not reuse `TOKEN_ENC_KEY`. If it is missing the app falls back to
  `TOKEN_ENC_KEY` so nobody is locked out, logs a one time server warning,
  and Settings shows the owner a small warning. Setting it signs everyone
  out once.
- `GMAIL_REPLY_DETECTION` (default off). Off: Google is asked only for
  `openid`, `email` and `gmail.send`, the app cannot read Gmail, the daily
  `/api/cron/replies` job returns "skipped", and Mike marks replies with the
  "Replied" tick (This Week, Recently sent) or "They replied" (People page).
  A manual tick records the reply and restarts that person's cadence from
  today. Set it to `1` to request `gmail.readonly` and read replies
  automatically, as before. `gmail.readonly` is a restricted Google scope:
  a published app needs Google verification plus a yearly security
  assessment. After changing it, sign in again so Google shows the new
  permissions.
- `NEXT_PUBLIC_SUPPORT_EMAIL`. The support and privacy contact, defined in
  one place (`lib/support.js`). Until it is set, the privacy page, the login
  footer and Settings show `[GEORGE: fill in support email]`. Redeploy after
  setting it.
- `ANTHROPIC_API_KEY`. If it is missing or the AI is down, the Sunday job
  still writes notes from a plain template, tagged "Template, AI was
  unavailable" on This Week. They are drafts like any other: nothing sends
  without a tap.

## Deploy to Vercel

1. Import the repo in Vercel and set **Root Directory** to `web/`.
2. Add environment variables (Production + Preview):
   - `DATABASE_URL` — the same Neon connection string the pipeline uses
     (include `sslmode=require`).
   - The rest of the variables in `.env.example` (Google sign in,
     `ALLOWED_EMAILS`, `TOKEN_ENC_KEY`, `SESSION_SECRET`, `CRON_SECRET`, and
     so on). See "Settings that matter before anyone pays" below.
3. Deploy. No other configuration is needed — the app talks to Neon through
   `@neondatabase/serverless` (SQL over HTTPS), Neon's recommended driver for
   Vercel serverless. It also avoids raw-TCP egress restrictions in
   sandboxed/CI environments.
