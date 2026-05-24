# Critical Risk Summary

## The "Red Alert" Risks

1. **Pending Row-Level Security (RLS)**
   - **Risk:** While `owner_id` is present, RLS is not fully enforced on the Supabase database. A bug in the Prisma query layer could allow users to fetch or modify another organization's data.
   - **Severity:** 🔴 CRITICAL

2. **Webhook Spoofing (Sabotage)**
   - **Risk:** Competitors can figure out the `/api/webhook` URL and POST fake `messages.upsert` payloads. This will mark all leads as `replied`, permanently halting automated follow-ups.
   - **Severity:** 🔴 CRITICAL

3. **Hardcoded WhatsApp Infrastructure**
   - **Risk:** `processor.ts` connects to a single `EVOLUTION_INSTANCE_NAME` from `.env`. You cannot send from multiple phone numbers concurrently. If that one number gets banned by Meta, the entire platform goes down for everyone.
   - **Severity:** 🔴 CRITICAL

4. **Redis Memory Bloat & Job Loss**
   - **Risk:** Using BullMQ `delayed` jobs to schedule follow-ups 24-72 hours in the future is dangerous. If Redis runs out of RAM or the Redis instance restarts without persistent storage, you lose all scheduled follow-ups forever.
   - **Severity:** 🟠 HIGH

5. **Legacy File Upload Exposure**
   - **Risk:** Until the transition to Supabase Storage (Phase C) is fully complete, any legacy `/uploads` disk access remains a potential RCE vector if strict MIME checking is absent.
   - **Severity:** 🟠 HIGH
