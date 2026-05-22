# Scalability Report

## 1. Current Limitations
The architecture is fundamentally bottlenecked by the `message-worker` and the Evolution API connection. The worker enforces a concurrency of `1` globally, meaning messages are processed strictly sequentially.

## 2. Scalability Milestones

### At 1,000 Users (SaaS Mode)
- **Database:** PostgreSQL will handle 1k concurrent users easily, provided proper indexing on `(campaignId, status)` and `phoneNumber`.
- **Worker & Queue:** With 1,000 users running campaigns, a concurrency of `1` is disastrous. If each user queues 100 messages, the 100,000th message will take weeks to send.
- **WhatsApp Engine:** A single Evolution API instance connected to a single WhatsApp session cannot send messages on behalf of 1,000 different businesses. Evolution API supports multi-instance, but the backend currently hardcodes `EVOLUTION_INSTANCE_NAME`.

### At 10,000 Users
- **Redis Contention:** BullMQ relies on Redis for delayed jobs. If 10,000 users queue campaigns spanning several days, Redis memory will saturate.
- **DB Contention:** Webhook ingestion will cause massive DB row-locking on the `Lead` table if thousands of replies arrive simultaneously.

### At 100,000+ Users
- **Websocket Scaling:** Evolution API webhooks and server load will necessitate Kubernetes, horizontal pod autoscaling, and a messaging broker stronger than Redis for event bus (e.g., Apache Kafka).
- **PostgreSQL:** Will require PgBouncer for connection pooling and read replicas for dashboard analytics.

## 3. Scaling Roadmap

### Immediate Fixes
1. **Dynamic Instances:** Refactor `processor.ts` to accept `instanceName` dynamically from the `Campaign` or `User` model rather than `process.env.EVOLUTION_INSTANCE_NAME`.
2. **Horizontal Worker Scaling:** Allow spawning multiple `message-worker` processes, but configure rate-limiting per *WhatsApp Instance* rather than globally across the worker pool.

### Medium-term Infrastructure
1. **Redis Cluster:** Migrate from a single Redis node to a Redis cluster to handle BullMQ load.
2. **Webhook Queueing:** Instead of processing webhooks synchronously in `webhookController.ts`, push incoming webhooks to an `inbound-queue` and acknowledge them immediately. A separate worker can process the DB updates to prevent dropping HTTP requests from Evolution API during traffic spikes.

### Long-term Architecture
1. **Sharded WhatsApp Infrastructure:** Deploy a Kubernetes operator to automatically spin up isolated Evolution API pods per tenant.
2. **Database Partitioning:** Partition the `MessageLog` and `Lead` tables by tenant/organization to maintain query speed.
