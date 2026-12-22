-- Phase 5: store synced metric values without ever overwriting a value an admin entered by hand.
-- Returns {written: n, kept_manual: [{key, manual, synced}]} so the caller can tell the admin.
create function public.upsert_synced_metrics(p_client uuid, p_month date, p_source public.metric_source, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; m date := date_trunc('month', p_month)::date; existing public.metrics%rowtype;
  written integer := 0; kept jsonb := '[]'::jsonb;
begin
  if current_setting('role', true) not in ('service_role', 'none', 'postgres') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    select * into existing from metrics where client_id = p_client and month = m and source = p_source and key = r ->> 'key' for update;
    if found and existing.origin = 'manual' then
      kept := kept || jsonb_build_object('key', r ->> 'key', 'manual', existing.value, 'synced', (r ->> 'value')::numeric);
    elsif found then
      update metrics set value = (r ->> 'value')::numeric, fetched_at = now() where id = existing.id;
      written := written + 1;
    else
      insert into metrics (client_id, month, source, key, value, origin, fetched_at)
      values (p_client, m, p_source, r ->> 'key', (r ->> 'value')::numeric, 'api', now());
      written := written + 1;
    end if;
  end loop;
  return jsonb_build_object('written', written, 'kept_manual', kept);
end $$;
revoke all on function public.upsert_synced_metrics(uuid, date, public.metric_source, jsonb) from public, anon, authenticated;
grant execute on function public.upsert_synced_metrics(uuid, date, public.metric_source, jsonb) to service_role;
