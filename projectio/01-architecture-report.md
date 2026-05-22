# System Architecture Report

## 1. Executive Summary
The WhatsApp Automation platform is built on a scalable, decoupled, queue-driven architecture utilizing a unified **pnpm workspace** (monorepo). It features a Next.js 15 frontend, an Express API backend, a PostgreSQL database managed by Prisma, a Redis-backed BullMQ message queue, and a dedicated worker process for message execution.  

### Architecture Score: 7/10
The use of BullMQ for scheduled dispatching and separated worker instances provides a highly resilient base for automation. However, the system currently lacks multi-tenancy and is tightly coupled to the Evolution API without failovers.

## 2. Component Architecture

### Frontend (Next.js 15 App Router)
- **Framework:** React 19, Tailwind CSS.
- **State Management:** React hooks (`useState`, `useEffect`) and native Next.js router.
- **Communication:** Client-side fetch wrappers located in `@/lib/api`.

### Backend (Express API)
- **Role:** Handles CRUD operations for Campaigns, Leads, and Templates. Manages webhook ingestion and queue orchestration.
- **Routing:** Dedicated Express routers for `/campaigns`, `/leads`, `/queue`, etc.
- **Queue Orchestration:** Uses `bullmq` to enqueue delayed jobs (e.g., staggered message sending and multi-step follow-ups).

### Background Worker (`message-worker`)
- **Role:** Processes the `message-sending` queue with a concurrency of 1.
- **Features:** 
  - Enforces `isWithinWorkingHours()` and daily limits.
  - Generates personalized messages.
  - Interacts with the **Evolution API** to dispatch WhatsApp messages.
  - Automatically schedules follow-up messages into the queue (`scheduleNextStep()`).

### Database & Caching
- **Database:** PostgreSQL accessed via Prisma ORM.
- **Caching/Queuing:** Redis is used exclusively for BullMQ orchestration. 

## 3. Automation & WhatsApp Engine
- **Sending Flow:** The backend maps leads and enqueues jobs with staggered delays (e.g., `randomBetween(minDelay, maxDelay)`) to avoid rate limits. It also injects a 10-20 minute cooldown every 15-20 messages.
- **Execution Flow:** The worker pulls jobs, checks if the campaign is active and if the user has replied, applies message randomization (`addSubtleVariation`), and fires the REST request to the Evolution API instance.
- **Reply Handling:** An incoming webhook on `messages.upsert` triggers `webhookController.ts`, which fuzzy-matches the incoming phone number to a `Lead` and marks the lead status as `replied`. The worker checks this status dynamically and aborts follow-up steps if `replied` is found.

## 4. Failure Handling
- **Retries:** Handled natively by BullMQ. Failed API requests throw an error, triggering exponential backoff retries.
- **Working Hours:** If a job executes outside working hours, the worker moves it to a `Delayed` state until the next working hour, pausing execution without losing the job.

## 5. Weaknesses & Scalability Bottlenecks
- **Single Tenant:** No `organizationId` logic. Cannot be deployed as a SaaS without major database schema rewrites.
- **Concurrency Bottleneck:** Worker concurrency is hardcoded to `1`. This is safe for a single WhatsApp number but cannot scale if multiple campaigns run across multiple numbers.
- **Evolution API Dependency:** High reliance on a single, self-hosted Evolution API instance. No load balancing for WhatsApp instances.
