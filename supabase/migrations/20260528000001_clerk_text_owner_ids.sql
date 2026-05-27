-- ============================================================
-- Migration: Clerk Auth — Change owner_id/user_id to text
--
-- WHY:
--   The app previously used Supabase Auth where user IDs are UUIDs.
--   After migrating to Clerk, user IDs are strings (e.g. "user_xxx").
--   Inserting a Clerk user ID into a UUID column fails with:
--     "invalid input syntax for type uuid"
--
-- ORDER:
--   Must drop ALL policies before altering column types (Postgres
--   prevents altering columns that are referenced in policy definitions).
--   This includes the Clerk policies created at the bottom of THIS migration,
--   so that re-runs after a partial failure are idempotent.
-- ============================================================

-- ── STEP 0: Drop Clerk policies (in case this migration partially ran before) ─
-- These are the policies created at the END of this file. If a prior push
-- failed mid-way, these policies may already exist and will block ALTER COLUMN.

drop policy if exists "clerk: view own campaigns"        on public.campaigns;
drop policy if exists "clerk: insert own campaigns"      on public.campaigns;
drop policy if exists "clerk: update own campaigns"      on public.campaigns;
drop policy if exists "clerk: delete own campaigns"      on public.campaigns;

drop policy if exists "clerk: view own templates"        on public.templates;
drop policy if exists "clerk: insert own templates"      on public.templates;
drop policy if exists "clerk: update own templates"      on public.templates;
drop policy if exists "clerk: delete own templates"      on public.templates;

drop policy if exists "clerk: view own campaign_steps"   on public.campaign_steps;
drop policy if exists "clerk: insert own campaign_steps" on public.campaign_steps;
drop policy if exists "clerk: update own campaign_steps" on public.campaign_steps;
drop policy if exists "clerk: delete own campaign_steps" on public.campaign_steps;

drop policy if exists "clerk: view own leads"            on public.leads;
drop policy if exists "clerk: insert own leads"          on public.leads;
drop policy if exists "clerk: update own leads"          on public.leads;
drop policy if exists "clerk: delete own leads"          on public.leads;

drop policy if exists "clerk: view own message logs"     on public.message_logs;
drop policy if exists "clerk: insert own message logs"   on public.message_logs;
drop policy if exists "clerk: update own message logs"   on public.message_logs;
drop policy if exists "clerk: delete own message logs"   on public.message_logs;

drop policy if exists "clerk: view own instances"        on public.whatsapp_instances;
drop policy if exists "clerk: insert own instances"      on public.whatsapp_instances;
drop policy if exists "clerk: update own instances"      on public.whatsapp_instances;
drop policy if exists "clerk: delete own instances"      on public.whatsapp_instances;


-- ── STEP 1: Drop all auth.uid()-based RLS policies ───────────────────────────

-- Campaigns
drop policy if exists "Users can view own campaigns" on public.campaigns;
drop policy if exists "Users can insert own campaigns" on public.campaigns;
drop policy if exists "Users can update own campaigns" on public.campaigns;
drop policy if exists "Users can delete own campaigns" on public.campaigns;

-- Templates
drop policy if exists "Users can view own templates" on public.templates;
drop policy if exists "Users can insert own templates" on public.templates;
drop policy if exists "Users can update own templates" on public.templates;
drop policy if exists "Users can delete own templates" on public.templates;

-- Campaign Steps
drop policy if exists "Users can view own campaign_steps" on public.campaign_steps;
drop policy if exists "Users can insert own campaign_steps" on public.campaign_steps;
drop policy if exists "Users can update own campaign_steps" on public.campaign_steps;
drop policy if exists "Users can delete own campaign_steps" on public.campaign_steps;

-- Leads
drop policy if exists "Users can view own leads" on public.leads;
drop policy if exists "Users can insert own leads" on public.leads;
drop policy if exists "Users can update own leads" on public.leads;
drop policy if exists "Users can delete own leads" on public.leads;

-- Message Logs
drop policy if exists "Users can view own message logs" on public.message_logs;
drop policy if exists "Users can insert own message logs" on public.message_logs;
drop policy if exists "Users can update own message logs" on public.message_logs;
drop policy if exists "Users can delete own message logs" on public.message_logs;

