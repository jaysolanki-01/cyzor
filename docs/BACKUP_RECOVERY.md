# Backups and recovery

Client data lives only in the Supabase database (tasks, metrics, reports and approved snapshots, users). Code is in git. Secrets live in Vercel.

## Two layers

1. **Supabase's own backups.** Which backups exist (daily, point-in-time) depends on your Supabase plan. Check **Database > Backups** in the dashboard for what your plan provides, and turn on point-in-time recovery if your plan offers it. I could not confirm plan details from here, so confirm them yourself.
2. **Your own logical backup**, independent of the plan. Weekly at minimum, and before any risky migration:

```bash
DATABASE_URL='postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres' ./scripts/backup-db.sh
```

It writes `backups/cyzor-<timestamp>.dump` (the `public` and `auth` schemas). Use the direct or session-pooler string from Project Settings > Database. The file holds client data and user emails: keep it encrypted, off the repo (`backups/` is git-ignored), with limited access.

## Prove it restores (do this once at launch, then each quarter)

An untested backup is a guess. Restore into a disposable local database and compare row counts with the source:

```bash
SOURCE_URL='<same connection string>' \
SCRATCH_URL='postgresql://postgres@localhost:5432/cyzor_restore_check' \
./scripts/restore-check.sh backups/cyzor-<timestamp>.dump
```

It refuses non-local scratch hosts and database names that do not contain `restore`, `scratch` or `test`. Every line should say `ok`. This script was run against a test database during development: all 12 tables matched.

## Recovering

- **A few rows deleted or edited wrongly:** restore the backup into a scratch database as above, copy the rows back with SQL. Task history is in `task_events`.
- **Bad migration:** Supabase point-in-time recovery if enabled, otherwise restore the last dump into a new project, point `NEXT_PUBLIC_SUPABASE_URL` and keys at it, and re-invite users (auth users are in the dump).
- **Lost `INTEGRATION_ENC_KEY`:** stored provider tokens cannot be decrypted. Reconnect each client in Admin > Integrations. Manual and already-synced metrics are unaffected.
- **Leaked secret:** rotate it in Vercel and redeploy. For the service role key, rotate in Supabase first. For `PAPR_WEBHOOK_SECRET`, change both apps in the same window.

## Approved reports

An approved report's `snapshot` is stored in the `reports` table, so the frozen version survives in every backup. Download and archive approved PDFs per client if clients need them outside CYZOR.
