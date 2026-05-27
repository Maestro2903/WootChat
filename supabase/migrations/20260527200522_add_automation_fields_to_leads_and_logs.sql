-- ============================================================
-- Fix: Add automation tracking columns that were missing from
-- the live database schema cache.
--
-- These columns were defined in 20260525000001_automation_fields.sql
-- but were never applied to the live Supabase project.
--
-- SAFETY: All statements use IF NOT EXISTS — fully idempotent.
-- ============================================================

-- ── leads: automation tracking fields ────────────────────────────────────────

-- next_scheduled_at: when the next follow-up job should fire
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS next_scheduled_at timestamptz;

-- last_message_at: timestamp of the most recent outbound message
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS last_message_at timestamptz;

-- completed_at: set when all steps have been sent successfully
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

-- stopped_reason: why outreach was halted ('inbound_reply' | 'max_retries' | etc.)
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS stopped_reason text;

-- ── message_logs: richer audit trail ─────────────────────────────────────────

-- campaign_step_id: which step was sent (NULL for legacy single-step campaigns)
ALTER TABLE public.message_logs
  ADD COLUMN IF NOT EXISTS campaign_step_id uuid
    REFERENCES public.campaign_steps(id) ON DELETE SET NULL;

-- evolution_message_id: the remote message ID returned by Evolution API
ALTER TABLE public.message_logs
  ADD COLUMN IF NOT EXISTS evolution_message_id text;

-- error_message: human-readable failure reason on status='failed' rows
ALTER TABLE public.message_logs
  ADD COLUMN IF NOT EXISTS error_message text;

-- metadata: arbitrary JSON for extra context (retry count, raw API response, etc.)
ALTER TABLE public.message_logs
  ADD COLUMN IF NOT EXISTS metadata jsonb;

-- ── Performance indexes ───────────────────────────────────────────────────────

-- Find leads due for follow-up
CREATE INDEX IF NOT EXISTS idx_leads_next_scheduled
  ON public.leads(next_scheduled_at)
  WHERE status = 'queued';

-- Fast look-up by campaign + step_number for active/queued leads
CREATE INDEX IF NOT EXISTS idx_leads_campaign_step
  ON public.leads(campaign_id, current_step_number)
  WHERE status IN ('queued', 'sent', 'failed');

-- Phone number + status composite for reply matching
CREATE INDEX IF NOT EXISTS idx_leads_phone_status
  ON public.leads(phone_number, status);

-- message_logs step look-up
CREATE INDEX IF NOT EXISTS idx_message_logs_campaign_step
  ON public.message_logs(campaign_step_id)
  WHERE campaign_step_id IS NOT NULL;