-- WhatsApp Instances (use exact names from pg_policies)
drop policy if exists "Users can view their own instances" on public.whatsapp_instances;
drop policy if exists "Users can insert their own instances" on public.whatsapp_instances;
drop policy if exists "Users can update their own instances" on public.whatsapp_instances;
drop policy if exists "Users can delete their own instances" on public.whatsapp_instances;
-- Also drop any alternate names just in case
drop policy if exists "Users can view own instances" on public.whatsapp_instances;
drop policy if exists "Users can insert own instances" on public.whatsapp_instances;
drop policy if exists "Users can update own instances" on public.whatsapp_instances;
drop policy if exists "Users can delete own instances" on public.whatsapp_instances;

-- ── STEP 2: Drop FK constraints referencing auth.users ───────────────────────

alter table public.campaigns
  drop constraint if exists campaigns_owner_id_fkey;

alter table public.templates
  drop constraint if exists templates_owner_id_fkey;

alter table public.leads
  drop constraint if exists leads_owner_id_fkey;

alter table public.campaign_steps
  drop constraint if exists campaign_steps_owner_id_fkey;

alter table public.message_logs
  drop constraint if exists message_logs_owner_id_fkey;

alter table public.whatsapp_instances
  drop constraint if exists whatsapp_instances_user_id_fkey;

-- ── STEP 3: Change column types from uuid → text ─────────────────────────────

alter table public.campaigns
  alter column owner_id type text using owner_id::text;

alter table public.templates
  alter column owner_id type text using owner_id::text;

alter table public.leads
  alter column owner_id type text using owner_id::text;

alter table public.campaign_steps
  alter column owner_id type text using owner_id::text;

alter table public.message_logs
  alter column owner_id type text using owner_id::text;

alter table public.whatsapp_instances
  alter column user_id type text using user_id::text;

-- ── STEP 4: Re-create RLS policies using Clerk JWT sub claim ─────────────────
-- auth.jwt() ->> 'sub' returns the Clerk user ID string (e.g. "user_xxx")
-- Supabase verifies the JWT signature via the Clerk JWKS endpoint before
-- exposing any claims, so this is safe for authorization decisions.

-- Campaigns
create policy "clerk: view own campaigns" on public.campaigns
  for select to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: insert own campaigns" on public.campaigns
  for insert to authenticated
  with check ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: update own campaigns" on public.campaigns
  for update to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id)
  with check ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: delete own campaigns" on public.campaigns
  for delete to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id);

-- Templates
create policy "clerk: view own templates" on public.templates
  for select to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: insert own templates" on public.templates
  for insert to authenticated
  with check ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: update own templates" on public.templates
  for update to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id)
  with check ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: delete own templates" on public.templates
  for delete to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id);

-- Campaign Steps
create policy "clerk: view own campaign_steps" on public.campaign_steps
  for select to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: insert own campaign_steps" on public.campaign_steps
  for insert to authenticated
  with check ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: update own campaign_steps" on public.campaign_steps
  for update to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id)
  with check ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: delete own campaign_steps" on public.campaign_steps
  for delete to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id);

-- Leads
create policy "clerk: view own leads" on public.leads
  for select to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: insert own leads" on public.leads
  for insert to authenticated
  with check ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: update own leads" on public.leads
  for update to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id)
  with check ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: delete own leads" on public.leads
  for delete to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id);

-- Message Logs
create policy "clerk: view own message logs" on public.message_logs
  for select to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: insert own message logs" on public.message_logs
  for insert to authenticated
  with check ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: update own message logs" on public.message_logs
  for update to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id)
  with check ((auth.jwt() ->> 'sub') = owner_id);

create policy "clerk: delete own message logs" on public.message_logs
  for delete to authenticated
  using ((auth.jwt() ->> 'sub') = owner_id);

-- WhatsApp Instances
create policy "clerk: view own instances" on public.whatsapp_instances
  for select to authenticated
  using ((auth.jwt() ->> 'sub') = user_id);

create policy "clerk: insert own instances" on public.whatsapp_instances
  for insert to authenticated
  with check ((auth.jwt() ->> 'sub') = user_id);

create policy "clerk: update own instances" on public.whatsapp_instances
  for update to authenticated
  using ((auth.jwt() ->> 'sub') = user_id)
  with check ((auth.jwt() ->> 'sub') = user_id);

create policy "clerk: delete own instances" on public.whatsapp_instances
  for delete to authenticated
  using ((auth.jwt() ->> 'sub') = user_id);
