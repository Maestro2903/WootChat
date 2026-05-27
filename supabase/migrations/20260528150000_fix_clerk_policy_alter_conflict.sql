-- ============================================================
-- Migration: Fix stuck clerk_text_owner_ids migration
--
-- PROBLEM:
--   Migration 20260528000001_clerk_text_owner_ids was partially applied
--   on the remote database. The Clerk RLS policies (clerk: view own campaigns,
--   etc.) were already created on a prior run. When the migration tried to
--   ALTER COLUMN TYPE owner_id uuid → text, Postgres blocked it with:
--     "cannot alter type of a column used in a policy definition"
--   because the existing Clerk policies reference owner_id.
--
-- FIX:
--   1. Drop ALL Clerk RLS policies first (IF EXISTS — idempotent)
--   2. ALTER COLUMN TYPE uuid → text (no-op if already text — safe)
--   3. Re-create Clerk RLS policies against the text column
--
-- SAFETY:
--   All drops use IF EXISTS. All ALTER COLUMNs are idempotent
--   (uuid::text is a no-op if already text). Safe to re-run.
-- ============================================================

-- ── STEP 1: Drop ALL Clerk policies (handles both partial states) ─────────────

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

-- Also drop any RLS policies from the rls_policies migration that may still exist
drop policy if exists "allow_all_message_logs"           on public.message_logs;

-- ── STEP 2: Ensure owner_id/user_id are text (idempotent using DO block) ──────

DO $$
BEGIN
  -- campaigns.owner_id
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'campaigns' AND column_name = 'owner_id') = 'uuid' THEN
    ALTER TABLE public.campaigns ALTER COLUMN owner_id TYPE text USING owner_id::text;
  END IF;

  -- templates.owner_id
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'templates' AND column_name = 'owner_id') = 'uuid' THEN
    ALTER TABLE public.templates ALTER COLUMN owner_id TYPE text USING owner_id::text;
  END IF;

  -- leads.owner_id
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'owner_id') = 'uuid' THEN
    ALTER TABLE public.leads ALTER COLUMN owner_id TYPE text USING owner_id::text;
  END IF;

  -- campaign_steps.owner_id
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'campaign_steps' AND column_name = 'owner_id') = 'uuid' THEN
    ALTER TABLE public.campaign_steps ALTER COLUMN owner_id TYPE text USING owner_id::text;
  END IF;

  -- message_logs.owner_id
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'message_logs' AND column_name = 'owner_id') = 'uuid' THEN
    ALTER TABLE public.message_logs ALTER COLUMN owner_id TYPE text USING owner_id::text;
  END IF;

  -- whatsapp_instances.user_id
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'whatsapp_instances' AND column_name = 'user_id') = 'uuid' THEN
    ALTER TABLE public.whatsapp_instances ALTER COLUMN user_id TYPE text USING user_id::text;
  END IF;
END $$;

-- ── STEP 3: Re-create Clerk RLS policies ─────────────────────────────────────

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
