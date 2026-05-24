# Top 20 Improvements with Highest ROI

## Infrastructure & Security (Immediate Value)
1. **Row-Level Security (RLS):** Enforce strict RLS on Supabase to ensure true tenant isolation at the database level.
2. **Webhook Verification Signature:** Secures the core automation abort logic.
3. **Database Index on `Lead.phoneNumber`:** The biggest single performance win (100x speedup for webhooks).
4. **Supabase Storage Wire-up:** Complete Phase C to fully migrate away from local Multer uploads, removing RCE vulnerabilities.
5. **Realtime Webhook Pub/Sub:** Utilize Supabase Realtime (Phase D) to offload `webhook_events` processing from the Express HTTP loop.

## Product & User Experience (Revenue Generating)
6. **Dynamic WhatsApp Instances:** Allow users to scan their own QR code and pair their own Evolution instance via their `owner_id`.
7. **Timezone Awareness:** Send messages based on the *Lead's* timezone, not the server's.
8. **Smart Reply AI:** Integrate an LLM (e.g., OpenAI/Gemini) on the webhook to categorize replies (Positive, Negative, DND) instead of just marking "replied".
9. **Dashboard Caching:** Cache the heavy `getCampaigns` aggregation queries in Redis.
10. **Soft Deletes:** Implement `deletedAt` so users can recover accidentally deleted campaigns.

## Reliability & Resiliency
11. **PostgreSQL Scheduling:** Store drip campaigns in the DB and use a Cron job to push to BullMQ, saving Redis memory.
12. **Zod Validation:** Add strict request validation to the Express API.
13. **Worker Horizontal Scaling:** Remove concurrency `1` globally; apply Redis rate-limiting per WhatsApp instance instead.
14. **Worker Pool Monitoring:** Implement health checks for the message worker connected via Transaction Mode to ensure pooler stability.
15. **Supabase Edge Functions:** Consider moving webhook logic entirely to Edge Functions to reduce the Node.js server footprint.

## Technical Debt & Code Quality
16. **Prisma Enums:** Replace magic strings (`'pending'`, `'queued'`) with native PostgreSQL Enums.
17. **Error Boundaries:** Add React Error Boundaries in the Next.js frontend to prevent white screens on API failure.
18. **Centralized Logging:** Implement Pino or Winston to pipe logs to Datadog/CloudWatch.
19. **Template Engine Extraction:** Move `{{business_name}}` logic to a generic Handlebars/Mustache engine to support custom variables easily.
20. **Audit Trails:** Add `createdBy` and `updatedAt` to all models for compliance tracking.

---
*Note: Authentication (NextAuth/Supabase Auth), Database Migration (Supabase Pooler), and schema Multi-Tenancy (`owner_id`) have been successfully implemented and removed from this list.*
