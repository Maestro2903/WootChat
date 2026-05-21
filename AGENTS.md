# WhatsApp Outreach Automation — Agent Handbook

Welcome, AI Agent! This document serves as the absolute source of truth for the architecture, design paradigms, and development rules of this project. Read this carefully before making any codebase modifications.

## 1. Project Overview

This is an **internal-use WhatsApp cold outreach automation MVP**. It allows the user to upload a CSV of leads, draft personalized messages with attachments, and send them via the Evolution API.

Crucially, it is built to **avoid WhatsApp bans**. It achieves this through a background queue system (BullMQ) that strictly enforces random delays, macro-cooldowns (10-20 min breaks), and working hours (no sending late at night).

### What it is NOT:
- Not a multi-tenant SaaS (no user auth or team accounts).
- Not a CRM or AI inbox.
- Not a multi-account rotation tool.

## 2. Architecture & Tech Stack

This is a monolithic monorepo structured via standard folders (not Turbo/Lerna, just separate directories):

- **Database**: PostgreSQL
- **ORM**: Prisma 7. *Note*: Prisma 7 does not support `datasource db { url = env("DATABASE_URL") }` in `schema.prisma`. All DB configurations are explicitly typed in `prisma.config.ts`.
- **Backend API (`/apps/backend`)**: Express.js server exposing REST APIs to the frontend. Manages the database and pushes jobs to BullMQ.
- **Background Worker (`/workers/message-worker`)**: A standalone Node.js process. Consumes BullMQ jobs, talks to Evolution API to send WhatsApp messages, and enforces the Safety Engine.
- **Frontend (`/apps/frontend`)**: Next.js 15 App Router. Uses TailwindCSS v3 (specifically v3 due to webpack/postcss compilation preferences), Shadcn/UI (neutral monochrome preset), and Lucide Icons.

## 3. UI/UX Paradigm: The "Live Canvas"

The frontend recently underwent a massive UX overhaul. Do not revert to standard "dashboards" or "wizards".

**The core design rule:** Deep dark mode (almost black `#09090b`), high contrast white text, sharp corners (`radius: 0px`). **Vibrant colors (like intense blue or green) are strictly reserved for the execution/running states to make them pop.**

### Campaign Builder (`/campaigns/[id]/page.tsx`)
This is built as a **40/60 Split Live Canvas**:
- **Left Column (40% - The Inspector)**: Scrolls independently. Contains Expand/Collapse accordions for configuring Audience (CSV upload), Messaging (Textarea), Media, and Safety (Throttling sliders).
- **Right Column (60% - The Canvas)**: Fixed/Sticky. Contains two states:
  1. **Drafting State**: Shows a custom CSS WhatsApp mobile phone mockup. The message template renders inside a green chat bubble in real-time.
  2. **Execution State**: Triggered when "Deploy Campaign" is clicked. The phone scales out, and a high-performance "Terminal/List" slides in. This list shows leads with energetic pulsing animations (blue glow for "Sending", green check for "Sent") and a massive active progress bar.

### Dashboard (`/page.tsx`)
Features quick actions. You can inline rename a campaign by clicking its name, or use the hover action menu to delete or edit.

## 4. The Safety Engine (Message Worker)

The safety logic is mostly handled when *enqueuing* jobs in `/apps/backend/src/services/campaignService.ts` and executing them in the worker.

**Rules enforced:**
- Random delays between 45s - 180s (configurable per campaign).
- **Macro Cooldown**: Every 15-20 messages, the system forces a 10-20 minute delay.
- **Working Hours**: The worker processor (`/workers/message-worker/src/processor.ts`) checks the system time. If it is between 11 PM and 7 AM, it throws a delayed error to retry later, effectively sleeping the queue.
- **Variants**: Templates are split by `---`. The worker randomly picks a variant for each lead.

## 5. Development Rules for Agents

1. **Tailwind v3**: Always use standard Tailwind utility classes (`bg-[var(--background)]`, `text-[var(--foreground)]`). Do not use Tailwind v4 `@theme` directives.
2. **Icons**: Exclusively use `lucide-react`.
3. **Running the App**: The system requires 3 terminals to run:
   - `cd apps/backend && npm run dev`
   - `cd workers/message-worker && npm run dev`
   - `cd apps/frontend && npm run dev`
4. **Prisma Modifying**: If you change `schema.prisma`, you must run `npx prisma generate` and `npx prisma migrate dev` in the backend, and then `npx prisma generate` in the worker directory.
5. **No State Mutations during Loops**: When building complex React execution animations, rely on `setInterval` inside `useEffect` and be careful with React batching.

When instructed to add a feature, reference this handbook to ensure you respect the "Live Canvas" UX, the dark/sharp UI aesthetic, and the anti-ban safety infrastructure.
