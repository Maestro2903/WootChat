-- ============================================================
-- Supabase Initial Migration
-- Generated from existing Prisma schema (additive only)
-- Preserves full Prisma ORM compatibility
--
-- SAFETY RULES:
--   - NO DROP TABLE
--   - NO ALTER TABLE ... DROP COLUMN
--   - NO RENAME TABLE/COLUMN (breaks Prisma)
--   - All changes are additive
-- ============================================================

-- ──────────────────────────────────────────
-- 1. Enable extensions
-- ──────────────────────────────────────────
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists "pg_trgm" with schema extensions;      -- for ILIKE search optimisation

-- ──────────────────────────────────────────
-- 2. Core domain tables (mirrors Prisma schema)
-- ──────────────────────────────────────────

create table if not exists public.campaigns (
  id              uuid        primary key default gen_random_uuid(),
  name            text        not null,
  status          text        not null default 'draft',
  message_template text       not null,
  media_url       text,
  media_type      text,
  daily_limit     integer     not null default 30,
  min_delay       integer     not null default 45,
  max_delay       integer     not null default 180,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.campaign_steps (
  id               uuid        primary key default gen_random_uuid(),
  campaign_id      uuid        not null references public.campaigns(id) on delete cascade,
  step_number      integer     not null,
  message_template text        not null,
  media_url        text,
  media_type       text,
  delay_hours      float       not null default 24,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  unique (campaign_id, step_number)
);

create table if not exists public.leads (
  id                  uuid        primary key default gen_random_uuid(),
  campaign_id         uuid        not null references public.campaigns(id) on delete cascade,
  business_name       text        not null,
  phone_number        text        not null,
  status              text        not null default 'pending',
  last_sent_at        timestamptz,
  error_message       text,
  current_step_number integer     not null default 0,
  replied_at          timestamptz,
  created_at          timestamptz not null default now(),

  unique (campaign_id, phone_number)
);

create table if not exists public.message_logs (
  id         uuid        primary key default gen_random_uuid(),
  lead_id    uuid        not null references public.leads(id) on delete cascade,
  message    text        not null,
  status     text        not null,
  sent_at    timestamptz not null default now(),
  response   text
);

create table if not exists public.templates (
  id         uuid        primary key default gen_random_uuid(),
  name       text        not null,
  content    text        not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ──────────────────────────────────────────
-- 3. Indexes (same as Prisma schema + extras for performance)
-- ──────────────────────────────────────────

create index if not exists idx_campaign_steps_campaign_id on public.campaign_steps(campaign_id);
create index if not exists idx_leads_campaign_id_status   on public.leads(campaign_id, status);
create index if not exists idx_leads_phone_number         on public.leads(phone_number);
create index if not exists idx_message_logs_lead_id       on public.message_logs(lead_id);
create index if not exists idx_message_logs_sent_at       on public.message_logs(sent_at desc);
create index if not exists idx_campaigns_status           on public.campaigns(status);

-- Trigram indexes for fast ILIKE search on leads
create index if not exists idx_leads_business_name_trgm   on public.leads using gin (business_name gin_trgm_ops);
create index if not exists idx_leads_phone_number_trgm    on public.leads using gin (phone_number gin_trgm_ops);

-- ──────────────────────────────────────────
-- 4. updated_at auto-update triggers
-- ──────────────────────────────────────────

create or replace function public.handle_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace trigger campaigns_updated_at
  before update on public.campaigns
  for each row execute procedure public.handle_updated_at();

create or replace trigger campaign_steps_updated_at
  before update on public.campaign_steps
  for each row execute procedure public.handle_updated_at();

create or replace trigger templates_updated_at
  before update on public.templates
  for each row execute procedure public.handle_updated_at();

-- ──────────────────────────────────────────
-- 5. PHASE B PREP: Tenant/Profile foundation
--    Added as NULL-able columns first — no existing data broken
--    Prisma queries continue working unchanged since they don't reference these yet
-- ──────────────────────────────────────────

-- Profiles table linked to Supabase Auth users
-- Only created when auth.users exists (Supabase managed schema)
create table if not exists public.profiles (
  id         uuid        primary key references auth.users(id) on delete cascade,
  email      text,
  full_name  text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace trigger profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.handle_updated_at();

-- owner_id on campaigns (nullable for now — no RLS enforcement yet)
-- This allows us to begin recording ownership without blocking production
alter table public.campaigns
  add column if not exists owner_id uuid references auth.users(id) on delete set null;

create index if not exists idx_campaigns_owner_id on public.campaigns(owner_id);

-- ──────────────────────────────────────────
-- 6. Auto-create profile on new auth signup
-- ──────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data ->> 'full_name'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Revoke execute on handle_new_user from public/anon/authenticated roles
revoke execute on function public.handle_new_user() from public;
revoke execute on function public.handle_new_user() from anon;
revoke execute on function public.handle_new_user() from authenticated;

-- Drop and recreate so it's idempotent
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ──────────────────────────────────────────
-- 7. Supabase Storage buckets (executed via SQL migration)
-- ──────────────────────────────────────────

-- media bucket: stores campaign images/documents
insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;

-- ──────────────────────────────────────────
-- 8. RLS: Enable but allow all for now (Phase C will add real policies)
--    This puts the safety net in place without breaking anything
-- ──────────────────────────────────────────

alter table public.campaigns     enable row level security;
alter table public.campaign_steps enable row level security;
alter table public.leads          enable row level security;
alter table public.message_logs   enable row level security;
alter table public.templates      enable row level security;
alter table public.profiles       enable row level security;

-- TEMPORARY: Allow all authenticated AND anon access so existing system keeps working
-- These will be replaced with restrictive policies in Phase B/C

create policy "allow_all_campaigns" on public.campaigns
  for all using (true) with check (true);

create policy "allow_all_campaign_steps" on public.campaign_steps
  for all using (true) with check (true);

create policy "allow_all_leads" on public.leads
  for all using (true) with check (true);

create policy "allow_all_message_logs" on public.message_logs
  for all using (true) with check (true);

create policy "allow_all_templates" on public.templates
  for all using (true) with check (true);

create policy "allow_own_profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

-- Storage policies (open for now, will tighten in Phase C)
create policy "allow_all_media_storage" on storage.objects
  for all using (bucket_id = 'media') with check (bucket_id = 'media');
