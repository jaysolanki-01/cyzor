# CYZOR: build spec

CYZOR is Sarvopaya's client task management and monthly report web app. It is a production app for a small agency team in India.

## 0. How to work
1. Plan first. Show the plan, schema and open questions. Wait for approval before code.
2. Build one phase at a time (section 11). After each phase, run lint, type check, tests and build, say how to try it, and stop.
3. Check current official docs before using any library or external API. Do not rely on memory for API versions, scopes or metric names.
4. If something is unclear, ask. Do not invent business rules.
5. `reference/prototype.html` is a clickable prototype of the flows. Follow its behaviour, not its code. Where it differs from this file, this file wins.

## 1. Product
Sarvopaya has three apps:
- **STON**: sales activity and sales partner management (built)
- **PAPR**: proposals, invoices and finance (built)
- **CYZOR**: delivery tasks, approvals, time and client reports (this app)

Flow: STON raises a proposal request -> PAPR creates and sends the proposal -> client accepts -> CYZOR creates the client and the basic task list automatically.

Everything in CYZOR is scoped to a **selected client** and a **selected month**.

## 2. Stack
- Next.js (latest stable, App Router), TypeScript strict
- Supabase: Postgres, Auth, Row Level Security, Storage, scheduled jobs. A **new** Supabase project for CYZOR. Never touch the STON or PAPR databases.
- Tailwind CSS and shadcn/ui
- Zod for all input validation
- `@react-pdf/renderer` (or similar) for server-side PDF reports
- Vitest for unit tests, Playwright for end-to-end tests
- Deploy target: Vercel
- Time zone `Asia/Kolkata` for due dates, "today" and month boundaries. Store timestamps as `timestamptz`.

## 3. Roles
| Action | Admin | Team member |
|---|---|---|
| Manage users, clients, services, templates | Yes | No |
| See tasks | All | Own |
| Add a manual task | Any owner | Self only |
| Update delivered count, log time, submit | Yes | Own tasks |
| Approve or send back | Yes | No |
| Enter result metrics | Yes | No |
| Build and approve reports | Yes | No |

Sign-in is invite only (email magic link). No public sign-up. Clients do not log in. Enforce every rule in this table with RLS and server checks, not only in the UI.

## 4. Data model
- `profiles` (id = auth user, name, role: admin | member, active)
- `clients` (id, name, external_ref, active)
- `services` (id, key, name, recurring, metric_source)
- `task_templates` (id, service_id, title, monthly_target, unit, sort_order, default_offset_day)
- `client_services` (client_id, service_id, start_month, end_month)
- `client_template_overrides` (client_id, template_id, target), because targets differ by client
- `tasks` (id, client_id, service_id nullable, template_id nullable, month, title, assignee_id, due_date, priority, status, target, delivered, unit, source: auto | manual, review_note, approved_by, approved_at)
- `task_events` (task_id, actor_id, action, note, created_at): audit trail
- `time_entries` (task_id, user_id, date, minutes, note, started_at, ended_at)
- `metrics` (client_id, month, source, key, value, origin: manual | api, fetched_at)
- `reports` (client_id, month, notes, status: draft | approved, snapshot jsonb, approved_by, approved_at)
- `integrations` (client_id, provider, external_account_id, encrypted token reference, status, last_synced_at)
- `inbound_events` (source, external_id unique, payload, processed_at, error)

A unique index ensures one template creates at most one task per client per month. One-off services (`recurring = false`) create tasks only once per engagement.

## 5. Services and draft task templates
Targets are **drafts**, editable in the admin UI.

| Service | Recurring | Tasks (monthly target) | Results source |
|---|---|---|---|
| SEO + AEO + GEO | Yes | Keyword and AI-answer research 1, Blog articles 4, On-page optimisation 10, Backlinks and listings 8, Technical SEO fixes 5 | Search Console |
| Social media marketing | Yes | Content calendar 1, Static posts 12, Reels 4, Stories 8, Monthly insight review 1 | Instagram |
| Meta Ads management | Yes | Campaign plan 1, Ad creatives 6, Campaigns optimised 4 | Meta Ads |
| Google Ads management | Yes | Keyword and ad copy refresh 1, Campaigns optimised 4, Conversion tracking check 1 | Google Ads |
| D2C marketing | Yes | Offer and funnel plan 1, Campaign creatives 8, Retention messages 4 | none |
| Business website development | No | Sitemap and content 1, Page designs 5, Development 5, Testing and launch 1 | none |
| E-commerce store | No | Store design 1, Product listings 50, Payments and orders setup 1, Testing and launch 1 | none |
| Landing pages and funnels | No | Copy and design 1, Build and tracking 1 | none |
| Conversion rate optimisation | No | CRO audit 1, Fixes implemented 5 | none |
| WhatsApp automation | No | Message flows 3, Testing and handover 1 | none |
| CRM and lead management | No | Pipeline setup 1, Team training 1 | none |
| Workflow and AI automation | No | Automations built 3, Testing and handover 1 | none |
| Branding and design | No | Design concepts 3, Final files delivered 1 | none |
| Growth consulting | No | Digital audit 1, Growth strategy 1 | none |

