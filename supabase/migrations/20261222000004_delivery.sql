-- Phase 2: task generation and timers.

-- Generate tasks for one client (or all active clients when p_client is null) for a month.
-- Idempotent: the unique index tasks_template_month_uq makes a repeat run insert nothing.
-- Rule (pending owner confirmation): due_date = 1st of month + default_offset_day, clamped to month end.
-- Recurring services create tasks every month inside [start_month, end_month]; one-off services
-- create tasks once, in start_month only. Target = client override, else the template target.
create function public.generate_tasks(p_client uuid, p_month date) returns integer
language plpgsql security definer set search_path = public as $$
declare
  m date := date_trunc('month', p_month)::date;
  month_end date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  n integer;
begin
  if not (public.is_admin() or current_setting('role', true) in ('service_role', 'none', 'postgres')) then
    raise exception 'Admin only' using errcode = '42501';
  end if;

  insert into public.tasks (client_id, service_id, template_id, month, title, due_date, target, unit, source)
  select cs.client_id, s.id, t.id, m, t.title,
         least(m + t.default_offset_day, month_end),
         coalesce(o.target, t.monthly_target), t.unit, 'auto'
    from public.client_services cs
    join public.clients c on c.id = cs.client_id and c.active
    join public.services s on s.id = cs.service_id
    join public.task_templates t on t.service_id = s.id
    left join public.client_template_overrides o on o.client_id = cs.client_id and o.template_id = t.id
   where (p_client is null or cs.client_id = p_client)
     and cs.start_month <= m
     and (cs.end_month is null or cs.end_month >= m)
     and (s.recurring or cs.start_month = m)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.generate_tasks(uuid, date) from public, anon;
grant execute on function public.generate_tasks(uuid, date) to authenticated, service_role;

-- Timers (security invoker: RLS on time_entries and tasks applies).
create function public.start_timer(p_task uuid) returns uuid
language plpgsql as $$
declare id uuid;
begin
  insert into public.time_entries (task_id, user_id, date, started_at)
  values (p_task, auth.uid(), (now() at time zone 'Asia/Kolkata')::date, now())
  returning time_entries.id into id;
  return id;
end $$;

-- Stops the caller's running timer and returns the minutes recorded (at least 1).
create function public.stop_timer() returns integer
language plpgsql as $$
declare mins integer;
begin
  update public.time_entries
     set ended_at = now(),
         minutes = least(1440, greatest(1, round(extract(epoch from (now() - started_at)) / 60)::int))
   where user_id = auth.uid() and started_at is not null and ended_at is null
  returning minutes into mins;
  if mins is null then
    raise exception 'No running timer' using errcode = 'P0001';
  end if;
  return mins;
end $$;
revoke all on function public.start_timer(uuid), public.stop_timer() from public, anon;
grant execute on function public.start_timer(uuid), public.stop_timer() to authenticated, service_role;
