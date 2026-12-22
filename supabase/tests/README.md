# Database tests

`pnpm test:db` starts a throwaway Postgres 16 on port 54329 (data in `/tmp/cyzor-pg`),
builds a fresh database from `bootstrap.sql` (a stub of Supabase's `auth` schema and roles)
plus every file in `supabase/migrations/`, then runs the RLS tests in `rls.test.ts`.

Requires Postgres 16 binaries (`/usr/lib/postgresql/16/bin`). Override with `PG_BIN`.
With the Supabase CLI and Docker you can instead run `supabase db reset` against the real stack.
