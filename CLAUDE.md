# CYZOR

Client task and monthly report app for Sarvopaya. Full spec: `docs/SPEC.md` (read it first). Build one phase at a time; stop after each.

## Stack
Next.js 16 (App Router, `src/`), TypeScript strict, Supabase (Postgres, Auth, RLS), Tailwind 4, Zod, Vitest, Playwright, pnpm.
Next 16 differs from older versions: read `node_modules/next/dist/docs/` before using an API (e.g. `proxy.ts` replaces `middleware.ts`; `cookies()`, `headers()`, `searchParams`, `params` are async).

## Commands
- `pnpm dev` / `pnpm build`
- `pnpm lint` / `pnpm typecheck`
- `pnpm test` (unit, no DB) / `pnpm test:db` (RLS tests; needs local Postgres, see `supabase/tests/README.md`)
- `pnpm e2e` (Playwright; set `PW_CHROMIUM_PATH` to a Chromium binary if the default browser is missing)

## Conventions
- Time zone `Asia/Kolkata` for dates and months; use helpers in `src/lib/dates.ts`. Months are stored as the first day (`date`).
- Validate all input with Zod; re-check role on the server. UI checks are never the only guard.
- Database changes only via `supabase/migrations/`. Every table has RLS enabled.
- Buttons start with a verb. No emoji. Status always shown with a word, not colour alone.

## Rules (spec section 12)
- Never commit secrets; `.env.example` has names only.
- Never use the service role key in browser code (`src/lib/supabase/admin.ts` is server-only).
- Fictional seed data only.
- Do not mark a phase complete while a test fails.
- Do not invent business rules; ask.
