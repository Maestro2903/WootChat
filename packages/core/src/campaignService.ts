import { getSupabaseAdmin } from './config/supabase';
import { messageQueue } from './config/queue';
import { createError } from './middleware/errorHandler';
import { toCamelCase, toSnakeCase } from './utils/dbMapping';
import type { SendMessageJobData } from '@outreach/shared';

/**
 * Create a new campaign.
 */
export async function createCampaign(ownerId: string, data: {
  name: string;
  messageTemplate: string;
  mediaUrl?: string;
  mediaType?: string;
  dailyLimit?: number;
  minDelay?: number;
  maxDelay?: number;
}) {
  const supabase = getSupabaseAdmin()!;
  const { data: campaign, error } = await supabase
    .from('campaigns')
    .insert(toSnakeCase({
      ownerId,
      name: data.name,
      messageTemplate: data.messageTemplate,
      mediaUrl: data.mediaUrl || null,
      mediaType: data.mediaType || null,
      dailyLimit: data.dailyLimit || 30,
      minDelay: data.minDelay || 45,
      maxDelay: data.maxDelay || 180,
    }))
    .select()
    .single();

  if (error) throw error;
  return toCamelCase(campaign);
}

/**
 * Get all campaigns with aggregated lead status counts.
 */
export async function getCampaigns(ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  
  // Fetch campaigns
  const { data: campaigns, error: campaignsError } = await supabase
    .from('campaigns')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });

  if (campaignsError) throw campaignsError;
  
  if (!campaigns || campaigns.length === 0) return [];

  const campaignIds = campaigns.map((c: any) => c.id);

  // Fetch all leads for these campaigns to aggregate stats
  const { data: leads, error: leadsError } = await supabase
    .from('leads')
    .select('campaign_id, status')
    .in('campaign_id', campaignIds);

  if (leadsError) throw leadsError;

  const campaignsWithStats = campaigns.map((campaign: any) => {
    const campaignLeads = leads.filter((l: any) => l.campaign_id === campaign.id);
    
    const leadStats = {
      total: campaignLeads.length,
      pending: 0,
      queued: 0,
      sent: 0,
      failed: 0,
      replied: 0,
    };

    campaignLeads.forEach((l: any) => {
      const status = l.status as keyof typeof leadStats;
      if (status in leadStats) {
        leadStats[status]++;
      }
    });

    return { ...toCamelCase(campaign), leadStats };
  });

  return campaignsWithStats;
}

/**
 * Get a single campaign with lead details and steps.
 */
export async function getCampaignById(id: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  
  const { data: campaign, error: campaignError } = await supabase
    .from('campaigns')
    .select('*')
    .eq('id', id)
    .eq('owner_id', ownerId)
    .single();

  if (campaignError || !campaign) throw createError('Campaign not found', 404);

  // Fetch leads
  const { data: leadsData, error: leadsError } = await supabase
    .from('leads')
    .select('*')
    .eq('campaign_id', id)
    .order('created_at', { ascending: true })
    .limit(100);

  // Fetch all statuses for stats
  const { data: allStatuses } = await supabase
    .from('leads')
    .select('status')
    .eq('campaign_id', id);

  const leadStats = {
    total: allStatuses ? allStatuses.length : 0,
    pending: 0,
    queued: 0,
    sent: 0,
    failed: 0,
    replied: 0,
  };

  if (allStatuses) {
    allStatuses.forEach((l: any) => {
      const status = l.status as keyof typeof leadStats;
      if (status in leadStats) leadStats[status]++;
    });
  }

  // Fetch steps
  const { data: stepsData } = await supabase
    .from('campaign_steps')
    .select('*')
    .eq('campaign_id', id)
    .order('step_number', { ascending: true });

  const result = {
    ...toCamelCase(campaign),
    leads: leadsData ? toCamelCase(leadsData) : [],
    steps: stepsData ? toCamelCase(stepsData) : [],
    leadStats,
  };

  return result;
}

/**
 * Update campaign fields.
 */
export async function updateCampaign(id: string, ownerId: string, data: any) {
  const supabase = getSupabaseAdmin()!;
  
  const { data: campaign, error: checkError } = await supabase
    .from('campaigns')
    .select('id')
    .eq('id', id)
    .eq('owner_id', ownerId)
    .single();

  if (checkError || !campaign) throw createError('Campaign not found', 404);

  const { data: updated, error } = await supabase
    .from('campaigns')
    .update(toSnakeCase(data))
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return toCamelCase(updated);
}

/**
 * Start a campaign — update status and enqueue all pending leads.
 */
