import { messageQueue } from '../config/queue';
import type { QueueStats } from '@outreach/shared';

/**
 * Get comprehensive queue statistics.
 */
export async function getQueueStats(): Promise<QueueStats> {
  const [waiting, active, completed, failed, delayed, isPaused] = await Promise.all([
    messageQueue.getWaitingCount(),
    messageQueue.getActiveCount(),
    messageQueue.getCompletedCount(),
    messageQueue.getFailedCount(),
    messageQueue.getDelayedCount(),
    messageQueue.isPaused(),
  ]);

  return { waiting, active, completed, failed, delayed, paused: isPaused ? 1 : 0 };
}

/**
 * Pause the message queue.
 */
export async function pauseQueue(): Promise<void> {
  await messageQueue.pause();
}

/**
 * Resume the message queue.
 */
export async function resumeQueue(): Promise<void> {
  await messageQueue.resume();
}

/**
 * Get failed jobs with details.
 */
export async function getFailedJobs(start: number = 0, end: number = 20) {
  const jobs = await messageQueue.getFailed(start, end);
  return jobs.map((job) => ({
    id: job.id,
    name: job.name,
    data: job.data,
    failedReason: job.failedReason,
    attemptsMade: job.attemptsMade,
    timestamp: job.timestamp,
  }));
}

/**
 * Retry a specific failed job.
 */
export async function retryJob(jobId: string): Promise<void> {
  const job = await messageQueue.getJob(jobId);
  if (job) {
    await job.retry();
  }
}
