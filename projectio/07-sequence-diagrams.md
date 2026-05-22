# Sequence Diagrams

## 1. Automation Execution Lifecycle (Campaign Start)

```mermaid
sequenceDiagram
    participant U as User (Frontend)
    participant API as Backend (Express)
    participant DB as PostgreSQL
    participant Q as Redis (BullMQ)
    
    U->>API: POST /campaigns/{id}/start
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

## 2. Message Worker Execution & WhatsApp Engine

```mermaid
sequenceDiagram
    participant Q as Redis (BullMQ)
    participant W as Worker Node
    participant DB as PostgreSQL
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

## 3. Webhook Reply Ingestion (Aborting Sequences)

```mermaid
sequenceDiagram
    participant WA as Contact's Device
    participant Evo as Evolution API
    participant Hook as Backend Webhook
    participant DB as PostgreSQL
    
    WA->>Evo: Contact sends "Stop messaging me"
    Evo->>Hook: POST /api/webhook (messages.upsert)
    Hook->>Hook: Parse remoteJid, extract phone
    Hook->>DB: Find Lead by Phone (fuzzy match)
    DB-->>Hook: Lead ID
    Hook->>DB: Update Lead status = 'replied'
    Hook-->>Evo: 200 OK (Acknowledge)
```
