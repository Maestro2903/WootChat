import dotenv from 'dotenv';
import path from 'path';
import { Worker, QueueEvents } from 'bullmq';
import IORedis from 'ioredis';
import { processMessage } from './processor';
import { checkDatabaseConnection } from './database';

// Load environment from project root
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

// Wait for database connection before proceeding
checkDatabaseConnection().catch(err => {
  console.error('Fatal: Database connection failed during worker startup');
  process.exit(1);
});

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const REDIS_USERNAME = process.env.REDIS_USERNAME;
const REDIS_PASSWORD = process.env.REDIS_PASSWORD;
const QUEUE_NAME = 'message-sending';

// ──────────────────────────────────────────
// Redis Connection
// ──────────────────────────────────────────

const connection = new IORedis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  username: REDIS_USERNAME,
  password: REDIS_PASSWORD,
  maxRetriesPerRequest: null,
});

connection.on('connect', () => {
  console.log('✅ Worker Redis connected');
});

connection.on('error', (err) => {
  console.error('❌ Worker Redis error:', err.message);
});

// ──────────────────────────────────────────
// BullMQ Worker
// ──────────────────────────────────────────

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    await processMessage(job);
  },
  {
    connection,
    concurrency: 1, // Process one message at a time for safety
    limiter: {
      max: 1,
      duration: 5000, // At most 1 job every 5 seconds (additional safety)
    },
  }
);

// ──────────────────────────────────────────
// Event Listeners
// ──────────────────────────────────────────

worker.on('completed', (job) => {
  console.log(`✅ Job ${job.id} completed successfully`);
});

worker.on('failed', (job, err) => {
  console.error(`❌ Job ${job?.id} failed: ${err.message}`);
  if (job && job.attemptsMade < (job.opts.attempts || 3)) {
    console.log(`🔄 Will retry (attempt ${job.attemptsMade + 1}/${job.opts.attempts || 3})`);
  }
});

worker.on('error', (err) => {
  console.error('❌ Worker error:', err.message);
});

worker.on('active', (job) => {
  console.log(`⚡ Job ${job.id} is now active`);
});

worker.on('stalled', (jobId) => {
  console.warn(`⚠️  Job ${jobId} has stalled`);
});

// ──────────────────────────────────────────
// Queue Events (for monitoring)
// ──────────────────────────────────────────

const queueEvents = new QueueEvents(QUEUE_NAME, { connection: connection.duplicate() });

queueEvents.on('waiting', ({ jobId }) => {
  console.log(`⏳ Job ${jobId} is waiting`);
});

queueEvents.on('delayed', ({ jobId, delay }) => {
  console.log(`⏰ Job ${jobId} delayed by ${Math.round(delay / 1000)}s`);
});

// ──────────────────────────────────────────
// Graceful Shutdown
// ──────────────────────────────────────────

async function shutdown() {
  console.log('\n🔄 Shutting down worker gracefully...');
  await worker.close();
  await queueEvents.close();
  await connection.quit();
  console.log('👋 Worker shutdown complete');
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

console.log(`
╔══════════════════════════════════════════╗
║  WhatsApp Message Worker                 ║
║  Queue: ${QUEUE_NAME}              ║
║  Concurrency: 1                          ║
║  Redis: ${REDIS_HOST}:${REDIS_PORT}                ║
╚══════════════════════════════════════════╝
`);
