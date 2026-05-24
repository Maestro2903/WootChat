# Refactoring Roadmap

## 1. Immediate Fixes (Next 48 Hours)
**Goal:** Finalize the transition to a fully secure, multi-tenant SaaS.

| Feature / Module | Change | Impact | Priority |
|------------------|--------|--------|----------|
| RLS Enforcement  | Convert open `owner_id` policies in Supabase to strict Row-Level Security. | Prevents any chance of cross-tenant data bleed. | **P0** |
| Storage Migration| Switch `apps/backend/src/middleware/upload.ts` to Supabase Storage SDK. | Removes local reverse-shell risks and scales media hosting. | **P0** |
| Webhook Auth     | Add signature verification to `webhookController.ts`. | Stops malicious users from spoofing replies. | **P1** |
| Input Validation | Implement Zod validation middleware for all POST/PUT routes. | Prevents app crashes from malformed data. | **P1** |

## 2. Short-Term Improvements (Next 2 Weeks)
**Goal:** Stabilize the Queue and decouple webhook processing.

| Feature / Module | Change | Impact | Priority |
|------------------|--------|--------|----------|
| Realtime Webhooks| Use Supabase Realtime to listen to `webhook_events` inserts, shifting fuzzy-match logic out of the HTTP request loop. | Prevents API downtime during high inbound message volume. | **P1** |
| Dynamic Instances| Modify worker to pull `instanceName` from the Campaign/Organization rather than `.env`. | Allows connecting multiple WhatsApp numbers. | **P1** |
| DB Indexes       | Add `@@index([phoneNumber])` to `Lead` model. | Speeds up webhook reply processing by 100x. | **P2** |

## 3. Long-Term Architecture Evolution (Next 3-6 Months)
**Goal:** Enterprise scale, high availability, and intelligent automation.

| Feature / Module | Change | Impact | Priority |
|------------------|--------|--------|----------|
| Queue State      | Stop using Redis (BullMQ delayed jobs) to store week-long drips. Store schedules in PostgreSQL and push to Queue via Cron. | Secures data against Redis cache flushing. | **P2** |
| Worker Scaling   | Decouple rate-limiting from worker concurrency. Use Redis rate-limiter per WhatsApp instance, allowing Worker concurrency > 1. | Drastically increases message throughput. | **P2** |
| AI Integration   | Replace `webhookController` fuzzy matching with an AI intent classifier (e.g., distinguishing "Stop" from "Sure, I'm interested"). | Massive product value multiplier. | **P3** |

## Completed Refactoring (Recent)
- ✅ **Database Migration:** Switched local Postgres to Supabase Pooler.
- ✅ **Auth Hardening:** Implemented Supabase Auth with frontend injection and backend JWT validation.
- ✅ **Schema Expansion:** Added `owner_id` to `Campaign`, `Lead`, `CampaignStep`, `Template`, and `MessageLog` to unlock SaaS capability.