export async function startCampaign(id: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  
  const { data: campaign, error: checkError } = await supabase
    .from('campaigns')
    .select('*')
    .eq('id', id)
    .eq('owner_id', ownerId)
    .single();

  if (checkError || !campaign) throw createError('Campaign not found', 404);
  if (campaign.status === 'running') throw createError('Campaign is already running', 400);

  const { data: leads } = await supabase
    .from('leads')
    .select('*')
    .eq('campaign_id', id)
    .eq('status', 'pending')
    .order('created_at', { ascending: true });

  if (!leads || leads.length === 0) throw createError('No pending leads to send', 400);

  const { data: steps } = await supabase
    .from('campaign_steps')
    .select('*')
    .eq('campaign_id', id)
    .order('step_number', { ascending: true });

  const step0 = steps?.find((s: any) => s.step_number === 0);
  const initialTemplate = step0?.message_template ?? campaign.message_template;
  const initialMediaUrl = step0?.media_url ?? campaign.media_url;
  const initialMediaType = step0?.media_type ?? campaign.media_type;
  const step0Id = step0?.id ?? undefined;

  await supabase.from('campaigns').update({ status: 'running' }).eq('id', id);

  let cumulativeDelay = 0;
  const { min_delay: minDelay, max_delay: maxDelay } = campaign;

  for (let i = 0; i < leads.length; i++) {
    const lead = leads[i];

    const messageDelay = randomBetween(minDelay, maxDelay) * 1000;
    cumulativeDelay += messageDelay;

    const cooldownInterval = randomBetween(15, 20);
    if (i > 0 && i % cooldownInterval === 0) {
      const cooldownMs = randomBetween(10, 20) * 60 * 1000;
      cumulativeDelay += cooldownMs;
    }

    const jobId = `campaign-${campaign.id}-lead-${lead.id}-step-0`;

    // Check if job already exists to prevent duplicate enqueuing
    const existingJob = await messageQueue.getJob(jobId);
    if (existingJob) {
      console.log(`[campaignService] Job ${jobId} already exists — skipping duplicate enqueue`);
      continue;
    }

    const jobData: SendMessageJobData = {
      leadId: lead.id,
      campaignId: campaign.id,
      ownerId,
      businessName: lead.business_name,
      phoneNumber: lead.phone_number,
      messageTemplate: initialTemplate,
      mediaUrl: initialMediaUrl,
      mediaType: initialMediaType,
      dailyLimit: campaign.daily_limit,
      minDelay: campaign.min_delay,
      maxDelay: campaign.max_delay,
      stepNumber: 0,
      stepId: step0Id,
    };

    await messageQueue.add(`send-${lead.id}`, jobData, {
      delay: cumulativeDelay,
      jobId,
    });

    await supabase.from('leads').update({ status: 'queued' }).eq('id', lead.id);
  }

  return {
    campaignId: id,
    enqueuedCount: leads.length,
    estimatedDurationMs: cumulativeDelay,
  };
}

/**
 * Pause a campaign.
 */
export async function pauseCampaign(id: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  
  const { data: campaign, error } = await supabase
    .from('campaigns')
    .select('status')
    .eq('id', id)
    .eq('owner_id', ownerId)
    .single();

  if (error || !campaign) throw createError('Campaign not found', 404);
  if (campaign.status !== 'running') throw createError('Campaign is not running', 400);

  // Only update the DB status. The processor checks campaign.status before each send,
  // so it will naturally stop sending. We do NOT globally pause the BullMQ queue
  // because that would freeze ALL campaigns, not just this one.
  await supabase.from('campaigns').update({ status: 'paused' }).eq('id', id);
  
  return { campaignId: id, status: 'paused' };
}

/**
 * Resume a campaign.
 */
export async function resumeCampaign(id: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  
  const { data: campaign, error } = await supabase
    .from('campaigns')
    .select('status')
    .eq('id', id)
    .eq('owner_id', ownerId)
    .single();

  if (error || !campaign) throw createError('Campaign not found', 404);
  if (campaign.status !== 'paused') throw createError('Campaign is not paused', 400);

  // Only update DB status. Queued/delayed jobs will naturally proceed because the
  // processor checks campaign.status and will no longer re-delay them.
  await supabase.from('campaigns').update({ status: 'running' }).eq('id', id);

  return { campaignId: id, status: 'running' };
}

/**
 * Reset a campaign.
 */
export async function resetCampaign(id: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  
  const { data: campaign, error } = await supabase
    .from('campaigns')
    .select('id')
    .eq('id', id)
    .eq('owner_id', ownerId)
    .single();

  if (error || !campaign) throw createError('Campaign not found', 404);

  const jobs = await messageQueue.getJobs(['waiting', 'delayed']);
  for (const job of jobs) {
    if (job.data?.campaignId === id) {
      await job.remove();
    }
  }

  await supabase.from('leads').update({
    status: 'pending',
    last_sent_at: null,
    last_message_at: null,
    error_message: null,
    current_step_number: 0,
    next_scheduled_at: null,
    completed_at: null,
    stopped_reason: null,
    replied_at: null,
  }).eq('campaign_id', id);

  // Delete message_logs for leads in this campaign
  const { data: leads } = await supabase.from('leads').select('id').eq('campaign_id', id);
  if (leads && leads.length > 0) {
    const leadIds = leads.map((l: any) => l.id);
    await supabase.from('message_logs').delete().in('lead_id', leadIds);
  }

  await supabase.from('campaigns').update({ status: 'draft' }).eq('id', id);

  return { campaignId: id, status: 'draft', reset: true };
}

/**
 * Delete a campaign and all associated data.
 */
export async function deleteCampaign(id: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  
  const { data: campaign, error } = await supabase
    .from('campaigns')
    .select('id')
    .eq('id', id)
    .eq('owner_id', ownerId)
    .single();

  if (error || !campaign) throw createError('Campaign not found', 404);

  const jobs = await messageQueue.getJobs(['waiting', 'delayed']);
  for (const job of jobs) {
    if (job.data?.campaignId === id) {
      await job.remove();
    }
  }

  await supabase.from('campaigns').delete().eq('id', id);

  return { campaignId: id, deleted: true };
}

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
