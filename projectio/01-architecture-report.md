# System Architecture Report

## 1. Executive Summary
The WhatsApp Automation platform is built on a scalable, decoupled, queue-driven architecture utilizing a unified **pnpm workspace** (monorepo). It features a Next.js 15 frontend, an Express API backend, a Supabase Cloud PostgreSQL database accessed via Prisma ORM, a Redis-backed BullMQ message queue, and a dedicated worker process for message execution.  

### Architecture Score: 8/10
The use of BullMQ for scheduled dispatching and separated worker instances provides a highly resilient base for automation. The system implements multi-tenancy (`owner_id`) and Supabase Authentication, which significantly improves its viability as a SaaS platform. Future improvements will focus on enforcing Row-Level Security (RLS) and sharding Evolution API instances.

## 2. Component Architecture

### Frontend (Next.js 15 App Router)
- **Framework:** React 19, Tailwind CSS.
- **Authentication:** Supabase Auth (Client & Server Components) with JWT injection middleware.
- **Communication:** Client-side fetch wrappers located in `@/lib/api`.

### Backend (Express API)
- **Role:** Handles CRUD operations for Campaigns, Leads, and Templates. Manages webhook ingestion and queue orchestration.
- **Security:** Validates Supabase JWTs via `requireAuth` middleware; uses Supabase Service Role key for elevated operations.
- **Routing:** Dedicated Express routers for `/campaigns`, `/leads`, `/queue`, etc.
- **Queue Orchestration:** Uses `bullmq` to enqueue delayed jobs (e.g., staggered message sending and multi-step follow-ups).

### Background Worker (`message-worker`)
- **Role:** Processes the `message-sending` queue with a concurrency of 1.
- **Database Connection:** Connects to Supabase Postgres via the Transaction Mode Pooler (port 6543) for short-lived worker connections.
- **Features:** 
  - Enforces `isWithinWorkingHours()` and daily limits.
  - Generates personalized messages.
  - Interacts with the **Evolution API** to dispatch WhatsApp messages.
  - Automatically schedules follow-up messages into the queue (`scheduleNextStep()`).

### Database & Caching
- **Database:** Supabase Cloud PostgreSQL (accessed via Prisma ORM).
- **Caching/Queuing:** Redis is used exclusively for BullMQ orchestration. 
- **Storage:** Transitioning to Supabase Storage for media buckets.

## 3. Automation & WhatsApp Engine
- **Sending Flow:** The backend maps leads and enqueues jobs with staggered delays (e.g., `randomBetween(minDelay, maxDelay)`) to avoid rate limits. It also injects a 10-20 minute cooldown every 15-20 messages.
- **Execution Flow:** The worker pulls jobs, checks if the campaign is active and if the user has replied, applies message randomization (`addSubtleVariation`), and fires the REST request to the Evolution API instance.
- **Reply Handling:** An incoming webhook on `messages.upsert` triggers `webhookController.ts`, which persists the event into the `webhook_events` table before fuzzy-matching the incoming phone number to a `Lead` and marking the lead status as `replied`. The worker checks this status dynamically and aborts follow-up steps if `replied` is found.
