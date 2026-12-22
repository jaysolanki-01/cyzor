-- Phase 4: PAPR handoff. Processing is one transaction, so a failure leaves nothing behind
-- and PAPR can safely retry.

-- Core, idempotent: find or create the client by external_ref, attach known services,
-- generate tasks, and report anything that needs an admin's attention.
create function public.apply_papr_payload(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ref text := p #> '{client,external_ref}' ->> 0;
  cname text := p #>> '{client,name}';
  cur date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
  cid uuid; was_active boolean; created boolean := false;
  svc jsonb; sid uuid; sm date; n integer; made integer := 0;
  added text[] := '{}'; unknown text[] := '{}'; warnings text[] := '{}';
begin
  if ref is null or length(trim(ref)) = 0 or cname is null or length(trim(cname)) = 0 then
    raise exception 'client.external_ref and client.name are required' using errcode = 'P0001';
  end if;

  -- Match by external_ref only. Names are never used to match.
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
    if n > 0 then added := added || (svc ->> 'key'); end if;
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

create function public.papr_attention(r jsonb) returns text
language sql immutable as $$
  select nullif(concat_ws('; ',
    case when jsonb_array_length(r -> 'unknown_services') > 0
      then 'Unknown service keys: ' || (select string_agg(v, ', ') from jsonb_array_elements_text(r -> 'unknown_services') v) end,
    (select string_agg(v, '; ') from jsonb_array_elements_text(r -> 'warnings') v)), '')
$$;

-- Webhook entry point (service role only). Idempotent on the PAPR proposal id.
create function public.process_papr_event(p_external_id text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eid uuid; result jsonb;
begin
  if current_setting('role', true) not in ('service_role', 'none', 'postgres') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into inbound_events (source, external_id, payload) values ('papr', p_external_id, p_payload)
  on conflict (source, external_id) do nothing returning id into eid;
  if eid is null then
    return jsonb_build_object('status', 'duplicate');
  end if;
  result := apply_papr_payload(p_payload);
  update inbound_events set processed_at = now(), error = papr_attention(result) where id = eid;
  return result || jsonb_build_object('status', 'processed');
end $$;

-- Admin re-run of a stored event, for example after adding a service that was unknown.
create function public.reprocess_papr_event(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare payload jsonb; result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  select e.payload into payload from inbound_events e where e.id = p_id and e.source = 'papr';
  if payload is null then
    raise exception 'Event not found' using errcode = 'P0001';
  end if;
  result := apply_papr_payload(payload);
  update inbound_events set processed_at = now(), error = papr_attention(result) where id = p_id;
  return result;
end $$;

revoke all on function public.apply_papr_payload(jsonb), public.papr_attention(jsonb),
  public.process_papr_event(text, jsonb), public.reprocess_papr_event(uuid) from public, anon, authenticated;
grant execute on function public.process_papr_event(text, jsonb) to service_role;
grant execute on function public.reprocess_papr_event(uuid) to authenticated, service_role;
