# WhatsApp Outreach Automation Platform 🚀

[![Next.js](https://img.shields.io/badge/Next.js-15.3-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.0-blue?style=flat-square&logo=react)](https://react.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Database-green?style=flat-square&logo=supabase)](https://supabase.com/)
[![Clerk](https://img.shields.io/badge/Clerk-Auth-6C47FF?style=flat-square&logo=clerk)](https://clerk.com/)
[![Redis](https://img.shields.io/badge/Redis-BullMQ-DC382D?style=flat-square&logo=redis)](https://redis.io/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-CSS-38B2AC?style=flat-square&logo=tailwind-css)](https://tailwindcss.com/)
[![Turborepo](https://img.shields.io/badge/Turborepo-Monorepo-FF0080?style=flat-square&logo=turborepo)](https://turbo.build/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)

A high-performance, multi-tenant WhatsApp drip marketing and CRM platform. This system enables businesses to design multi-stage outreach sequences, manage unified customer databases (People & Companies CRM), map segments, automate follow-ups, and process messaging queues reliably at scale using the **Evolution API** (WhatsApp Business integration) and **BullMQ** (Redis).

---

## 🏗️ Architecture & Hardening Highlights

To support reliable message delivery and multi-tenant isolation, the platform incorporates advanced architectural patterns:

### 1. Tenant Rate Limiter (Queue Fairness)
In a shared queue system, a single tenant scheduling 50,000 jobs can easily starve all other tenants of worker slots. 
* **Mechanism**: Uses Redis-backed concurrency tracking (`TenantRateLimiter`) built on top of BullMQ.
* **Fairness Guard**: Limits the active concurrent processing slot per-tenant (based on their dashboard-configured `queue_speed`). Mismatched or excess jobs are automatically re-delayed, yielding execution threads to other tenants.

### 2. Pre-Send Intent Marker (Idempotence & Duplicate Mitigation)
To prevent duplicates caused by the classic "external side-effect before database commit" problem:
* **The Flow**: Before triggering the Evolution API, the worker inserts a `sending` status log row into `message_logs`.
* **Idempotency Block**: If a worker crashes mid-send and BullMQ retries the job, the worker checks for any existing `sending` or `sent` row. If found, it skips the execution.
* **Resolution**: Upon a successful API response, the row is updated from `sending` to `sent` atomically.

### 3. Smart Anti-Spam & Delivery Safeguards
* **Instance-Level Rate Limiter**: Enforces a strict cooldown between consecutive messages sent from the same WhatsApp instance (e.g., minimum 5-second sleep).
* **TimeZone-Aware Working Hours**: Dynamically checks user-configured operational hours and working days (e.g., Mon–Fri, 09:00 to 17:00 in `Asia/Kolkata`) before triggering sends, re-delaying jobs when outside working hours.
* **Randomized Jitter**: Adds randomized micro-delays between sends to mimic human behavior and protect sender reputation.
* **Automated Warm-up Schedules**: Escalates daily limits systematically over weeks to prevent abrupt spam flags on new numbers.

---

## ✨ Features

- **📊 Centralized Metrics Dashboard**: Live performance indicators including active sequences, delivery rates, reply logs, and queue metrics.
- **🔄 Campaign Sequence Builder**: Construct multi-step WhatsApp sequences. Set step-by-step follow-ups, delay parameters (in hours or days), custom text, or documents/media templates.
- **💬 Realtime WhatsApp Inbox (Chats)**: A full live chat experience. Converse with customers directly, view dynamic chat logs, update lead statuses, and log notes.
- **👥 CRM Module (People & Companies)**: Complete CRM tracking contact details, company metadata, folders, notes, tags, and conversation histories.
- **📥 6-Step Lead Import Wizard**: Drag-and-drop CSV/XLSX importer with mapping fields, schema validator, duplicate resolution policies (skip or overwrite), folder assignment, list routing, and data enrichment.
- **📝 Message Templates & Spintext**: Standardized templates with dynamic `{{variable}}` substitution. Supports Spintext variants (`---` delimiter) for automated A/B testing and message variation.
- **🛡️ Instance Manager**: Manage Evolution API connections. Click to register, sync with QR codes, monitor online/offline states, and manage multiple numbers.
- **🔕 Compliance & Opt-Outs**: Automated unsubscribe and opt-out phrase recognition. Contacts responding with opt-out keywords are immediately unsubscribed.

---

## 📂 Project Structure

This monorepo is managed with **NPM Workspaces** and orchestrated by **Turborepo**:

```
.
├── apps/
│   └── web/                # Next.js 15 Web Application (Frontend & API routes)
├── packages/
│   ├── core/               # Shared backend services & business logic clients
│   │   ├── src/
│   │   │   ├── config/     # Core database, queue, and environment setup
│   │   │   ├── evolution/  # Evolution API WhatsApp integration clients
│   │   │   ├── utils/      # Template interpolation, phone validator, helpers
│   │   │   └── *Service.ts # Database services (Campaigns, CRM, Folders, Imports)
│   ├── shared/             # TypeScript models, constants, and validation schemas
│   └── database/           # Common database client configurations
├── jobs/                   # BullMQ Worker and Scheduler processes
│   ├── processors/         # messageProcessor.ts (executes outreach steps)
│   └── schedulers/         # dripScheduler.ts (evaluates & queues pending steps)
├── supabase/               # Local Supabase config, seed scripts, & SQL migrations
└── turbo.json              # Turborepo task pipeline configuration
```

---

## 💻 Tech Stack

| Layer | Technologies | Purpose |
| :--- | :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, Tailwind CSS, Lucide React, Framer Motion, Sonner | Core visual application, responsive CRM, and flow builders. |
| **Backend API** | Next.js API Routes, Next-SSR Middleware | Application endpoints, file upload logic, and webhook listeners. |
| **Database** | PostgreSQL (Supabase) | Data layer, RLS policies, schemas, and relational indexes. |
| **Authentication**| Clerk | User authentication, session management, and tenant security. |
| **Queue Engine** | BullMQ, Redis (ioredis) | Drip campaign delivery queues, retry management, and rate-limiting. |
| **Worker / Cron** | Node.js (tsx / ts-node) | Async message processors and drip scheduler crons. |
| **WhatsApp Gate** | Evolution API | Connects physical WhatsApp lines via Web Socket and REST APIs. |

---

## ⚙️ Prerequisites

Ensure you have the following installed on your machine:
- **Node.js**: `v20.x` or later
- **NPM**: `v10.x` or later
- **Redis**: Running instance on localhost (`6379`)
- **Supabase CLI** (for local migrations and DB setup)
- **Evolution API**: Connected instance running locally or hosted

---

## 🔧 Environment Setup

Create a `.env` file in the root directory. You can use the provided `.env.example` as a starting point.

```bash
# Database
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/postgres"

# Supabase (Auth and Storage clients)
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_pub_..."
SUPABASE_SERVICE_ROLE_KEY="eyJ..."

# Clerk Authentication
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_..."
CLERK_SECRET_KEY="sk_test_..."

# Redis Setup
REDIS_HOST="localhost"
REDIS_PORT="6379"
REDIS_PASSWORD="your-redis-password"

# Evolution API WhatsApp Gateway
EVOLUTION_API_URL="http://localhost:8080"
EVOLUTION_API_KEY="your-api-key-here"
EVOLUTION_INSTANCE_NAME="outreach-instance"

# Safety Limits
DAILY_LIMIT_DEFAULT="30"
MIN_DELAY_SECONDS="45"
MAX_DELAY_SECONDS="180"
```

---

## 🚀 Quick Start Guide

### 1. Install Dependencies
Run the following at the monorepo root to set up the NPM workspaces:
```bash
npm install
```

### 2. Prepare the Database
Apply migrations to your local or remote Supabase instance:
```bash
# Start local supabase container (if running locally)
npx supabase start

# Apply database migrations
npx supabase db push
```

### 3. Start Development Servers
To start the Next.js frontend, worker processes, and schedulers concurrently:

```bash
# Runs all services under Turborepo dev workflow
npm run dev
```

If you prefer to run components individually:
```bash
# Start only the Web Frontend & API (on port 3000)
npm run dev --filter=@outreach/web

# Start the Queue Worker (executes message jobs)
npm run worker:dev --workspace=jobs

# Start the Queue Scheduler (evaluates drip steps hourly)
npm run scheduler:dev --workspace=jobs
```

---

## 📊 Database Schema Summary

Key relational tables configured in [Supabase Migrations](file:///Users/shreeshanthr/Developer/out/supabase/migrations):

* **`profiles`**: Holds account settings, billing states, and clerk profile credentials.
* **`companies`**: Company CRM registry (name, domains, sizing, tags).
* **`people`**: Dynamic contact registry mapped to company schemas.
* **`folders`**: Segment organizers used by both People and Companies.
* **`campaigns`**: Outreach container configurations (status, limits, templates).
* **`campaign_steps`**: Sequential steps indicating delays and text/media variants.
* **`leads`**: Connects contacts to outreach campaigns, tracking execution states.
* **`message_logs`**: Secure audit trails logging sending intents, sent markers, responses, and errors.
* **`whatsapp_instances`**: Stores credentials and connection states for Evolution API sync.

---

## 🛠️ Testing & Quality Assurance

The `jobs` workspace comes with a dedicated test suite using `vitest` to validate safety locks, limits, and queue fairness.

```bash
# Run unit tests once
npm run test --workspace=jobs

# Run tests in watch mode
npm run test:watch --workspace=jobs

# Run tests with code coverage output
npm run test:coverage --workspace=jobs
```

---

## 📄 License

This project is private and proprietary. All rights reserved.
