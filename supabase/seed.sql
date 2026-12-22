-- Dev-only fictional data. Users are created by inviting emails (see scripts/bootstrap-admin.ts).
insert into public.clients (name, external_ref) values
  ('Demo Bakery Co', 'demo-bakery'),
  ('Sample Interiors', 'sample-interiors')
on conflict do nothing;

insert into public.client_services (client_id, service_id, start_month)
select c.id, s.id, date_trunc('month', now() at time zone 'Asia/Kolkata')::date
from public.clients c join public.services s on s.key in ('seo', 'social')
where c.external_ref = 'demo-bakery'
on conflict do nothing;
