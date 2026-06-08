import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Queue } from 'bullmq';
import { getQueueStats, getFailedJobs, retryJob } from '@outreach/core/src/queueService';

const connection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  username: process.env.REDIS_USERNAME || 'default',
  password: process.env.REDIS_PASSWORD,
  tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
};

describe('Queue Service', () => {
  // Use a dedicated test queue so we don't fight the production worker
  // (which may be running in another vitest worker via the messageProcessor.test.ts import).
  const testQueue = new Queue('queue-test-isolated', { connection });

  beforeAll(async () => {
    // Clean up any existing test jobs
    const jobs = await testQueue.getJobs(['waiting', 'delayed', 'failed', 'completed']);
    for (const job of jobs) {
      if (job.id?.startsWith('test-')) await job.remove().catch(() => {});
    }
  });

  afterAll(async () => {
    const jobs = await testQueue.getJobs(['waiting', 'delayed', 'failed', 'completed']);
    for (const job of jobs) {
      if (job.id?.startsWith('test-')) await job.remove().catch(() => {});
    }
    await testQueue.close();
  });

  it('getQueueStats returns valid stats object', async () => {
    const stats = await getQueueStats();
    expect(stats).toHaveProperty('waiting');
    expect(stats).toHaveProperty('active');
    expect(stats).toHaveProperty('completed');
    expect(stats).toHaveProperty('failed');
    expect(stats).toHaveProperty('delayed');
    expect(stats).toHaveProperty('paused');
    expect(typeof stats.waiting).toBe('number');
    expect(typeof stats.active).toBe('number');
  });

  it('getFailedJobs returns array', async () => {
    const jobs = await getFailedJobs();
    expect(Array.isArray(jobs)).toBe(true);
  });

  it('can add and retrieve a test job', async () => {
    const jobId = `test-queue-${Date.now()}`;
    const job = await testQueue.add('test-job', { testPayload: true }, { jobId });
    expect(job).not.toBeNull();
    expect(job!.id).toBe(jobId);

    const retrieved = await testQueue.getJob(jobId);
    expect(retrieved).not.toBeNull();
    expect(retrieved!.data.testPayload).toBe(true);

    await retrieved!.remove();
  });
});
