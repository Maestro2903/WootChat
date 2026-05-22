# Service Dependency Graph

## 1. High-Level Dependency Graph

```mermaid
graph TD
    subgraph Client
        UI[Next.js Frontend]
    end

    subgraph API Layer
        API[Express Backend API]
        Hook[Webhook Controller]
    end

    subgraph Background Processing
        Queue[(Redis / BullMQ)]
        Worker[Message Worker Node]
    end

    subgraph Data Layer
        DB[(PostgreSQL)]
    end

    subgraph External Systems
        Evo[Evolution API]
        WA[WhatsApp Infrastructure]
    end

    UI -->|HTTP/REST| API
    API -->|Prisma| DB
    API -->|Enqueue Jobs| Queue
    Hook -->|Prisma| DB
    Worker -->|Prisma| DB
    Queue -->|Dequeue Jobs| Worker
    Worker -->|HTTP/POST| Evo
    Evo -->|HTTP/POST Webhooks| Hook
    Evo <-->|WebSocket| WA
```

## 2. Internal Module Dependency Graph (Backend)

```mermaid
graph TD
    Router[Express Routes]
    Controller[Route Handlers]
    Camp[campaignService]
    Lead[leadService]
    QueueS[queueService]
    EvoS[evolution/session]
    
    Router --> Controller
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
    Proc --> Prisma
    Proc --> BullMQ
    Proc --> Safe
    Proc --> Temp
    Proc --> Evo[Fetch/Evolution API]
```
