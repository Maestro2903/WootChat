# Database Architecture & ER Diagrams

## 1. Executive Overview
The database architecture uses PostgreSQL with Prisma ORM. Currently, the schema is relatively small, focusing heavily on campaign management, lead tracking, and message logging.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    Campaign ||--o{ CampaignStep : has
    Campaign ||--o{ Lead : contains
    Lead ||--o{ MessageLog : tracks
    
    Campaign {
        String id PK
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
        String message
        String status
        DateTime sentAt
        String response
    }

    Template {
        String id PK
        String name
        String content
        DateTime createdAt
        DateTime updatedAt
    }
```

## 3. Data Ownership & Tenant Isolation
> [!WARNING]
> **Missing Multi-tenant Architecture**: There is currently NO `userId` or `organizationId` on any of these models. This means the system is currently a **single-tenant** application. If multiple users sign up, they will all see each other's campaigns and leads. This is a critical security and privacy flaw for a SaaS platform.

## 4. Query Patterns & Indexes

### Current Indexes
- `CampaignStep`: `@@unique([campaignId, stepNumber])` and `@@index([campaignId])`
- `Lead`: `@@unique([campaignId, phoneNumber])` and `@@index([campaignId, status])`
- `MessageLog`: `@@index([leadId])`

### Missing Indexes / Performance Risks
> [!CAUTION]
> **Performance Bottleneck**: `Lead.phoneNumber` is not indexed by itself. If the application ever needs to search for a lead by phone number globally (e.g., handling incoming Webhook replies from WhatsApp), it will result in a full table scan.
> 
> **Recommendation**: Add `@@index([phoneNumber])` to the `Lead` model to optimize incoming message webhook processing.

## 5. Schema Quality & Technical Debt
- **Normalization**: Generally well-normalized. The one exception is `messageTemplate` on both `Campaign` and `CampaignStep`. It seems `Campaign` has a default message, but `CampaignStep` is used for sequences. This could lead to logic fragmentation.
- **Enums vs Strings**: `status` fields on `Campaign`, `Lead`, and `MessageLog` are typed as generic `String`s. 
  - *Risk*: Prone to typos in the codebase.
  - *Recommendation*: Use native PostgreSQL Enums (e.g., `enum CampaignStatus { DRAFT, ACTIVE, PAUSED, COMPLETED }`).
- **Soft Deletes**: There is NO soft delete strategy (e.g., `deletedAt DateTime?`). Records are hard-deleted (`onDelete: Cascade` is heavily used). This violates enterprise audit requirements.
- **Audit Systems**: Missing entirely. No `createdBy` or `updatedBy` tracking.

## 6. Migration Quality
The database uses `prisma migrate`. However, the lack of a proper user or workspace hierarchy indicates that any future SaaS migration will require a massive refactoring of existing data to map them to organizations.
