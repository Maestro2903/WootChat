# Supabase Migration Guide
## WhatsApp Outreach Platform

This document tracks the incremental Supabase migration.
**Do not skip steps. Do not run out of order.**

---

## Current State

| Phase | Status | Description |
|-------|--------|-------------|
| Phase A — Auth Hardening | ✅ Done | JWT middleware, frontend token injection |
| Phase B — Database Migration | ✅ Done | Schema in `supabase/migrations/`, Supabase config created |
| Phase C — Storage | ⏳ Pending | Media bucket created in migration; upload adapter not yet wired |
| Phase D — Realtime | ⏳ Pending | `webhook_events` table created; subscriptions not yet wired |
| Phase E — RLS Enforcement | ⏳ Pending | Open policies in place; restrictive policies pending auth enforcement |

---

## Step 1: Connect Prisma to Supabase PostgreSQL

When ready to switch the database backend:

1. Go to: https://supabase.com/dashboard/project/wkmqzkalhsdofllyfhmi/settings/database
2. Under "Connection string" → "URI" tab, copy the **Session mode** URL (port 5432)
3. Update `.env`:
   ```
   SUPABASE_DATABASE_URL=postgresql://postgres.wkmqzkalhsdofllyfhmi:[password]@aws-0-[region].pooler.supabase.com:5432/postgres
   ```
4. For the **worker** (BullMQ/Prisma short-lived connections), also copy the **Transaction mode** URL (port 6543):
   ```
   SUPABASE_DATABASE_URL_POOLED=postgresql://postgres.wkmqzkalhsdofllyfhmi:[password]@aws-0-[region].pooler.supabase.com:6543/postgres
   ```
5. When ready to cut over, in `.env` set:
   ```
   DATABASE_URL=$SUPABASE_DATABASE_URL
   ```
   That's it. Prisma does not need any other changes.

> ⚠️ **Before cutting over**: run the migrations first (Step 2).

---

## Step 2: Push Migrations to Supabase Cloud

The Supabase CLI requires you to **link** the project first before pushing.

```bash
# Step 2a — Link your local project to Supabase Cloud
# You will be prompted for your database password (from Supabase dashboard → Settings → Database)
npx supabase link --project-ref wkmqzkalhsdofllyfhmi

# Step 2b — Push all migrations to the remote database
npx supabase db push --linked
```

> **Alternative (no linking required):** Push directly via connection string:
> ```bash
> npx supabase db push --db-url "postgresql://postgres.[project-ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres"
> ```

This runs all files in `supabase/migrations/` against your Supabase Cloud project.

**Validation after push:**
- Open https://supabase.com/dashboard/project/wkmqzkalhsdofllyfhmi/editor
- Run: `SELECT tablename FROM pg_tables WHERE schemaname = 'public';`
- Confirm: `campaigns`, `campaign_steps`, `leads`, `message_logs`, `templates`, `profiles`, `webhook_events` all exist.

---

## Step 3: Set SUPABASE_SERVICE_ROLE_KEY

Go to: https://supabase.com/dashboard/project/wkmqzkalhsdofllyfhmi/settings/api

Copy the **`service_role`** key (starts with `eyJ...`).

Add to `.env`:
```
SUPABASE_SERVICE_ROLE_KEY=eyJ...
```

This enables:
- Server-side webhook event persistence
- Future: admin operations, RLS bypass for worker writes

---

## Step 4: Validate Auth Middleware

With the backend running, call a protected endpoint with a valid Supabase JWT:

```bash
# Get a test token from Supabase dashboard → Authentication → Users
# Or from the frontend after logging in (check browser devtools → Application → Cookies)
curl -H "Authorization: Bearer <your-jwt>" http://localhost:3001/api/campaigns
```

Check backend logs for: `[Auth] Authenticated: user@email.com`

---

## Step 5: Storage Cutover (Phase C)

When ready to migrate media uploads to Supabase Storage:

1. `supabase/migrations/20260522000001_initial_schema.sql` already creates the `media` bucket.
2. Update `apps/backend/src/middleware/upload.ts` to use Supabase Storage SDK instead of `multer.diskStorage`.
3. Update `apps/backend/src/services/leadService.ts` — replace `/uploads/${filename}` URLs with Supabase signed URLs.

---

## Rollback Instructions

### Rollback Auth (Phase A)
Comment out in `apps/backend/src/index.ts`:
```ts
// app.use(optionalAuth);
```
Remove from `apps/frontend/src/lib/api.ts` the token injection block (lines 5–18).

### Rollback Database Cutover
Change `DATABASE_URL` back to local postgres:
```
DATABASE_URL=postgresql://outreach:outreach@localhost:5432/outreach_db
```
No code changes needed. Prisma reconnects automatically.

### Rollback Migration (Supabase Cloud)
Supabase doesn't support automatic rollback. To undo:
```sql
-- Run in Supabase SQL Editor
DROP TABLE IF EXISTS public.webhook_events;
ALTER TABLE public.campaigns DROP COLUMN IF EXISTS owner_id;
DROP TABLE IF EXISTS public.profiles;
-- Note: Do NOT drop core tables (campaigns, leads, etc.)
```

---

## Files Created by This Migration

```
supabase/
  config.toml                                       # Supabase CLI config
  migrations/
    20260522000001_initial_schema.sql               # Core schema + RLS + Storage bucket
    20260522000002_webhook_events.sql               # Webhook event log (Phase D prep)
  seed.sql                                          # Local dev seed data

apps/backend/src/
  config/supabase.ts                                # Admin client (service role)
  config/env.ts                                     # Updated with Supabase vars
  middleware/auth.ts                                # optionalAuth + requireAuth
  controllers/webhookController.ts                  # Enhanced with event persistence

apps/frontend/src/
  middleware.ts                                     # Session refresh middleware
  utils/supabase/
    server.ts                                       # Server Component client
    client.ts                                       # Browser Component client
    middleware.ts                                   # Middleware helper

.env                                                # Updated with Supabase var placeholders
docker-compose.yml                                  # Supabase env vars added to services
```
