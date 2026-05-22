import { prisma } from '../config/database';
import { messageQueue } from '../config/queue';
import { createError } from '../middleware/errorHandler';
import type { SendMessageJobData } from '@outreach/shared';

/**
 * Create a new campaign.
 */
export async function createCampaign(data: {
  name: string;
  messageTemplate: string;
  mediaUrl?: string;
  mediaType?: string;
  dailyLimit?: number;
  minDelay?: number;
  maxDelay?: number;
}) {
  return prisma.campaign.create({
    data: {
      name: data.name,
      messageTemplate: data.messageTemplate,
      mediaUrl: data.mediaUrl || null,
      mediaType: data.mediaType || null,
      dailyLimit: data.dailyLimit || 30,
      minDelay: data.minDelay || 45,
      maxDelay: data.maxDelay || 180,
    },
  });
}

/**
 * Get all campaigns with aggregated lead status counts.
 */
export async function getCampaigns() {
  const campaigns = await prisma.campaign.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: {
        select: { leads: true },
      },
    },
  });

  // Get status counts for each campaign
  const campaignsWithStats = await Promise.all(
    campaigns.map(async (campaign) => {
      const statusCounts = await prisma.lead.groupBy({
        by: ['status'],
        where: { campaignId: campaign.id },
        _count: { status: true },
      });

      const leadStats = {
        total: campaign._count.leads,
        pending: 0,
        queued: 0,
        sent: 0,
        failed: 0,
        replied: 0,
      };

      statusCounts.forEach((sc) => {
        const key = sc.status as keyof typeof leadStats;
        if (key in leadStats) {
          leadStats[key] = sc._count.status;
        }
      });

      return { ...campaign, leadStats };
    })
  );

  return campaignsWithStats;
}

/**
 * Get a single campaign with lead details and steps.
 */
export async function getCampaignById(id: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id },
    include: {
      leads: {
        orderBy: { createdAt: 'asc' },
        take: 100,
      },
      _count: {
        select: { leads: true },
      },
    },
  });

  if (!campaign) {
    throw createError('Campaign not found', 404);
  }

  // Fetch steps separately so the API still works before the migration runs
  // (prisma will throw if campaign_steps table doesn't exist yet)
  let steps: unknown[] = [];
  try {
    // @ts-ignore — campaignStep may not exist in the generated client yet
    steps = await (prisma as any).campaignStep.findMany({
      where: { campaignId: id },
      orderBy: { stepNumber: 'asc' },
    });
  } catch {
    // Table not yet migrated — fall back to empty array
  }

  // Get status counts
  const statusCounts = await prisma.lead.groupBy({
    by: ['status'],
    where: { campaignId: id },
    _count: { status: true },
  });

  const leadStats = {
    total: campaign._count.leads,
    pending: 0,
    queued: 0,
    sent: 0,
    failed: 0,
    replied: 0,
  };

  statusCounts.forEach((sc) => {
    const key = sc.status as keyof typeof leadStats;
    if (key in leadStats) {
      leadStats[key] = sc._count.status;
    }
  });

  return { ...campaign, steps, leadStats };
}

/**
 * Update campaign fields (template, settings, media).
 */
export async function updateCampaign(id: string, data: {
  name?: string;
  messageTemplate?: string;
  mediaUrl?: string | null;
  mediaType?: string | null;
  dailyLimit?: number;
  minDelay?: number;
  maxDelay?: number;
}) {
  const campaign = await prisma.campaign.findUnique({ where: { id } });

  if (!campaign) {
    throw createError('Campaign not found', 404);
  }

  return prisma.campaign.update({
    where: { id },
    data,
  });
}

/**
 * Start a campaign — update status and enqueue all pending leads.
 * If CampaignSteps exist, uses step 0 as the initial message.
 * Falls back to Campaign.messageTemplate for legacy campaigns with no steps.
 */
