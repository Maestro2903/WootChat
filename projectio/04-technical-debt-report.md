# Technical Debt Report

## 1. High-Risk Technical Debt

### Missing Multi-Tenant Architecture
- **Issue:** The entire schema assumes a single user. There are no `userId` or `organizationId` foreign keys.
- **Impact:** Cannot be deployed as a commercial SaaS. Adding this later requires migrating every single row in the database and rewriting every Prisma query.
- **Priority:** CRITICAL

### Global Worker State & Concurrency
- **Issue:** The `message-worker` limits concurrency to `1` globally and pulls `EVOLUTION_INSTANCE_NAME` from `.env`.
- **Impact:** It is physically impossible to run two different WhatsApp numbers concurrently without deploying entirely separate codebase instances (infrastructure cloning).
- **Priority:** CRITICAL

### Synchronous Webhook Processing
- **Issue:** `webhookController.ts` runs complex DB fuzzy-matching (`OR: [ { phoneNumber: rawPhone }, ... ]`) synchronously before responding to the webhook, though it does send `res.status(200)` first. But if the Node event loop is blocked, subsequent webhooks might timeout.
- **Impact:** High load of incoming messages will lock up the Express backend.
- **Priority:** HIGH

## 2. Code Quality & Maintenance Debt

### Lack of Input Validation
- **Issue:** API endpoints use raw `req.body` without Zod or Joi validation.
- **Impact:** High risk of 500 errors and bad data states in the database.
- **Priority:** HIGH

### Hardcoded Magic Strings
- **Issue:** `status` fields in DB (`'pending'`, `'queued'`, `'sent'`, `'failed'`, `'replied'`) are plain strings scattered across the codebase.
- **Impact:** High likelihood of typos breaking the state machine.
- **Priority:** MEDIUM
- **Fix:** Move to Prisma Enums.

### Template Generation Logic
- **Issue:** The logic to replace variables `{{business_name}}` is hardcoded in the `processor.ts`. 
- **Impact:** Adding new template variables requires altering the core worker engine.
- **Priority:** MEDIUM

## 3. Hardest Future Scaling Blockers
1. **BullMQ as the Source of Truth:** Relying heavily on BullMQ's delayed jobs for long-running drip campaigns (spanning weeks) makes Redis a massive single point of failure. If Redis is flushed, all pending future messages for all users are permanently lost.
   - *Fix:* Store the sequence schedule in PostgreSQL, and use a Cron Job to push messages to BullMQ only when they are 1 hour away from execution.
