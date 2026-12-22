# CYZOR

Client task management and monthly reporting for **Sarvopaya**. *Plan • Deliver • Report.*

CYZOR is the delivery app in the Sarvopaya set: STON (sales) and PAPR (proposals, invoices) feed it, and CYZOR turns an accepted proposal into a client, a monthly task list, approvals, time tracking and a client PDF report.

- Spec: [`docs/SPEC.md`](docs/SPEC.md)
- PAPR handoff: [`docs/PAPR_INTEGRATION.md`](docs/PAPR_INTEGRATION.md)
- Search Console: [`docs/integrations/search-console.md`](docs/integrations/search-console.md)
- Deploying: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) and [`docs/LAUNCH_CHECKLIST.md`](docs/LAUNCH_CHECKLIST.md)
- Backups: [`docs/BACKUP_RECOVERY.md`](docs/BACKUP_RECOVERY.md)

## What it does

| Screen | Who | Purpose |
|---|---|---|
| Dashboard | everyone | Delivery %, open, overdue, awaiting approval, time, progress by service |
| Tasks | everyone (members see own) | Board: To do, In progress, Awaiting approval, Approved |
| Time | everyone | One running timer per user, manual entry, log |
| Approvals | admin | Approve, or send back with a required note |
| Results | admin | Monthly metrics per source; manual entry and Search Console sync |
| Report | admin | Preview, notes, plan, approve (freezes a snapshot), PDF |
| Admin | admin | Users, clients, services, templates, targets, integrations, inbound events |

Rules worth knowing: only admin-approved work counts as delivered; approving a report freezes it, and any later change marks it "changed since approval"; the 1st of each month tasks are generated for recurring services (safe to run twice). Everything is scoped to a client and a month in the URL. Dates use Asia/Kolkata.

## Stack

Next.js 16 (App Router), TypeScript strict, Supabase (Postgres, Auth, RLS), Tailwind 4, Zod, `@react-pdf/renderer`, Sentry (optional), Vitest, Playwright, pnpm. Hosted on Vercel.

## Run locally

Requires Node 22+ and pnpm.

```bash
pnpm install
cp .env.example .env.local   # fill in values from your Supabase project
pnpm dev
```

You need a Supabase project (a **new** one for CYZOR; never the STON or PAPR projects). Apply the migrations in `supabase/migrations/` (see the deployment guide), then create the first admin:

```bash
pnpm tsx --env-file=.env.local scripts/bootstrap-admin.ts you@example.com "Your Name"
```

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` | Run / build the app |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript |
| `pnpm test` | Unit tests (dates, delivery, report, PDF contents, signatures, encryption, adapters) |
| `pnpm test:db` | Database tests: RLS, approvals, generation, PAPR handoff, sync. Starts a throwaway local Postgres 16 on port 54329 |
| `pnpm e2e` | Playwright (signed-out and public endpoint checks). Set `PW_CHROMIUM_PATH` if the browser is elsewhere |
| `pnpm papr:test` | Send a signed test event to the PAPR webhook |

## Security model

- Invite-only sign-in by email link. No public sign-up. Clients never log in.
- Every table has Row Level Security. Members see and change only their own tasks; admin-only actions run through checked database functions. Tests prove it.
- The service role key is used only in server code (`src/lib/supabase/admin.ts` imports `server-only`).
- Integration tokens are encrypted (AES-256-GCM) and unreadable by the browser database role.
- Webhook requests are HMAC-signed with a 5 minute window and are idempotent.
- Error reports are scrubbed of cookies, tokens, request bodies and personal data before leaving the app.

## Not built yet

Instagram insights, Meta Ads and Google Ads connections (manual entry works for all three). Each needs its own app registration; see the spec section 10.
