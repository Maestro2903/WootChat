# Top 20 Things Most Likely to Break in Production

1. **Cross-Tenant Data Leak:** Missing RLS enforcement causes Prisma queries to bleed data across organizations if `owner_id` is accidentally omitted in code.
2. **Webhook Spoofing:** Fake webhook payloads abort all active campaigns.
3. **Redis OOM (Out of Memory):** Delayed jobs pile up in RAM until Redis crashes.
4. **WhatsApp Ban:** The single Evolution API number gets banned, halting everything.
5. **Worker Concurrency Lock:** Concurrency `1` causes a backlog of thousands of messages.
6. **Sync Webhook Crash:** Massive inbound replies block the Node event loop (despite `webhook_events` buffering, backend logic still processes synchronously).
7. **N+1 Query on Leads:** Dashboard analytics query crashes due to lack of caching.
8. **Unindexed Webhook Search:** Incoming replies cause full-table scans (`phoneNumber`), timing out the database.
9. **Legacy File Upload RCE:** If the old Multer upload route isn't fully replaced by Supabase Storage, executable files could be uploaded.
10. **Hard Deletes:** A user accidentally deletes a campaign and loses all historical lead data permanently.
11. **Evolution Timeout:** Evolution API goes down, BullMQ immediately exhausts retries.
12. **Malicious Payloads:** Lack of input validation (Zod) crashes Express.
13. **Magic String Typos:** A typo in a status string (e.g., `replay` instead of `replied`) breaks the state machine.
14. **Unbounded Retries:** Failed jobs retry endlessly if not configured properly.
15. **Timezone Desync:** `isWithinWorkingHours()` uses server time instead of user/lead timezone, sending messages at 3 AM.
16. **Duplicate Webhooks:** Evolution API sends the same webhook twice, causing race conditions in the DB update.
17. **No Rate Limiting:** A rogue script spams the "Start Campaign" button, crashing the queue.
18. **Message Length Limit:** Sending templates that exceed WhatsApp character limits throws unhandled errors.
19. **Uncaught Async Errors:** Promise rejections in `processor.ts` bring down the worker process.
20. **Supabase Pooler Exhaustion:** Worker processes exhaust the Transaction Mode connections if spun up massively without PgBouncer tuning.
