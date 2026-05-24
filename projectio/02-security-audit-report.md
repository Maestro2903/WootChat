# Security Audit Report

## 1. Executive Summary
The platform has undergone significant security improvements, transitioning from an unprotected internal tool to a multi-tenant ready architecture backed by Supabase. Authentication and tenant isolation have been established, making it suitable for broader deployment, though some risks such as Row-Level Security (RLS) enforcement and webhook validation remain pending.

## 2. Authentication & Authorization Vulnerabilities

> [!CAUTION]
> **Severity:** HIGH
> **Pending RLS Enforcement:** While the database schema now includes `owner_id` for tenant isolation, strict Row-Level Security (RLS) policies are currently open (Phase E is pending). 
> **Exploitation:** If an attacker compromises the backend service or if Prisma query logic fails to append `owner_id` filters, data bleed between tenants is still technically possible at the database layer.
> **Remediation:** Finalize and enforce strict RLS policies on all tables so that the database drops unauthorized requests regardless of the backend logic.

*(Note: The previous critical missing authentication system has been resolved by implementing Supabase Auth with JWT middleware on the Express backend).*

## 3. Webhook & Inbound API Risks

> [!WARNING]
> **Severity:** HIGH
> **Unverified Webhooks (Spoofing):** `webhookController.ts` receives inbound `messages.upsert` events from Evolution API but does NOT verify the origin or signature of the payload.
> **Exploitation:** An attacker can POST crafted JSON payloads to `/api/webhook` with arbitrary phone numbers, tricking the system into marking valid leads as `replied`, thus sabotaging active marketing campaigns.
> **Remediation:** Configure Evolution API to send a secret header or webhook signature, and validate it in the Express controller before processing. (Note: Webhooks are now logged to `webhook_events`, aiding in auditing, but spoofing is still possible).

## 4. Input Validation & Injection Risks

> [!WARNING]
> **Severity:** HIGH
> **Missing API Validation:** Express routes do not use Zod, Joi, or express-validator. Payloads are passed directly to Prisma ORM.
> **Exploitation:** Attackers can send malformed JSON arrays or unexpected types, potentially causing the Node.js process to crash (DoS) or exploiting deep object assignments.
> **Remediation:** Add a validation middleware layer (e.g., Zod) to all Express routes.

## 5. File Upload Vulnerabilities

> [!WARNING]
> **Severity:** MEDIUM
> **Unrestricted Local File Uploads (Legacy):** The system previously allowed media uploads locally. We are migrating to Supabase Storage (Phase C). Once fully wired, this risk is mitigated.
> **Exploitation:** A reverse shell or malware could be uploaded to the local `/uploads` directory if the legacy adapter is still exposed.
> **Remediation:** Complete Phase C by updating `apps/backend/src/middleware/upload.ts` to strictly use the Supabase Storage SDK, and disable local disk uploads entirely.

## 6. Rate Limiting & DoS Risks

> [!TIP]
> **Severity:** MEDIUM
> **No Rate Limiting:** The API lacks `express-rate-limit`. 
> **Exploitation:** Malicious actors or runaway scripts can spam `/api/campaigns/{id}/start` or `/api/leads`, overwhelming the BullMQ instance and Redis memory limit.
> **Remediation:** Implement IP-based rate limiting on the backend API.

## 7. Secrets Management

> [!IMPORTANT]
> **Severity:** HIGH
> **Evolution API Key Exposure:** The `EVOLUTION_API_KEY` is used in plaintext in environment variables but might be accidentally logged or exposed if error handling isn't strict. 
> **Remediation:** Ensure no `console.log` or API error response ever leaks process.env variables. Use a secrets manager in production.
