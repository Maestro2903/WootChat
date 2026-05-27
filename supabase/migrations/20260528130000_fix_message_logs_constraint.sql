-- ============================================================
-- Migration: Fix message_logs unique constraint to allow retries
--
-- PROBLEM:
--   The previous migration added:
--     UNIQUE (lead_id, campaign_step_id)
--   This unconditional constraint blocks BullMQ retry attempts.
--   When a send fails, a 'failed' log is inserted. On the retry,
--   the transmission succeeds but the 'sent' insert crashes with
--   unique_violation because the failed row already occupies the
--   (lead_id, campaign_step_id) slot.
--
-- FIX:
--   Replace the unconditional UNIQUE constraint with a partial
--   unique index scoped to WHERE status = 'sent'. This allows
--   unlimited failure log rows per (lead, step) but still
--   guarantees exactly one successful delivery is recorded.
-- ============================================================

-- Drop the unconditional unique constraint that blocks retries
ALTER TABLE public.message_logs
  DROP CONSTRAINT IF EXISTS unique_lead_campaign_step;

-- Create a partial unique index that only enforces uniqueness
-- among successfully sent messages — failure rows are unconstrained.
CREATE UNIQUE INDEX IF NOT EXISTS unique_sent_message_per_step
  ON public.message_logs (lead_id, campaign_step_id)
  WHERE (status = 'sent' AND campaign_step_id IS NOT NULL);
