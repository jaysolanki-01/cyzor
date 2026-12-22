-- CYZOR schema. All tables have RLS enabled in 20261222000002_rls.sql.

create type public.user_role as enum ('admin', 'member');
create type public.task_status as enum ('todo', 'doing', 'review', 'done');
create type public.task_priority as enum ('low', 'normal', 'high');
create type public.task_source as enum ('auto', 'manual');
create type public.metric_source as enum ('search_console', 'instagram', 'meta_ads', 'google_ads', 'none');
create type public.metric_origin as enum ('manual', 'api');
create type public.report_status as enum ('draft', 'approved');

create function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  role public.user_role not null default 'member',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  external_ref text unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]+$'),
  name text not null,
  recurring boolean not null,
  metric_source public.metric_source not null default 'none',
  created_at timestamptz not null default now()
);

create table public.task_templates (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services (id) on delete cascade,
  title text not null,
  monthly_target integer not null check (monthly_target >= 0),
  unit text not null default 'task',
  sort_order integer not null default 0,
  default_offset_day integer not null default 0 check (default_offset_day >= 0),
  created_at timestamptz not null default now(),
  unique (service_id, title)
);

create table public.client_services (
  client_id uuid not null references public.clients (id) on delete cascade,
  service_id uuid not null references public.services (id) on delete restrict,
  start_month date not null check (start_month = date_trunc('month', start_month)::date),
  end_month date check (end_month is null or (end_month = date_trunc('month', end_month)::date and end_month >= start_month)),
  created_at timestamptz not null default now(),
  primary key (client_id, service_id)
);

create table public.client_template_overrides (
  client_id uuid not null references public.clients (id) on delete cascade,
  template_id uuid not null references public.task_templates (id) on delete cascade,
  target integer not null check (target >= 0),
  primary key (client_id, template_id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  service_id uuid references public.services (id) on delete set null,
  template_id uuid references public.task_templates (id) on delete set null,
  month date not null check (month = date_trunc('month', month)::date),
  title text not null check (length(trim(title)) > 0),
  assignee_id uuid references public.profiles (id) on delete set null,
  due_date date,
  priority public.task_priority not null default 'normal',
  status public.task_status not null default 'todo',
  target integer not null default 1 check (target >= 0),
  delivered integer not null default 0 check (delivered >= 0),
  unit text not null default 'task',
  source public.task_source not null default 'manual',
  review_note text,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- a task is done exactly when an admin has approved it
  constraint tasks_done_iff_approved check ((status = 'done') = (approved_at is not null)),
  constraint tasks_auto_has_template check (source = 'manual' or template_id is not null)
);
-- One template creates at most one task per client per month.
create unique index tasks_template_month_uq on public.tasks (client_id, template_id, month) where template_id is not null;
create index tasks_client_month_idx on public.tasks (client_id, month);
create index tasks_assignee_idx on public.tasks (assignee_id);

create table public.task_events (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  note text,
  created_at timestamptz not null default now()
);
create index task_events_task_idx on public.task_events (task_id, created_at);

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  minutes integer not null default 0 check (minutes >= 0 and minutes <= 1440),
  note text,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  check (ended_at is null or started_at is null or ended_at >= started_at)
);
-- One running timer per user.
create unique index time_entries_one_running_uq on public.time_entries (user_id) where started_at is not null and ended_at is null;
create index time_entries_task_idx on public.time_entries (task_id);

create table public.metrics (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  source public.metric_source not null check (source <> 'none'),
  key text not null,
  value numeric not null,
  origin public.metric_origin not null default 'manual',
  fetched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, month, source, key)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  notes text not null default '',
  next_plan text not null default '',
  status public.report_status not null default 'draft',
  snapshot jsonb,
  snapshot_hash text,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, month),
  constraint reports_approved_has_snapshot check (status = 'draft' or (snapshot is not null and snapshot_hash is not null and approved_at is not null))
);

create table public.integrations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  provider text not null check (provider in ('search_console', 'instagram', 'meta_ads', 'google_ads')),
  external_account_id text,
  token_ciphertext text,   -- app-level encrypted; never readable by browser roles
  key_id text,
  status text not null default 'disconnected' check (status in ('connected', 'disconnected', 'error')),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (client_id, provider)
);

create table public.inbound_events (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  external_id text not null,
  payload jsonb not null,
  processed_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  unique (source, external_id)
);

create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
create trigger clients_updated before update on public.clients for each row execute function public.set_updated_at();
create trigger tasks_updated before update on public.tasks for each row execute function public.set_updated_at();
create trigger metrics_updated before update on public.metrics for each row execute function public.set_updated_at();
create trigger reports_updated before update on public.reports for each row execute function public.set_updated_at();

-- Invite-only: a profile is created for each auth user. Role is always member;
-- an admin promotes users. Metadata is never trusted for role.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
