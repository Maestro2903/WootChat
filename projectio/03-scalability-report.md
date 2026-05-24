# Scalability Report

## 1. Current Limitations
The architecture is fundamentally bottlenecked by the `message-worker` and the Evolution API connection. The worker enforces a concurrency of `1` globally, meaning messages are processed strictly sequentially. However, recent infrastructure upgrades (Supabase Cloud PostgreSQL and Connection Pooling) have lifted database bottlenecks.

## 2. Scalability Milestones

### At 1,000 Users (SaaS Mode)
- **Database:** Supabase Cloud PostgreSQL handles 1k concurrent users easily, utilizing the Transaction Mode (port 6543) via PgBouncer for workers.
- **Worker & Queue:** With 1,000 users running campaigns, a concurrency of `1` is disastrous. If each user queues 100 messages, the 100,000th message will take weeks to send.
- **WhatsApp Engine:** A single Evolution API instance connected to a single WhatsApp session cannot send messages on behalf of 1,000 different businesses. Evolution API supports multi-instance, but the backend currently hardcodes `EVOLUTION_INSTANCE_NAME`.

### At 10,000 Users
- **Redis Contention:** BullMQ relies on Redis for delayed jobs. If 10,000 users queue campaigns spanning several days, Redis memory will saturate.
- **DB Contention:** Webhook ingestion is currently buffered into a `webhook_events` table (Phase D Realtime integration), which mitigates some direct DB row-locking on the `Lead` table, but processing these events concurrently needs scale-out.

### At 100,000+ Users
- **Websocket Scaling:** Evolution API webhooks and server load will necessitate Kubernetes, horizontal pod autoscaling, and a messaging broker stronger than Redis for event bus (e.g., Apache Kafka).
- **PostgreSQL:** While Supabase provides read replicas natively, dashboard analytics will require utilizing them effectively to avoid main writer contention.

## 3. Scaling Roadmap

### Immediate Fixes
1. **Dynamic Instances:** Refactor `processor.ts` to accept `instanceName` dynamically from the `Campaign` or `User` (`owner_id`) model rather than `process.env.EVOLUTION_INSTANCE_NAME`.
2. **Horizontal Worker Scaling:** Allow spawning multiple `message-worker` processes, but configure rate-limiting per *WhatsApp Instance* rather than globally across the worker pool.

### Medium-term Infrastructure
1. **Redis Cluster:** Migrate from a single Redis node to a Redis cluster to handle BullMQ load.
2. **Webhook Pub/Sub:** Utilize Supabase Realtime to broadcast incoming `webhook_events` to decoupled workers that update the `Lead` status asynchronously, ensuring zero dropped HTTP requests.

### Long-term Architecture
1. **Sharded WhatsApp Infrastructure:** Deploy a Kubernetes operator to automatically spin up isolated Evolution API pods per tenant.
2. **Database Partitioning:** Partition the `MessageLog` and `Lead` tables by tenant (`owner_id`) to maintain query speed at scale.
