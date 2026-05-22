# Refactoring Roadmap

## 1. Immediate Fixes (Next 48 Hours)
**Goal:** Prevent catastrophic failure and immediate security breaches.

| Feature / Module | Change | Impact | Priority |
|------------------|--------|--------|----------|
| Webhook Auth     | Add signature verification to `webhookController.ts`. | Stops malicious users from spoofing replies. | **P0** |
| Express Auth     | Add basic Bearer Token auth middleware to all routes. | Secures the API from public access. | **P0** |
| Input Validation | Implement Zod validation middleware for all POST/PUT routes. | Prevents app crashes from malformed data. | **P1** |

## 2. Short-Term Improvements (Next 2 Weeks)
**Goal:** Prepare for multi-user capabilities and stabilize the Queue.

| Feature / Module | Change | Impact | Priority |
|------------------|--------|--------|----------|
| Schema Expansion | Add `Organization` and `User` models to Prisma. Attach `organizationId` to `Campaign` and `Lead`. | Unlocks SaaS capability. | **P1** |
| Dynamic Instances| Modify worker to pull `instanceName` from the Campaign/Organization rather than `.env`. | Allows connecting multiple WhatsApp numbers. | **P1** |
| DB Indexes       | Add `@@index([phoneNumber])` to `Lead` model. | Speeds up webhook reply processing by 100x. | **P2** |
| File Uploads     | Add strict extension and MIME-type validation to Multer. | Closes RCE vulnerability. | **P2** |

## 3. Long-Term Architecture Evolution (Next 3-6 Months)
**Goal:** Enterprise scale, high availability, and intelligent automation.

| Feature / Module | Change | Impact | Priority |
|------------------|--------|--------|----------|
| Queue State      | Stop using Redis (BullMQ delayed jobs) to store week-long drips. Store schedules in PostgreSQL and push to Queue via Cron. | Secures data against Redis cache flushing. | **P2** |
| Worker Scaling   | Decouple rate-limiting from worker concurrency. Use Redis rate-limiter per WhatsApp instance, allowing Worker concurrency > 1. | Drastically increases message throughput. | **P2** |
| Webhook Queue    | Push incoming webhooks to an SQS/BullMQ queue before processing them synchronously. | Prevents API downtime during high inbound message volume. | **P3** |
| AI Integration   | Replace `webhookController` fuzzy matching with an AI intent classifier (e.g., distinguishing "Stop" from "Sure, I'm interested"). | Massive product value multiplier. | **P3** |
