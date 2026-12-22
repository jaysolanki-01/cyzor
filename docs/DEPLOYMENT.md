# Deployment guide (Vercel + Supabase)

Do these in order. Use a **new** Supabase project for CYZOR. Do not reuse the STON or PAPR projects.

## 1. Supabase project

1. Create the project (pick a region near your team, for example Mumbai).
2. Apply the schema. With the Supabase CLI:
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```
   This applies every file in `supabase/migrations/` in order, including the 14 services and their draft task templates. Do **not** load `supabase/seed.sql`; it is demo data for local use only.
3. Confirm: Table editor shows 13 tables, each marked "RLS enabled", and `services` has 14 rows.

### Auth settings (Authentication in the dashboard)

| Setting | Value |
|---|---|
| Allow new users to sign up | **Off** (invite only) |
| Site URL | your production URL, e.g. `https://cyzor.example.com` |
| Redirect URLs | `https://cyzor.example.com/auth/callback` (and `http://localhost:3000/auth/callback` for local) |
| SMTP | **Custom SMTP** (Resend, Postmark, SES or your own). The built-in sender is rate limited and meant for testing. Magic links are how everyone signs in |

### Required: email templates

Invite emails from Supabase put the sign-in token in the URL *fragment* by default. A server cannot read a fragment, so invited users would land on the login page. Change the **Invite user** template (and the **Magic link** template, to be consistent) so the button links to CYZOR's callback with the token hash:

```html
<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite">Accept the invite</a>
```

For the Magic link template use `&type=magiclink`. The callback route handles both and also handles the normal `?code=` form.

### Keys you will copy

Project Settings > API: project URL, `anon` key, `service_role` key. The service role key is a secret: only in Vercel server environment variables, never in the browser, chat or git.

## 2. Vercel project

1. Import the Git repository. Framework: Next.js. Package manager: pnpm.
2. Environment variables (Production, and Preview if you use it):

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key (mark sensitive) |
| `NEXT_PUBLIC_SITE_URL` | production URL, no trailing slash |
| `CRON_SECRET` | `openssl rand -hex 32`. Vercel sends it as `Authorization: Bearer ...` to the cron route |
| `PAPR_WEBHOOK_SECRET` | `openssl rand -hex 32`. Share with the PAPR app only |
| `INTEGRATION_ENC_KEY` | `openssl rand -base64 32`. Back it up; losing it means reconnecting every provider |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | when you set up Search Console |
| `NEXT_PUBLIC_SENTRY_DSN` | optional, see below |

3. Deploy. Then check `https://<your-url>/api/health` returns `{"ok":true,"db":true}`.

### Scheduled job

`vercel.json` calls `/api/cron/generate-tasks` daily at 18:35 UTC (00:05 IST). The route acts only on the 1st in IST and is safe to run twice. Check Vercel > Cron Jobs after the first deploy. You can always press **Admin > Clients > Generate tasks** instead.

### Error monitoring (Sentry)

Create a Sentry project (platform: Next.js) and set `NEXT_PUBLIC_SENTRY_DSN`. Without it nothing is sent. Reports contain errors only (no performance data, no session replay), with cookies, tokens, request bodies, signatures and user data removed before sending. Add an alert rule for new issues. Source-map upload (optional) needs `@sentry/nextjs`'s build plugin and an auth token; not enabled here.

### Uptime

Point an uptime monitor at `/api/health` (expects 200). It returns 503 when the database does not answer.

## 3. First admin

On your own machine with `.env.local` filled in:

```bash
pnpm tsx --env-file=.env.local scripts/bootstrap-admin.ts you@example.com "Your Name"
```

This sends an invite and makes the user an admin. After that, invite everyone else from **Admin > Users**.

## 4. Connect PAPR

Give the PAPR team `docs/PAPR_INTEGRATION.md`, the production URL and `PAPR_WEBHOOK_SECRET`. Test with `pnpm papr:test --url https://<your-url>` using test data, then make the test client inactive in Admin.

## 5. After launch

Run through `docs/LAUNCH_CHECKLIST.md`, set up backups per `docs/BACKUP_RECOVERY.md`, and do one restore check.

## Updating

Merge to the main branch; Vercel deploys. For schema changes add a new file in `supabase/migrations/` (never edit an applied one) and run `supabase db push` **before** deploying code that needs it. Run `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db && pnpm build` first. `docs/ci-workflow.yml` is a ready CI file you can copy to `.github/workflows/`.
