-- Row Level Security, privilege grants, task guards and approval RPCs.

-- Helpers. SECURITY DEFINER so they can read profiles regardless of caller RLS.
create function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active)
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and role = 'admin')
$$;

-- Trusted server contexts (migrations, service role) skip member-only guards.
create function public.is_trusted_context() returns boolean
language sql stable as $$
  select current_user in ('postgres', 'service_role', 'supabase_admin')
$$;

-- Privileges: nothing for anon; explicit grants for signed-in users.
revoke all on all tables in schema public from anon, authenticated, public;
revoke all on all functions in schema public from anon, public;
grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

grant select on public.profiles, public.clients, public.services, public.task_templates,
  public.client_services, public.client_template_overrides to authenticated;
grant insert, update, delete on public.clients, public.services, public.task_templates,
  public.client_services, public.client_template_overrides to authenticated;
grant update (name, role, active) on public.profiles to authenticated;

grant select, insert, update, delete on public.tasks to authenticated;
grant select on public.task_events to authenticated;
grant select, insert, update, delete on public.time_entries to authenticated;
grant select, insert, update, delete on public.metrics, public.reports to authenticated;
grant select on public.inbound_events to authenticated;
-- integrations: token columns are never readable by browser roles.
grant select (id, client_id, provider, external_account_id, status, last_synced_at, created_at)
  on public.integrations to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.services enable row level security;
alter table public.task_templates enable row level security;
alter table public.client_services enable row level security;
alter table public.client_template_overrides enable row level security;
alter table public.tasks enable row level security;
alter table public.task_events enable row level security;
alter table public.time_entries enable row level security;
alter table public.metrics enable row level security;
alter table public.reports enable row level security;
alter table public.integrations enable row level security;
alter table public.inbound_events enable row level security;

-- profiles: active users read all (names only); admin edits.
create policy profiles_select on public.profiles for select to authenticated
  using (public.is_active_user());
create policy profiles_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Reference/config tables: read for active users, write for admin.
do $$
declare t text;
begin
  foreach t in array array['clients', 'services', 'task_templates', 'client_services', 'client_template_overrides'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_active_user())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_admin())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_admin())', t || '_delete', t);
  end loop;
end $$;

-- tasks
create policy tasks_select on public.tasks for select to authenticated
  using (public.is_admin() or (public.is_active_user() and assignee_id = auth.uid()));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (
    public.is_admin()
    or (public.is_active_user() and assignee_id = auth.uid() and source = 'manual'
        and status = 'todo' and delivered = 0 and approved_at is null and approved_by is null
        and template_id is null)
  );
create policy tasks_update on public.tasks for update to authenticated
  using (public.is_admin() or (public.is_active_user() and assignee_id = auth.uid()))
  with check (public.is_admin() or (public.is_active_user() and assignee_id = auth.uid()));
create policy tasks_delete on public.tasks for delete to authenticated
  using (public.is_admin());

-- Guard: members may only move their own task forward (todo<->doing, doing->review)
-- and change the delivered count. Everything else is admin-only.
create function public.tasks_member_guard() returns trigger
language plpgsql as $$
begin
  if public.is_trusted_context() or public.is_admin() then
    return new;
  end if;
  if old.status in ('review', 'done') then
    raise exception 'Task is awaiting approval or approved' using errcode = '42501';
  end if;
  if (new.client_id, new.service_id, new.template_id, new.month, new.title, new.assignee_id,
      new.due_date, new.priority, new.target, new.unit, new.source, new.review_note,
      new.approved_by, new.approved_at)
     is distinct from
     (old.client_id, old.service_id, old.template_id, old.month, old.title, old.assignee_id,
      old.due_date, old.priority, old.target, old.unit, old.source, old.review_note,
      old.approved_by, old.approved_at) then
    raise exception 'Members can only change status and delivered count' using errcode = '42501';
  end if;
  if new.status <> old.status
     and not ((old.status = 'todo' and new.status = 'doing')
           or (old.status = 'doing' and new.status in ('todo', 'review'))) then
    raise exception 'Status change not allowed: % to %', old.status, new.status using errcode = '42501';
  end if;
  return new;
end $$;
create trigger tasks_member_guard before update on public.tasks
  for each row execute function public.tasks_member_guard();

-- Audit trail written by trigger so it cannot be skipped. Optional note comes
-- from the transaction-local setting cyzor.note (set by the RPCs below).
create function public.log_task_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare note text := nullif(current_setting('cyzor.note', true), '');
begin
  if tg_op = 'INSERT' then
    insert into task_events (task_id, actor_id, action) values (new.id, auth.uid(), 'created');
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into task_events (task_id, actor_id, action, note) values (
      new.id, auth.uid(),
      case when new.status = 'done' then 'approved'
           when old.status = 'review' and new.status = 'doing' then 'sent_back'
           else 'status:' || old.status || '>' || new.status end,
      note);
  end if;
  if new.delivered is distinct from old.delivered then
    insert into task_events (task_id, actor_id, action, note)
    values (new.id, auth.uid(), 'delivered:' || old.delivered || '>' || new.delivered, null);
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    insert into task_events (task_id, actor_id, action) values (new.id, auth.uid(), 'reassigned');
  end if;
  return new;
end $$;
create trigger tasks_log_event after insert or update on public.tasks
  for each row execute function public.log_task_event();

create policy task_events_select on public.task_events for select to authenticated
  using (public.is_admin() or exists (select 1 from public.tasks t where t.id = task_id and t.assignee_id = auth.uid() and public.is_active_user()));
-- No insert/update/delete policies or grants: append-only via trigger.

-- Approval RPCs (admin only, checked inside).
create function public.approve_task(p_task_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  update tasks set status = 'done', approved_by = auth.uid(), approved_at = now(), review_note = null
   where id = p_task_id and status = 'review';
  if not found then
    raise exception 'Task is not awaiting approval' using errcode = 'P0001';
  end if;
end $$;

create function public.send_back_task(p_task_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if p_note is null or length(trim(p_note)) = 0 then
    raise exception 'A note is required to send a task back' using errcode = 'P0001';
  end if;
  perform set_config('cyzor.note', p_note, true);
  update tasks set status = 'doing', review_note = p_note, approved_by = null, approved_at = null
   where id = p_task_id and status = 'review';
  if not found then
    raise exception 'Task is not awaiting approval' using errcode = 'P0001';
  end if;
end $$;
revoke all on function public.approve_task(uuid), public.send_back_task(uuid, text) from public, anon;
grant execute on function public.approve_task(uuid), public.send_back_task(uuid, text) to authenticated, service_role;
grant execute on function public.is_admin(), public.is_active_user(), public.is_trusted_context() to authenticated;

-- time_entries: own rows, on tasks the user can see.
create policy time_select on public.time_entries for select to authenticated
  using (public.is_active_user() and (user_id = auth.uid() or public.is_admin()));
create policy time_insert on public.time_entries for insert to authenticated
  with check (public.is_active_user() and user_id = auth.uid()
              and exists (select 1 from public.tasks t where t.id = task_id));
create policy time_update on public.time_entries for update to authenticated
  using (public.is_active_user() and user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.tasks t where t.id = task_id));
create policy time_delete on public.time_entries for delete to authenticated
  using (public.is_active_user() and user_id = auth.uid());

-- Admin-only tables.
create policy metrics_admin on public.metrics for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy reports_admin on public.reports for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy integrations_select on public.integrations for select to authenticated
  using (public.is_admin());
create policy inbound_events_select on public.inbound_events for select to authenticated
  using (public.is_admin());
-- integrations and inbound_events are written by the server (service role) only.
