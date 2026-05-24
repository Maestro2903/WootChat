# 14 Serverless Architecture Redesign

## 1. Executive Summary
This document outlines the comprehensive restructuring and modernization of the current monorepo. The goal is to transition from a legacy Express-based monolithic backend, traditional worker architecture (BullMQ/Redis), and Prisma ORM to a fully serverless, Edge-ready, Supabase-native architecture. This transition will yield a more scalable, secure, and maintainable platform optimized for Vercel and Supabase deployments, drastically reducing infrastructure overhead and cold-start latencies.

## 2. Current Architecture Problems
- **Legacy Monolithic Backend**: The `apps/backend` (Express) represents a centralized bottleneck, scaling linearly rather than per-function.
- **Stateful Worker Dependencies**: The `workers/message-worker` relies on persistent compute (Node.js daemon) and external state management (BullMQ/Redis), increasing infrastructure complexity.
- **ORM Overhead**: Remnants of Prisma ORM introduce heavy cold-starts, bloated deployment sizes, and unnecessary abstraction over PostgreSQL.
- **Duplicated Logic**: Services, controllers, and routes often duplicate logic that should be encapsulated in shared packages.
- **Deployment Coupling**: Docker-based deployment assumptions restrict the ability to leverage pure serverless runtimes.
- **Security Posture**: Lack of full adoption of PostgreSQL Row Level Security (RLS), relying instead on application-layer middleware for authorization.

## 3. Proposed Architecture Overview
The new architecture embraces a **Serverless-First** and **Event-Driven** paradigm:
- **Frontend**: Next.js App Router deployed on Vercel.
- **Backend APIs**: Transitioned to Supabase Edge Functions (for heavy compute/webhooks) and direct Supabase SDK calls from the frontend (leveraging RLS).
- **Database**: PostgreSQL on Supabase, utilizing `pgmq` or `pg_cron` for queuing and scheduling, managed via raw SQL migrations rather than Prisma.
- **Shared Packages**: Domain logic, UI components, and TypeScript types extracted into discrete Turborepo packages (`packages/core`, `packages/ui`, `packages/database`).
- **Workers**: Replaced by Supabase Edge Functions invoked by Database Webhooks (Triggers) or Cron jobs.

## 4. Full Recommended Folder Tree
See section **19. IDEAL FINAL PRODUCTION STRUCTURE**.

## 5. Migration Mapping Table: OLD → NEW

| Old Structure | New Structure | Rationale |
| :--- | :--- | :--- |
| `apps/backend/src/routes/*` | `supabase/functions/*` or Frontend Server Actions | Move API endpoints to Edge Functions or direct frontend integrations. |
| `apps/backend/src/controllers/*` | `supabase/functions/*` | Controllers become standalone Edge Functions. |
| `apps/backend/src/services/*` | `packages/core/*` | Domain logic becomes shared and importable anywhere. |
| `apps/backend/src/middleware/*` | Supabase RLS / Edge Function Auth | Move security to the database layer (RLS). |
| `workers/message-worker/*` | `supabase/functions/message-processor/` | Replace persistent workers with event-driven Edge Functions triggered by db webhooks. |
| Prisma Schema/Clients | `packages/database/` (Supabase Gen Types) | Use native Supabase JS client with generated types for zero-overhead DB access. |
| Redis/BullMQ | Supabase Database Webhooks / pgmq | Remove Redis infra. Use native PG queueing or webhooks. |

## 6. Deletion Candidates
- **`apps/backend`**: The entire Express application.
- **`workers/message-worker`**: The long-running Node worker.
- **Prisma artifacts**: Any `schema.prisma` or generated clients.
- **Docker/Redis configuration**: `docker-compose.yml` (unless purely for local Supabase emulation).
- **BullMQ/Redis dependencies**: From all `package.json` files.

## 7. Edge Function Plan
Supabase Edge Functions will handle:
- **Webhooks**: 3rd party integrations (Stripe, Twilio, etc.).
- **Async Processors**: E.g., `message-dispatch`, triggered by a database insert (Database Webhook).
- **Scheduled Tasks**: Invoked by `pg_cron`.
- **Sensitive Operations**: Operations requiring service-role bypass of RLS (e.g., admin actions).

## 8. Shared Package Plan
- **`packages/ui`**: Shared React components (Tailwind, Radix/shadcn).
- **`packages/database`**: Supabase generated types (`supabase gen types typescript`).
- **`packages/sdk`**: Typed wrapper around Supabase client for domain-specific queries.
- **`packages/core`**: Pure business logic, reusable across Next.js and Edge Functions.
- **`packages/validation`**: Zod schemas for input validation across the monorepo.

## 9. Background Job Architecture
Instead of BullMQ/Redis:
1. **Queuing**: Use Supabase `pgmq` extension or a simple `jobs` table.
2. **Triggering**: A Supabase Database Webhook listens for `INSERT` on the jobs table and calls a Supabase Edge Function.
3. **Processing**: The Edge Function executes the job in a serverless context.
4. **Retries/Cron**: Use `pg_cron` to query failed jobs or schedule periodic Edge Function invocations.

