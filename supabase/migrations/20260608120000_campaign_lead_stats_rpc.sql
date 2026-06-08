-- Migration: Add get_campaign_lead_stats RPC function
-- Replaces the JS-side lead aggregation pattern in campaignService.ts
-- Previously: fetched ALL leads then counted in JS memory (O(n) per campaign)
-- Now: single SQL GROUP BY with conditional aggregates (O(1) DB round-trip)

CREATE OR REPLACE FUNCTION get_campaign_lead_stats(p_campaign_ids uuid[])
RETURNS TABLE (
  campaign_id uuid,
  total       bigint,
  pending     bigint,
  queued      bigint,
  sent        bigint,
  failed      bigint,
  replied     bigint
)
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
  SELECT
    l.campaign_id,
    COUNT(*)                                         AS total,
    COUNT(*) FILTER (WHERE l.status = 'pending')     AS pending,
    COUNT(*) FILTER (WHERE l.status = 'queued')      AS queued,
    COUNT(*) FILTER (WHERE l.status = 'sent')        AS sent,
    COUNT(*) FILTER (WHERE l.status = 'failed')      AS failed,
    COUNT(*) FILTER (WHERE l.status = 'replied')     AS replied
  FROM leads l
  WHERE l.campaign_id = ANY(p_campaign_ids)
  GROUP BY l.campaign_id;
$$;

-- Grant execute to authenticated and service_role
GRANT EXECUTE ON FUNCTION get_campaign_lead_stats(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION get_campaign_lead_stats(uuid[]) TO service_role;
