-- ============================================================
-- Migration: SaaS Hardening & Database-level Idempotency
--
-- RESPONSIBILITIES:
--   1. Secure webhook_events RLS by checking lead ownership.
--   2. Add JSONB variables column to leads for custom personalisations.
--   3. Create missing performance index on whatsapp_instances(user_id).
--   4. Optimize reply webhook checks via index on leads(phone_number, status).
--   5. Enforce strict database unique constraint on message_logs(lead_id, campaign_step_id)
--      to guarantee absolute zero duplicate sent logs.
-- ============================================================

-- ── 1. Secure webhook_events RLS ─────────────────────────────────────────────
DROP POLICY IF EXISTS "allow_authenticated_read_webhook_events" ON public.webhook_events;

CREATE POLICY "clerk: view own webhook events" ON public.webhook_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = webhook_events.lead_id AND l.owner_id = (auth.jwt() ->> 'sub')
    )
  );

-- ── 2. Custom Lead Variables ────────────────────────────────────────────────
ALTER TABLE public.leads 
  ADD COLUMN IF NOT EXISTS variables jsonb DEFAULT '{}'::jsonb NOT NULL;

-- ── 3. Index whatsapp_instances user_id ──────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_whatsapp_instances_user_id 
  ON public.whatsapp_instances(user_id);

-- ── 4. Optimize Reply Matching ───────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_leads_active_phone
  ON public.leads(phone_number, status)
  WHERE status IN ('queued', 'sent', 'pending');

-- ── 5. Message Idempotency Database Constraint ───────────────────────────────
-- Clean up any duplicates in local database before applying unique constraint
DELETE FROM public.message_logs a USING public.message_logs b
WHERE a.id < b.id 
  AND a.lead_id = b.lead_id 
  AND a.campaign_step_id = b.campaign_step_id 
  AND a.campaign_step_id IS NOT NULL;

-- Add unique constraint
ALTER TABLE public.message_logs
  DROP CONSTRAINT IF EXISTS unique_lead_campaign_step;

ALTER TABLE public.message_logs
  ADD CONSTRAINT unique_lead_campaign_step UNIQUE (lead_id, campaign_step_id);