## 10. Security Architecture
- **Authentication**: Supabase Auth (GoTrue).
- **Authorization**: **Row Level Security (RLS)** is the primary security boundary. The frontend queries the DB directly; the DB enforces permissions.
- **Edge Security**: Edge Functions verify JWTs before execution. Service-role keys are strictly limited to Edge Functions and never exposed to the frontend.

## 11. Scalability Architecture
- **Compute**: Vercel (Frontend) and Deno Edge (Functions) scale automatically to zero and infinitely horizontally.
- **Database**: Connection pooling via Supabase Supavisor.
- **Cold Starts**: Eliminated for API routes by using Deno-based Edge Functions. Next.js functions should prefer the `edge` runtime where possible.

## 12. Deployment Architecture
- **Frontend**: Vercel (Next.js).
- **Backend/DB**: Supabase (PostgreSQL, Edge Functions, Auth, Storage).
- **Infrastructure as Code**: Supabase CLI manages migrations, Edge Function deployments, and `config.toml`.

## 13. CI/CD Architecture
- **Pipeline Tool**: GitHub Actions.
- **Build Tool**: Turborepo for remote caching and parallel execution.
- **Steps**:
  1. Lint & Typecheck (`turbo run lint typecheck`).
  2. Database CI: Run Supabase tests, verify migrations against a shadow database.
  3. Deploy Edge Functions (`supabase functions deploy`).
  4. Deploy Frontend (Vercel GitHub integration).

## 14. Environment Management Strategy
- Extracted into a `packages/config` package using `t3-env` or Zod to validate environment variables at build time.
- Vercel handles frontend secrets; Supabase Vault/Secrets handles Edge Function secrets.

## 15. Step-by-Step Migration Phases
1. **Phase 1: Foundation**: Setup Turborepo, shared packages (`database`, `core`, `validation`). Generate Supabase types.
2. **Phase 2: RLS & Direct Access**: Implement RLS policies. Migrate safe read/write operations from the Express backend to direct Supabase calls in the frontend.
3. **Phase 3: Edge Migration**: Migrate Express endpoints requiring heavy logic or secrets to Supabase Edge Functions.
4. **Phase 4: Worker Replacement**: Replace BullMQ/message-worker with a `jobs` table and Edge Functions triggered via Database Webhooks.
5. **Phase 5: Decommissioning**: Delete `apps/backend`, `workers/message-worker`, Docker configs, and Redis infrastructure.

## 16. Risk Assessment
- **Risk**: Edge Function runtime limitations (Deno vs Node).
  - *Mitigation*: Ensure dependencies in `packages/core` are edge-compatible (no native Node modules).
- **Risk**: Missing RLS policies exposing data.
  - *Mitigation*: Deny-by-default RLS posture. Comprehensive Supabase testing (`pgTAP`).
- **Risk**: Long-running background jobs timing out in Edge Functions.
  - *Mitigation*: Chunk large jobs. If a job strictly requires >5 mins of compute, utilize a dedicated serverless compute platform (e.g., AWS Fargate or Inngest) just for that specific task.

## 17. Final Production-Ready Recommendations
- Enforce strict boundaries: Frontend MUST NOT import from backend-specific packages.
- Adopt a single source of truth for types (`packages/database`).
- Utilize Turborepo's `eslint-config-turbo` to enforce dependency rules.
- Monitor Edge Functions natively in Supabase Dashboard and configure webhooks for critical failure alerts.

---

## 18. FILES/FOLDERS THAT SHOULD BE IMMEDIATELY REMOVED
Once migrated, the following must be permanently deleted:
- `apps/backend/` (Entire folder)
- `workers/message-worker/` (Entire folder)
- `docker-compose.yml` (If used for Redis/Worker architecture)
- Any Prisma `schema.prisma` files and generated client folders.
- Any BullMQ, Redis, or Express dependencies in root or workspace `package.json`.
- Legacy `test-queue-resume.js`, `send-test.js`, `send-test.ts` scripts.

---

## 19. IDEAL FINAL PRODUCTION STRUCTURE

```text
project-root/
├── apps/
│   ├── web/                        # Next.js frontend (renamed from frontend)
│   └── docs/                       # optional docs site
│
├── packages/
│   ├── ui/                         # shared UI components (Tailwind, Radix)
│   ├── types/                      # shared TS types
│   ├── database/                   # generated DB types + queries
│   ├── sdk/                        # typed API SDK for Edge Functions
│   ├── config/                     # env + config management (Zod validated)
│   ├── validation/                 # zod schemas for I/O boundary
│   ├── core/                       # pure domain logic (Edge compatible)
│   └── utils/                      # generic helpers
│
├── supabase/
│   ├── migrations/                 # standard SQL migrations
│   ├── seed.sql
│   ├── functions/                  # Deno Edge functions
│   │   ├── webhook-handler/
│   │   ├── message-dispatch/       # replacing old message-worker
│   │   └── analytics/
│   ├── tests/                      # pgTAP database tests
│   └── config.toml
│
├── infrastructure/
│   ├── github-actions/
│   └── scripts/
│
├── tooling/                        # centralized configs
│   ├── eslint/
│   ├── typescript/
│   ├── prettier/
│   └── turbo/
│
├── turbo.json                      # Turborepo config
├── package.json
└── pnpm-workspace.yaml
```
