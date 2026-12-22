# Launch checklist

Tick each item; do not go live with any open.

## Before launch
- [ ] New Supabase project (not STON or PAPR). `supabase db push` applied; 13 tables with RLS on; 14 services.
- [ ] Sign-ups disabled. Site URL and redirect URLs set. Custom SMTP set and a test email delivered.
- [ ] Invite and Magic link email templates changed to the `token_hash` form (see DEPLOYMENT.md). Test: invite a second address and sign in from the email.
- [ ] All Vercel environment variables set; service role key marked sensitive and absent from `NEXT_PUBLIC_*`.
- [ ] `/api/health` returns `{"ok":true,"db":true}`.
- [ ] First admin created with `bootstrap-admin.ts`. A second admin exists so access is not one person.
- [ ] Sentry DSN set; trigger a test error and confirm it arrives without cookies or tokens.
- [ ] Uptime monitor on `/api/health`.
- [ ] Restore check passed on a real backup.

## Functional run-through (use a test client)
- [ ] Add client, attach SEO and Social, **Generate tasks** twice: second run says nothing new.
- [ ] Assign tasks to a member. As that member: cannot see other members' tasks; start, count, submit.
- [ ] As admin: send back (note required), resubmit, approve. Dashboard delivery % moves only after approval.
- [ ] Start a timer; a second timer is refused. Add manual time.
- [ ] Results: enter metrics for two months. Report: add notes and plan, see the unapproved-work warning, approve, download PDF, check it matches the preview and has no DRAFT mark.
- [ ] Change a task after approval: report shows "Changed since approval"; the approved PDF is unchanged; approve again.
- [ ] Draft PDF says DRAFT on every page.
- [ ] Phone check: login, tasks board, approvals, time.
- [ ] `pnpm papr:test` twice with the same `--proposal-id`: second says `duplicate`.
- [ ] Cron: after first deploy, Vercel > Cron Jobs lists the job; run it on the 1st or call it with the secret and `?force=1`.

## After launch
- [ ] Make test clients inactive.
- [ ] Review the template targets with the team (they are drafts) and the due-day offsets.
- [ ] Confirm the due-date rule with the owner (see below).
- [ ] Decide how `targets` from PAPR should apply (currently stored, not applied).

## Known limits at launch
- Instagram, Meta Ads and Google Ads connections not built; manual entry works.
- Search Console is untested against a live Google account until you connect one.
- PDF uses Helvetica, not Sora/Lexend Deca; the logo files from `reference/logos/` are not yet in the app.
- The due-date rule (1st of month plus offset, clamped; one-off tasks only in the start month) was proposed, not confirmed.
