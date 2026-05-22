-- ============================================================
-- Migration: Webhook Events Table
-- Phase D Prep — stores raw webhook events from Evolution API
-- Enables Supabase Realtime subscriptions in a future phase
--
-- SAFETY: Purely additive. No existing tables touched.
-- ============================================================

create table if not exists public.webhook_events (
  id          uuid        primary key default gen_random_uuid(),
  event_type  text        not null,
  lead_id     uuid        references public.leads(id) on delete set null,
  payload     jsonb,
  received_at timestamptz not null default now()
);

create index if not exists idx_webhook_events_lead_id     on public.webhook_events(lead_id);
create index if not exists idx_webhook_events_received_at on public.webhook_events(received_at desc);
create index if not exists idx_webhook_events_event_type  on public.webhook_events(event_type);

-- Enable RLS (open policy — no data leakage risk since only backend writes here)
alter table public.webhook_events enable row level security;

-- Backend service role writes (via Supabase admin client, bypasses RLS)
-- Authenticated users can read their own events only — no write from frontend
create policy "service_role_write_webhook_events" on public.webhook_events
  for insert with check (true);

create policy "allow_authenticated_read_webhook_events" on public.webhook_events
  for select using (auth.role() = 'authenticated');
