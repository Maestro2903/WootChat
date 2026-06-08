import { getSupabaseAdmin } from './config/supabase';
import { messageQueue } from './config/queue';
import type { QueueStats } from '@outreach/shared';
import { createError } from './middleware/errorHandler';


/**
 * Get comprehensive queue statistics.
 */
export async function getQueueStats(ownerId: string): Promise<QueueStats> {
  const counts = await messageQueue.getJobCounts(
    'waiting',
    'active',
    'delayed',
    'failed',
    'completed',
    'paused'
  );

  const supabase = getSupabaseAdmin()!;
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [{ count: tenantSent }, { count: tenantFailed }] = await Promise.all([
    supabase
      .from('message_logs')
      .select('id', { count: 'estimated', head: true })
      .eq('owner_id', ownerId)
      .eq('status', 'sent')
      .gte('sent_at', startOfDay.toISOString()),
    supabase
      .from('message_logs')
      .select('id', { count: 'estimated', head: true })
      .eq('owner_id', ownerId)
      .eq('status', 'failed'),
  ]);

  const isPaused = await messageQueue.isPaused();

  return {
    waiting: counts.waiting ?? 0,
    active: counts.active ?? 0,
    delayed: counts.delayed ?? 0,
    completed: tenantSent ?? 0,
    failed: tenantFailed ?? 0,
    paused: isPaused ? 1 : 0,
  };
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
export async function getFailedJobs(ownerId: string, start: number = 0, end: number = 100) {
  const jobs = await messageQueue.getFailed(start, end);
  return jobs
    .filter((job) => job.data?.ownerId === ownerId)
    .map((job) => ({
      id: job.id,
      name: job.name,
      data: job.data,
      failedReason: job.failedReason || "Unknown error",
      attemptsMade: job.attemptsMade || 0,
      timestamp: job.timestamp || Date.now(),
    }));
}


/**
 * Retry a specific failed job.
 */
export async function retryJob(ownerId: string, jobId: string): Promise<void> {
  const job = await messageQueue.getJob(jobId);
  if (!job) {
    throw createError('Job not found', 404);
  }
  if (job.data?.ownerId !== ownerId) {
    throw createError('Forbidden: You do not own this job', 403);
  }
  await job.retry();
}