## 6. Screens
Header: logo, client picker, month picker, user menu. Show the client's services as chips. Keep client and month in the URL.

1. **Dashboard**: delivery percentage, open, overdue, awaiting approval, time logged, progress by service
2. **Tasks**: board with To do, In progress, Awaiting approval, Approved; service filter; add manual task; counter such as "7 of 12 posts"
3. **Time**: one running timer per user, manual entry, log
4. **Approvals**: approve, or send back with a required note
5. **Results**: metrics per source for the month, manual entry, later "Sync now"
6. **Report**: preview, notes and next month's plan, approve, download PDF
7. **Admin**: users, clients, services, templates, targets, integrations, inbound events

Every screen needs loading, empty and error states, and must work on a phone.

## 7. Rules
- Status flow: todo -> doing -> review -> done. Send back: review -> doing.
- Only admin-approved tasks count as delivered. Delivery percentage = average over tasks of `min(1, delivered / target)`, with unapproved tasks as 0.
- Before approving a report, warn the admin about counted work that is not approved.
- Approving a report freezes a `snapshot`. The PDF is built from that snapshot. Later data changes mark it "changed since approval" and require approving again. Unapproved PDFs say DRAFT.
- On the 1st of each month, a scheduled job creates tasks for recurring services. It must be safe to run twice. Add a manual "Generate tasks" button.

## 8. Monthly report (PDF)
Cover with client name, month and "CYZOR by Sarvopaya". Then: summary; planned against delivered by service; results with last month, this month and change (for "average position", lower is better); work still open; next month's plan. No internal time data, staff notes or overdue labels.

## 9. PAPR handoff
`POST /api/webhooks/papr`, event `proposal.accepted`:
```json
{"event":"proposal.accepted","proposal_id":"...","accepted_at":"ISO-8601",
 "client":{"external_ref":"...","name":"..."},
 "services":[{"key":"seo","start_month":"2027-01","targets":{}}]}
```
- Verify an HMAC-SHA256 signature over timestamp and raw body with a shared secret; reject old timestamps.
- Idempotent on `proposal_id`. Match clients by `external_ref`, not by name.
- Unknown service keys are stored and shown to the admin, never dropped silently.
- A script sends a signed test event.
- `docs/PAPR_INTEGRATION.md` lets the PAPR side be implemented.

## 10. Integrations (after the core app works)
Order: Search Console, then Instagram insights, then Meta Ads and Google Ads.
- One adapter interface per provider: `connect`, `fetchMonth(client, month)`, `disconnect`.
- OAuth with read-only scopes where available. Tokens stay server side and encrypted. Never expose them to the browser or logs.
- Manual entry stays as a fallback. A sync must not silently overwrite a manual value.
- Before each adapter, list the app registrations, reviews and account permissions the owner must set up.

## 11. Phases and acceptance
1. **Foundation**: project, auth, roles, schema, RLS, seed data. Done when tests prove a member cannot read or change another member's tasks.
2. **Delivery**: clients, services, templates, task generation, board, approvals, time. Done when generating twice creates no duplicates.
3. **Reporting**: metrics entry, report preview, approval snapshot, PDF. Done when the PDF matches the approved snapshot.
4. **Handoff**: PAPR webhook and test script. Done when a repeated event changes nothing.
5. **Integrations**: one provider at a time.
6. **Launch**: error monitoring, backups, deployment guide, `README.md`.

## 12. Always
- Never commit secrets. Provide `.env.example` with names only.
- Never use the Supabase service role key in browser code.
- Every table has RLS enabled.
- Database changes go through migrations.
- Use fictional seed data, never real client data.
- Do not mark a phase complete while a test fails.

## 13. Brand
- Name: **CYZOR**. Line: **Plan • Deliver • Report**. Parent: Sarvopaya.
- Logos in `reference/logos/`. Use as given; do not redraw.
- Colours (light / dark): primary `#06705C` / `#2FD3B0`; on-primary `#FFFFFF` / `#05231D`; ink `#0B1424` / `#EEF3F7`; muted `#4A5568` / `#A9B6C6`; surface `#F4F7F6` / `#0B1424`; card `#FFFFFF` / `#131F33`; line `#DCE5E2` / `#27364F`
- Status: success `#1C6B32` / `#7BD88F`; warning `#8A5300` / `#F2BC5E`; danger `#B42323` / `#FF8A8A`. Always pair with a word.
- Logo teals: `#18C7A5`, `#0B8F76`, `#06392F`
- Fonts: Sora 700 for headings, Lexend Deca for body
- Radius: 8px controls, 12px cards. Spacing: 4, 8, 16, 24, 40px
- Voice: short and factual. Buttons start with a verb. No emoji.
