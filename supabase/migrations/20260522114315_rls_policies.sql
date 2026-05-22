-- ============================================================
-- Phase 8: Auth, Tenant Isolation & Webhook Hardening
-- ============================================================

-- 1. Add owner_id to all tables
alter table public.templates
  add column if not exists owner_id uuid references auth.users(id) on delete cascade;

alter table public.leads
  add column if not exists owner_id uuid references auth.users(id) on delete cascade;

alter table public.campaign_steps
  add column if not exists owner_id uuid references auth.users(id) on delete cascade;

alter table public.message_logs
  add column if not exists owner_id uuid references auth.users(id) on delete cascade;

create index if not exists idx_templates_owner_id on public.templates(owner_id);
create index if not exists idx_leads_owner_id on public.leads(owner_id);
create index if not exists idx_campaign_steps_owner_id on public.campaign_steps(owner_id);
create index if not exists idx_message_logs_owner_id on public.message_logs(owner_id);

-- 2. Drop the open policies
drop policy if exists "allow_all_campaigns" on public.campaigns;
drop policy if exists "allow_all_campaign_steps" on public.campaign_steps;
drop policy if exists "allow_all_leads" on public.leads;
drop policy if exists "allow_all_message_logs" on public.message_logs;
drop policy if exists "allow_all_templates" on public.templates;

-- 3. Restrictive Row Level Security Policies
-- Users can only see and modify their own data

-- Campaigns
create policy "Users can view own campaigns" on public.campaigns
  for select using (auth.uid() = owner_id);

create policy "Users can insert own campaigns" on public.campaigns
  for insert with check (auth.uid() = owner_id);

create policy "Users can update own campaigns" on public.campaigns
  for update using (auth.uid() = owner_id);

create policy "Users can delete own campaigns" on public.campaigns
  for delete using (auth.uid() = owner_id);

-- Templates
create policy "Users can view own templates" on public.templates
  for select using (auth.uid() = owner_id);

create policy "Users can insert own templates" on public.templates
  for insert with check (auth.uid() = owner_id);

create policy "Users can update own templates" on public.templates
  for update using (auth.uid() = owner_id);

create policy "Users can delete own templates" on public.templates
  for delete using (auth.uid() = owner_id);

-- Campaign Steps
create policy "Users can view own campaign_steps" on public.campaign_steps
  for select using (auth.uid() = owner_id);

create policy "Users can insert own campaign_steps" on public.campaign_steps
  for insert with check (auth.uid() = owner_id);

create policy "Users can update own campaign_steps" on public.campaign_steps
  for update using (auth.uid() = owner_id);

create policy "Users can delete own campaign_steps" on public.campaign_steps
  for delete using (auth.uid() = owner_id);

-- Leads
create policy "Users can view own leads" on public.leads
  for select using (auth.uid() = owner_id);

create policy "Users can insert own leads" on public.leads
  for insert with check (auth.uid() = owner_id);

create policy "Users can update own leads" on public.leads
  for update using (auth.uid() = owner_id);

create policy "Users can delete own leads" on public.leads
  for delete using (auth.uid() = owner_id);

-- Message Logs
create policy "Users can view own message logs" on public.message_logs
  for select using (auth.uid() = owner_id);

create policy "Users can insert own message logs" on public.message_logs
  for insert with check (auth.uid() = owner_id);

create policy "Users can update own message logs" on public.message_logs
  for update using (auth.uid() = owner_id);

create policy "Users can delete own message logs" on public.message_logs
  for delete using (auth.uid() = owner_id);

-- Webhook insertions via Service Role key bypass RLS automatically.

-- 4. Tighten Storage Policy
drop policy if exists "allow_all_media_storage" on storage.objects;

create policy "Users can view media" on storage.objects
  for select using (bucket_id = 'media');

create policy "Users can upload media" on storage.objects
  for insert with check (bucket_id = 'media' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "Users can update media" on storage.objects
  for update using (bucket_id = 'media' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "Users can delete media" on storage.objects
  for delete using (bucket_id = 'media' and auth.uid()::text = (storage.foldername(name))[1]);

