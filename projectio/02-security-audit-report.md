# Security Audit Report

## 1. Executive Summary
The platform currently operates as an internal, unprotected tool. It has **CRITICAL** security flaws that make it completely unfit for public deployment or multi-tenant SaaS usage. The complete absence of authentication, authorization, and tenant isolation means anyone with access to the API URL can read, manipulate, or destroy all campaigns and leads.

## 2. Authentication & Authorization Vulnerabilities

> [!CAUTION]
> **Severity:** CRITICAL
> **Missing Authentication System:** There is absolutely no authentication system (JWT, session cookies, OAuth) implemented in either the Next.js frontend or the Express backend.
> **Exploitation:** Any external user who discovers the API URL (`/api/campaigns`, `/api/leads`) can query, modify, or delete any data.
> **Remediation:** Implement NextAuth.js on the frontend, and standard Bearer token/JWT middleware on the backend.

> [!CAUTION]
> **Severity:** CRITICAL
> **Missing Tenant Isolation:** The database (`schema.prisma`) lacks a `userId` or `organizationId` on models (`Campaign`, `Lead`, `MessageLog`).
> **Exploitation:** Even if auth is added, users would be able to see and modify each other's campaigns.
> **Remediation:** Add `organizationId` to all models and enforce row-level security or strict application-level query scoping.

## 3. Webhook & Inbound API Risks

> [!WARNING]
> **Severity:** HIGH
> **Unverified Webhooks (Spoofing):** `webhookController.ts` receives inbound `messages.upsert` events from Evolution API but does NOT verify the origin or signature of the payload.
> **Exploitation:** An attacker can POST crafted JSON payloads to `/api/webhook` with arbitrary phone numbers, tricking the system into marking valid leads as `replied`, thus sabotaging active marketing campaigns.
> **Remediation:** Configure Evolution API to send a secret header or webhook signature, and validate it in the Express controller before processing.

## 4. Input Validation & Injection Risks

> [!WARNING]
> **Severity:** HIGH
> **Missing API Validation:** Express routes do not use Zod, Joi, or express-validator. Payloads are passed directly to Prisma ORM.
> **Exploitation:** Attackers can send malformed JSON arrays or unexpected types, potentially causing the Node.js process to crash (DoS) or exploiting deep object assignments.
> **Remediation:** Add a validation middleware layer (e.g., Zod) to all Express routes.

## 5. File Upload Vulnerabilities

> [!WARNING]
> **Severity:** HIGH
> **Unrestricted File Uploads:** The system allows media uploads. Without strict MIME-type validation, file size limits, and sanitization of file extensions, attackers can upload executable scripts.
> **Exploitation:** A reverse shell or malware could be uploaded to the `/uploads` directory. If the server is misconfigured to execute them, it leads to Remote Code Execution (RCE).
> **Remediation:** Use strict file extension whitelisting in Multer, enforce max file size (e.g., 5MB), and serve files securely without execution privileges.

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
