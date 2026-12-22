-- Reference data: services and draft task templates (targets editable in Admin).
-- default_offset_day is a draft: days after the 1st of the month. Planning tasks
-- (target 1) default to day 7, volume work to day 27. Due-date rule is pending owner confirmation.
with s(key, name, recurring, metric_source, ord) as (values
  ('seo', 'SEO + AEO + GEO', true, 'search_console', 1),
  ('social', 'Social media marketing', true, 'instagram', 2),
  ('meta_ads', 'Meta Ads management', true, 'meta_ads', 3),
  ('google_ads', 'Google Ads management', true, 'google_ads', 4),
  ('d2c', 'D2C marketing', true, 'none', 5),
  ('website', 'Business website development', false, 'none', 6),
  ('ecommerce', 'E-commerce store', false, 'none', 7),
  ('landing', 'Landing pages and funnels', false, 'none', 8),
  ('cro', 'Conversion rate optimisation', false, 'none', 9),
  ('whatsapp', 'WhatsApp automation', false, 'none', 10),
  ('crm', 'CRM and lead management', false, 'none', 11),
  ('automation', 'Workflow and AI automation', false, 'none', 12),
  ('branding', 'Branding and design', false, 'none', 13),
  ('consulting', 'Growth consulting', false, 'none', 14)
)
insert into public.services (key, name, recurring, metric_source)
select key, name, recurring, metric_source::public.metric_source from s;

with t(skey, title, target, unit, ord) as (values
  ('seo', 'Keyword and AI-answer research', 1, 'report', 1),
  ('seo', 'Blog articles', 4, 'article', 2),
  ('seo', 'On-page optimisation', 10, 'page', 3),
  ('seo', 'Backlinks and listings', 8, 'link', 4),
  ('seo', 'Technical SEO fixes', 5, 'fix', 5),
  ('social', 'Content calendar', 1, 'calendar', 1),
  ('social', 'Static posts', 12, 'post', 2),
  ('social', 'Reels', 4, 'reel', 3),
  ('social', 'Stories', 8, 'story', 4),
  ('social', 'Monthly insight review', 1, 'review', 5),
  ('meta_ads', 'Campaign plan', 1, 'plan', 1),
  ('meta_ads', 'Ad creatives', 6, 'creative', 2),
  ('meta_ads', 'Campaigns optimised', 4, 'campaign', 3),
  ('google_ads', 'Keyword and ad copy refresh', 1, 'refresh', 1),
  ('google_ads', 'Campaigns optimised', 4, 'campaign', 2),
  ('google_ads', 'Conversion tracking check', 1, 'check', 3),
  ('d2c', 'Offer and funnel plan', 1, 'plan', 1),
  ('d2c', 'Campaign creatives', 8, 'creative', 2),
  ('d2c', 'Retention messages', 4, 'message', 3),
  ('website', 'Sitemap and content', 1, 'item', 1),
  ('website', 'Page designs', 5, 'page', 2),
  ('website', 'Development', 5, 'page', 3),
  ('website', 'Testing and launch', 1, 'item', 4),
  ('ecommerce', 'Store design', 1, 'item', 1),
  ('ecommerce', 'Product listings', 50, 'listing', 2),
  ('ecommerce', 'Payments and orders setup', 1, 'item', 3),
  ('ecommerce', 'Testing and launch', 1, 'item', 4),
  ('landing', 'Copy and design', 1, 'page', 1),
  ('landing', 'Build and tracking', 1, 'page', 2),
  ('cro', 'CRO audit', 1, 'audit', 1),
  ('cro', 'Fixes implemented', 5, 'fix', 2),
  ('whatsapp', 'Message flows', 3, 'flow', 1),
  ('whatsapp', 'Testing and handover', 1, 'item', 2),
  ('crm', 'Pipeline setup', 1, 'item', 1),
  ('crm', 'Team training', 1, 'session', 2),
  ('automation', 'Automations built', 3, 'automation', 1),
  ('automation', 'Testing and handover', 1, 'item', 2),
  ('branding', 'Design concepts', 3, 'concept', 1),
  ('branding', 'Final files delivered', 1, 'set', 2),
  ('consulting', 'Digital audit', 1, 'audit', 1),
  ('consulting', 'Growth strategy', 1, 'plan', 2)
)
insert into public.task_templates (service_id, title, monthly_target, unit, sort_order, default_offset_day)
select s.id, t.title, t.target, t.unit, t.ord, case when t.target = 1 then 7 else 27 end
from t join public.services s on s.key = t.skey;
