# Service Dependency Graph

## 1. High-Level Dependency Graph

```mermaid
graph TD
    subgraph Client
        UI[Next.js Frontend]
    end

    subgraph Auth Layer
        SupaAuth[Supabase Auth]
    end

    subgraph API Layer
        API[Express Backend API]
        Hook[Webhook Controller]
    end

    subgraph Background Processing
        Queue[(Redis / BullMQ)]
        Worker[Message Worker Node]
    end

    subgraph Data & Storage Layer
        DB[(Supabase PostgreSQL)]
        Storage[(Supabase Storage)]
    end

    subgraph External Systems
        Evo[Evolution API]
        WA[WhatsApp Infrastructure]
    end

    UI -->|JWT Auth| SupaAuth
    UI -->|HTTP/REST Bearer| API
    API -->|Validate JWT| SupaAuth
    API -->|Prisma Session Mode| DB
    API -->|Upload Media| Storage
    API -->|Enqueue Jobs| Queue
    Hook -->|Prisma Session Mode| DB
    Worker -->|Prisma Transaction Mode| DB
    Queue -->|Dequeue Jobs| Worker
    Worker -->|HTTP/POST| Evo
    Evo -->|HTTP/POST Webhooks| Hook
    Evo <-->|WebSocket| WA
```

## 2. Internal Module Dependency Graph (Backend)

```mermaid
graph TD
    Router[Express Routes]
    Middleware[Auth Middleware]
    Controller[Route Handlers]
    Camp[campaignService]
    Lead[leadService]
    QueueS[queueService]
    EvoS[evolution/session]
    
    Router --> Middleware
    Middleware --> Controller
    Controller --> Camp
    Controller --> Lead
    Controller --> QueueS
    Controller --> EvoS
    
    Camp --> Prisma
    Camp --> BullMQ[Message Queue]
    Lead --> Prisma
    QueueS --> BullMQ
```

## 3. Worker Module Dependency Graph

```mermaid
graph TD
    Index[worker/index.ts]
    Proc[processor.ts]
    Safe[safetyEngine.ts]
    Temp[templateEngine.ts]
    
    Index --> Proc
    Proc --> PrismaPooler[Prisma Transaction Mode]
    Proc --> BullMQ
    Proc --> Safe
    Proc --> Temp
    Proc --> Evo[Fetch/Evolution API]
```
