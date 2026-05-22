-- Add owner_id to all remaining tables for Phase B multi-tenancy

alter table public.leads
  add column if not exists owner_id uuid references auth.users(id) on delete set null;

alter table public.campaign_steps
  add column if not exists owner_id uuid references auth.users(id) on delete set null;

alter table public.templates
  add column if not exists owner_id uuid references auth.users(id) on delete set null;

alter table public.message_logs
  add column if not exists owner_id uuid references auth.users(id) on delete set null;

create index if not exists idx_leads_owner_id on public.leads(owner_id);
create index if not exists idx_campaign_steps_owner_id on public.campaign_steps(owner_id);
create index if not exists idx_templates_owner_id on public.templates(owner_id);
create index if not exists idx_message_logs_owner_id on public.message_logs(owner_id);
