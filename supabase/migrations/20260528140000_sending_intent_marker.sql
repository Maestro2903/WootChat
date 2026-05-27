-- ============================================================
-- Migration: Pre-send intent marker support (Phase 4 hardening)
--
-- CONTEXT:
--   The message processor now inserts a 'sending' intent marker
--   BEFORE calling the Evolution API. This shrinks the duplicate-send
--   window from "any crash after send" to "crash in the milliseconds
--   between Evolution response and the DB UPDATE".
--
-- CHANGES:
--   1. Partial unique index on (lead_id, campaign_step_id) WHERE status = 'sending'
--      Prevents two concurrent retry attempts from both inserting 'sending'
--      rows. The second concurrent INSERT will fail with a unique-violation,
--      which the processor treats as an idempotency block (skip, don't retry).
--
--   2. Index on message_logs(status) for faster idempotency lookups.
--      The processor queries WHERE status IN ('sent', 'sending') — without
--      this index Postgres falls back to a sequential scan on large tables.
--
--   3. Partial index on (lead_id, campaign_step_id) for the combined lookup
--      used by the idempotency check in the processor.
--
-- NOTE:
--   The existing 'sent' partial unique index (unique_sent_message_per_step)
--   from the previous migration is unchanged. This migration adds a
--   SEPARATE partial index for 'sending' rows.
-- ============================================================

-- 1. Prevent concurrent 'sending' marker races on the same (lead, step)
--    Only one in-flight attempt may hold the 'sending' slot at a time.
CREATE UNIQUE INDEX IF NOT EXISTS unique_sending_marker_per_step
  ON public.message_logs (lead_id, campaign_step_id)
  WHERE (status = 'sending' AND campaign_step_id IS NOT NULL);

-- 2. General status lookup index (idempotency filter in processor)
CREATE INDEX IF NOT EXISTS idx_message_logs_status
  ON public.message_logs (status);

-- 3. Composite index for idempotency query: (lead_id, campaign_step_id, status)
--    Covers: WHERE lead_id = ? AND campaign_step_id = ? AND status IN ('sent','sending')
CREATE INDEX IF NOT EXISTS idx_message_logs_lead_step_status
  ON public.message_logs (lead_id, campaign_step_id, status)
  WHERE campaign_step_id IS NOT NULL;
