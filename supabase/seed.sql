-- ============================================================
-- Seed Data for Local Development
-- Safe to run repeatedly (uses ON CONFLICT DO NOTHING)
-- ============================================================

-- Sample template for testing
insert into public.templates (id, name, content)
values (
  gen_random_uuid(),
  'Welcome Message',
  'Hi {{business_name}}, we noticed your business and wanted to reach out...'
)
on conflict do nothing;
