-- Migration: Fix Database Security Lints
-- Addresses search paths, extension schemas, RLS policy, and trigger function access control.

-- 1. Move pg_trgm extension to extensions schema
CREATE SCHEMA IF NOT EXISTS extensions;
ALTER EXTENSION pg_trgm SET SCHEMA extensions;

-- 2. Set search_path to empty on trigger helper functions to prevent search_path vulnerability
ALTER FUNCTION public.handle_updated_at() SET search_path = '';
ALTER FUNCTION public.set_current_timestamp_updated_at() SET search_path = '';

-- 3. Drop overly permissive INSERT policy on webhook_events (service_role bypasses RLS)
DROP POLICY IF EXISTS "service_role_write_webhook_events" ON public.webhook_events;

-- 4. Revoke execution of public.handle_new_user() from public roles
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM authenticated;
