-- ============================================================
-- Automation Engine: Additive fields for follow-up scheduling,
-- reply suppression, step tracking, and error detail.
--
-- SAFETY RULES:
--   - NO DROP TABLE
--   - NO ALTER TABLE ... DROP COLUMN
--   - NO RENAME — all changes are additive with IF NOT EXISTS
-- ============================================================

-- ──────────────────────────────────────────
-- 1. leads — automation tracking columns
-- ──────────────────────────────────────────

-- next_scheduled_at: when the next follow-up job fires
alter table public.leads
  add column if not exists next_scheduled_at timestamptz;

-- last_message_at: timestamp of the most recent outbound message
alter table public.leads
  add column if not exists last_message_at timestamptz;

-- completed_at: set when all steps have been sent successfully
alter table public.leads
  add column if not exists completed_at timestamptz;

-- stopped_reason: 'inbound_reply' | 'max_retries' | 'manual_stop' | etc.
alter table public.leads
  add column if not exists stopped_reason text;

-- ──────────────────────────────────────────
-- 2. message_logs — richer audit trail
-- ──────────────────────────────────────────

-- campaign_step_id: which step was sent (NULL for legacy single-step campaigns)
alter table public.message_logs
  add column if not exists campaign_step_id uuid
    references public.campaign_steps(id) on delete set null;

-- evolution_message_id: the remote message ID returned by Evolution API
alter table public.message_logs
  add column if not exists evolution_message_id text;

-- error_message: human-readable failure reason on status='failed' rows
alter table public.message_logs
  add column if not exists error_message text;

-- metadata: arbitrary JSON for extra context (e.g. retry count, raw API response snippet)
alter table public.message_logs
  add column if not exists metadata jsonb;

-- ──────────────────────────────────────────
-- 3. Performance indexes
-- ──────────────────────────────────────────

-- Find leads due for follow-up
create index if not exists idx_leads_next_scheduled
  on public.leads(next_scheduled_at)
  where status = 'queued';

-- Fast look-up by campaign + status (already exists but ensuring step_number too)
create index if not exists idx_leads_campaign_step
  on public.leads(campaign_id, current_step_number)
  where status in ('queued', 'sent', 'failed');

-- Phone number look-up for reply matching (already covered by idx_leads_phone_number)
-- Additional composite for reply matching: phone + campaign status
create index if not exists idx_leads_phone_status
  on public.leads(phone_number, status);

-- message_logs step look-up
create index if not exists idx_message_logs_campaign_step
  on public.message_logs(campaign_step_id)
  where campaign_step_id is not null;

-- message_logs daily limit check: count sent today per campaign
-- (leads join required — covered by existing idx_message_logs_lead_id)

-- ──────────────────────────────────────────
-- 4. Ensure RLS is consistent
-- ──────────────────────────────────────────
-- All new columns are on tables that already have owner-scoped policies.
-- No new policies needed. The existing policies cover SELECT/INSERT/UPDATE/DELETE
-- on all columns of these tables.
