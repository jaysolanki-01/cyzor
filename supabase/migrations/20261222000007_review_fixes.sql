-- Code review fixes.

-- 1. A template can be deleted while its generated tasks stay. The FK sets template_id to null,
--    which the old check rejected for auto tasks.
alter table public.tasks drop constraint tasks_auto_has_template;

-- 2. One-off services: create their tasks once, the first time generation runs at or after the
--    start month (not only in the exact start month). Recurring services are unchanged.
--    An advisory lock serialises concurrent runs so two months cannot both create a one-off task.
create or replace function public.generate_tasks(p_client uuid, p_month date) returns integer
language plpgsql security definer set search_path = public as $$
declare
  m date := date_trunc('month', p_month)::date;
  month_end date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  n integer;
begin
  if not (public.is_admin() or current_setting('role', true) in ('service_role', 'none', 'postgres')) then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('cyzor.generate_tasks'));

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
     and (s.recurring
          or not exists (select 1 from public.tasks x where x.client_id = cs.client_id and x.template_id = t.id))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- 3. PAPR: a service the client already has is not changed (no rule was agreed for renewals),
--    but a differing start month or an ended link is now reported to the admin as a warning.
--    Also reads the client reference with #>> instead of relying on scalar ->> 0.
create or replace function public.apply_papr_payload(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ref text := p #>> '{client,external_ref}';
  cname text := p #>> '{client,name}';
  cur date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
  cid uuid; was_active boolean; created boolean := false;
  svc jsonb; sid uuid; sm date; n integer; made integer := 0;
  have_start date; have_end date;
  added text[] := '{}'; unknown text[] := '{}'; warnings text[] := '{}';
begin
  if ref is null or length(trim(ref)) = 0 or cname is null or length(trim(cname)) = 0 then
    raise exception 'client.external_ref and client.name are required' using errcode = 'P0001';
  end if;

  select id, active into cid, was_active from clients where external_ref = ref;
  if not found then
    insert into clients (name, external_ref) values (trim(cname), ref) returning id into cid;
    created := true;
  elsif not was_active then
    warnings := warnings || 'Client is inactive, so no tasks were generated';
  end if;

  for svc in select * from jsonb_array_elements(coalesce(p -> 'services', '[]'::jsonb)) loop
    select id into sid from services where key = svc ->> 'key';
    if sid is null then
      unknown := unknown || coalesce(svc ->> 'key', '(missing key)');
      continue;
    end if;
    sm := ((svc ->> 'start_month') || '-01')::date;
    insert into client_services (client_id, service_id, start_month) values (cid, sid, sm) on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      added := added || (svc ->> 'key');
    else
      select start_month, end_month into have_start, have_end from client_services where client_id = cid and service_id = sid;
      if have_start <> sm or have_end is not null then
        warnings := warnings || ('Service ' || (svc ->> 'key') || ' is already attached (from ' || to_char(have_start, 'YYYY-MM')
          || case when have_end is not null then ', ended ' || to_char(have_end, 'YYYY-MM') else '' end
          || '); the proposal start ' || to_char(sm, 'YYYY-MM') || ' was not applied. Review it in Admin > Clients');
      end if;
    end if;
    if svc -> 'targets' is not null and svc -> 'targets' <> '{}'::jsonb and svc -> 'targets' <> 'null'::jsonb then
      warnings := warnings || ('Targets received for ' || (svc ->> 'key') || ' but not applied (format not defined yet)');
    end if;
    if sm <= cur then made := made + generate_tasks(cid, sm); end if;
  end loop;
  made := made + generate_tasks(cid, cur);

  return jsonb_build_object(
    'client_id', cid, 'client_created', created, 'services_added', to_jsonb(added),
    'unknown_services', to_jsonb(unknown), 'warnings', to_jsonb(warnings), 'tasks_created', made);
end $$;
