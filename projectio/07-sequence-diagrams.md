# Sequence Diagrams

## 1. Authentication & API Request Lifecycle

```mermaid
sequenceDiagram
    participant U as User (Next.js Client)
    participant NextS as Next.js Server (Middleware)
    participant API as Express Backend
    participant Supa as Supabase Auth
    
    U->>NextS: Login (email, password)
    NextS->>Supa: Authenticate
    Supa-->>NextS: Session JWT
    NextS->>U: Store JWT in HttpOnly Cookie
    
    U->>API: GET /api/campaigns (with Cookie/Bearer)
    API->>API: requireAuth Middleware checks JWT
    API->>Supa: Validate JWT Signature (or local validation)
    Supa-->>API: Valid user (owner_id)
    API-->>U: 200 OK (Campaign Data)
```

## 2. Automation Execution Lifecycle (Campaign Start)

```mermaid
sequenceDiagram
    participant U as User (Frontend)
    participant API as Backend (Express)
    participant DB as Supabase PostgreSQL
    participant Q as Redis (BullMQ)
    
    U->>API: POST /campaigns/{id}/start
    API->>API: Validate `owner_id` context
    API->>DB: Fetch Campaign & Pending Leads
    DB-->>API: Leads Array
    API->>DB: Update Campaign Status = 'running'
    loop For each lead
        API->>API: Calculate staggered delay & cooldowns
        API->>Q: Enqueue Job (jobId, step=0, delayMs)
        API->>DB: Update Lead Status = 'queued'
    end
    API-->>U: 200 OK (Campaign Started)
```

## 3. Message Worker Execution & WhatsApp Engine

```mermaid
sequenceDiagram
    participant Q as Redis (BullMQ)
    participant W as Worker Node
    participant DB as Supabase Pooler (Transaction Mode)
    participant Evo as Evolution API
    participant WA as WhatsApp Network
    
    Q-->>W: Dequeue Job (Lead X, Step N)
    W->>DB: Check Campaign status & Lead status
    DB-->>W: Running & Not Replied
    W->>W: Evaluate Safety (Working Hours, Limits)
    W->>W: Generate Personalized Message & Add Jitter
    W->>Evo: POST /message/sendText
    Evo->>WA: Send Message
    Evo-->>W: 200 OK (Success)
    W->>DB: Create MessageLog (status: sent)
    W->>DB: Update Lead (status: sent, currentStep: N)
    
    opt If More Steps Exist
        W->>DB: Query next CampaignStep (Step N+1)
        DB-->>W: Step Data
        W->>Q: Enqueue Follow-up Job (Delay: Step Hours + Jitter)
    end
```

## 4. Webhook Reply Ingestion (Aborting Sequences)

```mermaid
sequenceDiagram
    participant WA as Contact's Device
    participant Evo as Evolution API
    participant Hook as Backend Webhook
    participant DB as Supabase PostgreSQL
    
    WA->>Evo: Contact sends "Stop messaging me"
    Evo->>Hook: POST /api/webhook (messages.upsert)
    Hook->>DB: Insert raw payload into `webhook_events`
    DB-->>Hook: Ack
    Hook->>Hook: Parse remoteJid, extract phone
    Hook->>DB: Find Lead by Phone (fuzzy match)
    DB-->>Hook: Lead ID
    Hook->>DB: Update Lead status = 'replied'
    Hook-->>Evo: 200 OK (Acknowledge)
```
