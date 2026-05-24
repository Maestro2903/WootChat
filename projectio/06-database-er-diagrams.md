# Database Architecture & ER Diagrams

## 1. Executive Overview
The database architecture uses Supabase Cloud PostgreSQL with Prisma ORM. It natively supports multi-tenancy via `owner_id` and utilizes Supabase Auth for identity management.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    AuthUser ||--o{ Campaign : owns
    AuthUser ||--o{ Lead : owns
    AuthUser ||--o{ CampaignStep : owns
    AuthUser ||--o{ Template : owns
    AuthUser ||--o{ MessageLog : owns

    Campaign ||--o{ CampaignStep : has
    Campaign ||--o{ Lead : contains
    Lead ||--o{ MessageLog : tracks
    
    AuthUser {
        UUID id PK
        String email
    }

    Campaign {
        String id PK
        UUID owner_id FK
        String name
        String status "draft, active, etc."
        String messageTemplate
        String mediaUrl
        String mediaType
        Int dailyLimit "default 30"
        Int minDelay "default 45"
        Int maxDelay "default 180"
        DateTime createdAt
        DateTime updatedAt
    }

    CampaignStep {
        String id PK
        String campaignId FK
        UUID owner_id FK
        Int stepNumber
        String messageTemplate
        String mediaUrl
        String mediaType
        Float delayHours "default 24"
        DateTime createdAt
        DateTime updatedAt
    }

    Lead {
        String id PK
        String campaignId FK
        UUID owner_id FK
        String businessName
        String phoneNumber
        String status "pending, processing, failed, etc."
        DateTime lastSentAt
        String errorMessage
        Int currentStepNumber "default 0"
        DateTime repliedAt
        DateTime createdAt
    }

    MessageLog {
        String id PK
        String leadId FK
        UUID owner_id FK
        String message
        String status
        DateTime sentAt
        String response
    }

    Template {
        String id PK
        UUID owner_id FK
        String name
        String content
        DateTime createdAt
        DateTime updatedAt
    }

    WebhookEvent {
        UUID id PK
        Json payload
        String status "pending, processed, error"
        DateTime created_at
    }
```

## 3. Data Ownership & Tenant Isolation
The architecture employs a strict multi-tenant design where core models include an `owner_id` mapped to Supabase `auth.users(id)`.

> [!CAUTION]
> **Pending Row-Level Security (RLS)**: While the `owner_id` foreign keys exist, strict Supabase RLS policies are pending (Phase E). Prisma application logic currently enforces isolation, but RLS is required as a defense-in-depth measure.

## 4. Query Patterns & Indexes

### Current Indexes
- `CampaignStep`: `@@unique([campaignId, stepNumber])`, `@@index([campaignId])`, `@@index([owner_id])`
- `Lead`: `@@unique([campaignId, phoneNumber])`, `@@index([campaignId, status])`, `@@index([owner_id])`
- `MessageLog`: `@@index([leadId])`, `@@index([owner_id])`
- `Template`: `@@index([owner_id])`

### Missing Indexes / Performance Risks
> [!CAUTION]
> **Performance Bottleneck**: `Lead.phoneNumber` is not indexed by itself. If the application ever needs to search for a lead by phone number globally (e.g., handling incoming Webhook replies from WhatsApp), it will result in a full table scan.
> 
> **Recommendation**: Add `@@index([phoneNumber])` to the `Lead` model to optimize incoming message webhook processing.

## 5. Schema Quality & Technical Debt
- **Normalization**: Generally well-normalized.
- **Enums vs Strings**: `status` fields on `Campaign`, `Lead`, and `MessageLog` are typed as generic `String`s. 
  - *Risk*: Prone to typos in the codebase.
  - *Recommendation*: Use native PostgreSQL Enums (e.g., `enum CampaignStatus { DRAFT, ACTIVE, PAUSED, COMPLETED }`).
- **Soft Deletes**: There is NO soft delete strategy (e.g., `deletedAt DateTime?`). Records are hard-deleted (`onDelete: Cascade` is heavily used). This violates enterprise audit requirements.
