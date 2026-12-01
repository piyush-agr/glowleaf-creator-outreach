# Glowleaf creator outreach

Upload one Excel roster. The app invites every creator by email, reads their replies, negotiates inside your limits, escalates anything the brief does not cover, and sends the manager one summary.

**Live:** https://glowleaf-creator-outreach-nine.vercel.app (no login)

## What it does

- Checks the whole file first. Any error: every problem is listed by sheet, row and column, the manager is emailed, and nothing reaches creators.
- Offers `standard_fee`, agrees up to `max_fee`, counters once at exactly `max_fee`, then says a polite no. Code enforces this; the AI only reads replies and never sees `max_fee`.
- Escalates exclusivity, ad rights and other new terms with an email titled `ESCALATION [INV-004]`.
- One clarification, one reminder, global do-not-email list, hard close at 110 minutes.
- Ends with one email, `Creator outreach summary`:

```
INV-001 | CONFIRMED | 12000
INV-002 | DECLINED | -
INV-003 | NO_RESPONSE | -
INV-004 | ESCALATED | -
```

**Demo mode** (switch, top right) uses 1-minute timers and a 6-minute hard close. Emails are still real. "Try the sample roster" asks for your inbox and sends all six sample creators to `+tags` of it.

## Input format

`.xlsx` or `.xlsm`, up to 2 MB and 100 invitations. Template: `/glowleaf-template.xlsx`.

| Sheet | Columns |
|---|---|
| `Creators` | `creator_id, name, email, niche, standard_fee, max_fee` |
| `Invitations` | `invite_id, creator_id, campaign, deliverables, post_deadline, manager_email` |

Sheet and header names ignore case and spaces. Dates: Excel dates, `YYYY-MM-DD`, `DD-MM-YYYY` or `DD/MM/YYYY`.

## API

CORS is open. `BASE=https://glowleaf-creator-outreach-nine.vercel.app`

```bash
curl -F "file=@roster.xlsx" "$BASE/api/campaigns?demo=1"      # 201, or 422 with every error
curl "$BASE/api/campaigns/$ID"                                # states and summary_lines
curl "$BASE/api/campaigns/$ID/summary"                        # plain text
curl -o results.csv "$BASE/api/campaigns/$ID/export?format=csv"
curl "$BASE/api/health"
curl -X POST -H "x-tick-secret: $TICK_SECRET" "$BASE/api/tick"
```

A raw xlsx body also works. Other answers: `400` unreadable upload, `413` too big, `429` over 120 uploads an hour, `503` database unreachable. The in-app page `/api-docs` lists everything.

## Setup

1. `npm ci`
2. Copy `.env.example` to `.env.local` and fill it in. Gmail needs an app password and IMAP on.
3. Run the two files in `supabase/migrations/` on a Supabase project.
4. Create a Vercel project from the repo (region `bom1` is set in `vercel.json`).
5. `node scripts/sync-secrets.mjs https://your-app.vercel.app` copies the values to Vercel, GitHub Actions and Supabase Vault.
6. `npm run dev`

## Scheduler

Supabase `pg_cron` calls `POST /api/tick` every minute using the URL and secret stored in Vault. Backups: an open campaign page ticks on load and every 30 s, and a GitHub Action ticks every 10 minutes. A tick reads the inbox, processes replies, fires timers, sends queued mail and sends ready summaries. It is safe to run twice at once: rows are claimed with `FOR UPDATE SKIP LOCKED`, and every email has a unique key.

## Tests

`npm run typecheck`, `npm test`, `npm run build`. CI runs all three. See [docs/TEST_MATRIX.md](docs/TEST_MATRIX.md), [docs/DECISIONS.md](docs/DECISIONS.md) and [docs/COMPONENT_MAP.md](docs/COMPONENT_MAP.md).

## Limitations

- **No login, by design.** Anyone with the link can upload a roster that sends real email, and can read campaign pages, including creator emails and max fees, and the masked Mail centre. Use test addresses in demos.
- Gmail limits sending; the app stops at 450 a day and queues the rest.
- The AI free tier allows only a few requests a minute. Failed reads retry, then a cautious backup reader decides.
- A new email (not a reply) from a sender Gmail cannot verify is left unmatched.
- The inbox is read for the last two days, spam included. Unrelated mail is never stored.

## Live verification (1 December 2026, production)

| Check | Result |
|---|---|
| Opens with no login | Every page and `/api/health` returned 200 |
| Sample roster in demo mode, six outcomes | Settled in under 3 minutes with simulated replies; exact summary emailed; `ESCALATION [INV-005]` sent; no duplicate emails |
| Broken roster | 422 with both errors; only the manager was emailed |
| Layout | Checked at 390×844 and 1440×900; campaign and home pages for sideways overflow at 1280×720 |
| Repo | Public, `main` deployed by Vercel, secret scan clean |
| Real emailed reply read over IMAP | **Not yet tested**: needs a second mail account |
