-- Migration: User Settings for Outreach Engine Control Center

CREATE TABLE IF NOT EXISTS public.user_settings (
  owner_id text PRIMARY KEY,
  
  -- Delivery Settings
  max_daily_sends int NOT NULL DEFAULT 500,
  max_hourly_sends int NOT NULL DEFAULT 50,
  queue_speed int NOT NULL DEFAULT 1, -- max concurrent sends per tenant

  -- Delay Controls
  min_send_delay int NOT NULL DEFAULT 30, -- seconds
  max_send_delay int NOT NULL DEFAULT 60, -- seconds
  macro_cooldown_enabled boolean NOT NULL DEFAULT true,
  macro_cooldown_messages int NOT NULL DEFAULT 20,
  macro_cooldown_delay_min int NOT NULL DEFAULT 10, -- minutes

  -- Working Hours
  working_hours_enabled boolean NOT NULL DEFAULT false,
  working_hours_start text NOT NULL DEFAULT '09:00',
  working_hours_end text NOT NULL DEFAULT '17:00',
  working_days jsonb NOT NULL DEFAULT '["1", "2", "3", "4", "5"]'::jsonb, -- Mon-Fri
  timezone text NOT NULL DEFAULT 'UTC',

  -- Retries & Safety
  retry_count int NOT NULL DEFAULT 3,
  retry_delay int NOT NULL DEFAULT 60, -- seconds
  spam_protection_level text NOT NULL DEFAULT 'standard',

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS Policies
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "clerk: view own user_settings" ON public.user_settings
  FOR SELECT TO authenticated
  USING ((auth.jwt() ->> 'sub') = owner_id);

CREATE POLICY "clerk: insert own user_settings" ON public.user_settings
  FOR INSERT TO authenticated
  WITH CHECK ((auth.jwt() ->> 'sub') = owner_id);

CREATE POLICY "clerk: update own user_settings" ON public.user_settings
  FOR UPDATE TO authenticated
  USING ((auth.jwt() ->> 'sub') = owner_id)
  WITH CHECK ((auth.jwt() ->> 'sub') = owner_id);

CREATE POLICY "clerk: delete own user_settings" ON public.user_settings
  FOR DELETE TO authenticated
  USING ((auth.jwt() ->> 'sub') = owner_id);

-- Trigger for updated_at
CREATE OR REPLACE FUNCTION public.set_current_timestamp_updated_at()
RETURNS TRIGGER SET search_path = '' AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_user_settings_updated_at ON public.user_settings;
CREATE TRIGGER set_user_settings_updated_at
BEFORE UPDATE ON public.user_settings
FOR EACH ROW
EXECUTE FUNCTION public.set_current_timestamp_updated_at();