export async function startCampaign(id: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id },
    include: {
      leads: {
        where: { status: 'pending' },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!campaign) {
    throw createError('Campaign not found', 404);
  }

  if (campaign.status === 'running') {
    throw createError('Campaign is already running', 400);
  }

  if (campaign.leads.length === 0) {
    throw createError('No pending leads to send', 400);
  }

  // Fetch steps separately — graceful fallback if migration not yet run
  let steps: Array<{ stepNumber: number; messageTemplate: string; mediaUrl: string | null; mediaType: string | null; delayHours: number }> = [];
  try {
    // @ts-ignore — campaignStep may not exist in the generated client yet
    steps = await (prisma as any).campaignStep.findMany({
      where: { campaignId: id },
      orderBy: { stepNumber: 'asc' },
    });
  } catch {
    // Table not yet migrated — fall back to empty array
  }

  // Resolve initial message: prefer step 0, fall back to Campaign.messageTemplate
  const step0 = steps.find((s) => s.stepNumber === 0);
  const initialTemplate = step0?.messageTemplate ?? campaign.messageTemplate;
  const initialMediaUrl = step0?.mediaUrl ?? campaign.mediaUrl;
  const initialMediaType = step0?.mediaType ?? campaign.mediaType;

  // Update campaign status
  await prisma.campaign.update({
    where: { id },
    data: { status: 'running' },
  });

  // Enqueue each lead with staggered delays
  let cumulativeDelay = 0;
  const { minDelay, maxDelay } = campaign;

  for (let i = 0; i < campaign.leads.length; i++) {
    const lead = campaign.leads[i];

    // Random delay between messages
    const messageDelay = randomBetween(minDelay, maxDelay) * 1000;
    cumulativeDelay += messageDelay;

    // Add cooldown every 15-20 messages
    const cooldownInterval = randomBetween(15, 20);
    if (i > 0 && i % cooldownInterval === 0) {
      const cooldownMs = randomBetween(10, 20) * 60 * 1000; // 10-20 minutes
      cumulativeDelay += cooldownMs;
    }

    const jobData: SendMessageJobData = {
      leadId: lead.id,
      campaignId: campaign.id,
      businessName: lead.businessName,
      phoneNumber: lead.phoneNumber,
      messageTemplate: initialTemplate,
      mediaUrl: initialMediaUrl,
      mediaType: initialMediaType,
      dailyLimit: campaign.dailyLimit,
      minDelay: campaign.minDelay,
      maxDelay: campaign.maxDelay,
      stepNumber: 0,
    };

    await messageQueue.add(`send-${lead.id}`, jobData, {
      delay: cumulativeDelay,
      jobId: `campaign-${campaign.id}-lead-${lead.id}-step-0`,
    });

    // Update lead status to queued
    await prisma.lead.update({
      where: { id: lead.id },
      data: { status: 'queued' },
    });
  }

  return {
    campaignId: id,
    enqueuedCount: campaign.leads.length,
    estimatedDurationMs: cumulativeDelay,
  };
}

/**
 * Pause a campaign.
 */
export async function pauseCampaign(id: string) {
  const campaign = await prisma.campaign.findUnique({ where: { id } });

  if (!campaign) {
    throw createError('Campaign not found', 404);
  }

  if (campaign.status !== 'running') {
    throw createError('Campaign is not running', 400);
  }

  await prisma.campaign.update({
    where: { id },
    data: { status: 'paused' },
  });

  // Pause the queue processing
  await messageQueue.pause();

  return { campaignId: id, status: 'paused' };
}

/**
 * Resume a campaign.
 */
export async function resumeCampaign(id: string) {
  const campaign = await prisma.campaign.findUnique({ where: { id } });

  if (!campaign) {
    throw createError('Campaign not found', 404);
  }

  if (campaign.status !== 'paused') {
    throw createError('Campaign is not paused', 400);
  }

  await prisma.campaign.update({
    where: { id },
    data: { status: 'running' },
  });

  // Resume the queue
  await messageQueue.resume();
  
  // Forcefully remove the global pause flag in case BullMQ v5 ignores it
  try {
    const client = await messageQueue.client;
    await client.hdel(messageQueue.keys.meta, 'paused');
  } catch (err) {
    console.error('Failed to forcefully clear pause flag:', err);
  }

  // Add a dummy job to wake up the worker
  // This is required in BullMQ when unpausing, as the worker might be asleep
  await messageQueue.add('wakeup', { campaignId: id, dummy: true }, {
    jobId: `wakeup-${id}-${Date.now()}`,
    removeOnComplete: true,
  });

  return { campaignId: id, status: 'running' };
}

/**
 * Reset a campaign.
 * Clears queue, resets lead status/counters, and moves campaign to draft.
 */
export async function resetCampaign(id: string) {
  const campaign = await prisma.campaign.findUnique({ where: { id } });

  if (!campaign) {
    throw createError('Campaign not found', 404);
  }

  // Remove all queued jobs for this campaign
  const jobs = await messageQueue.getJobs(['waiting', 'delayed']);
  for (const job of jobs) {
    if (job.data?.campaignId === id) {
      await job.remove();
    }
  }

  // Reset leads
  await prisma.lead.updateMany({
    where: { campaignId: id },
    data: {
      status: 'pending',
      lastSentAt: null,
      errorMessage: null,
      currentStepNumber: 0,
    },
  });

  // Delete message logs for this campaign to fully wipe execution history
  await prisma.messageLog.deleteMany({
    where: {
      lead: {
        campaignId: id,
      },
    },
  });

  // Update campaign status
  await prisma.campaign.update({
    where: { id },
    data: { status: 'draft' },
  });

  // If messageQueue was paused globally and this was the only running/paused campaign, 
  // you might optionally resume the queue, but since the queue is shared, 
  // we will just resume the queue safely in case it got stuck paused
  // though if other campaigns are paused, we shouldn't.
  // We will leave queue state alone for now as requested.

  return { campaignId: id, status: 'draft', reset: true };
}

/**
 * Delete a campaign and all associated data.
 */
export async function deleteCampaign(id: string) {
  const campaign = await prisma.campaign.findUnique({ where: { id } });

  if (!campaign) {
    throw createError('Campaign not found', 404);
  }

  // Remove all queued jobs for this campaign
  const jobs = await messageQueue.getJobs(['waiting', 'delayed']);
  for (const job of jobs) {
    if (job.data?.campaignId === id) {
      await job.remove();
    }
  }

  // Cascade delete handles leads and message_logs
  await prisma.campaign.delete({ where: { id } });

  return { campaignId: id, deleted: true };
}

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
