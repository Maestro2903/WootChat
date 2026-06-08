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
 * Uses a single SQL aggregation query instead of fetching all leads into JS memory.
 */
export async function getCampaigns(ownerId: string) {
  const supabase = getSupabaseAdmin()!;

  const { data: campaigns, error: campaignsError } = await supabase
    .from('campaigns')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });

  if (campaignsError) throw campaignsError;
  if (!campaigns || campaigns.length === 0) return [];

  const campaignIds = campaigns.map((c: any) => c.id);

  const { data: statsRows, error: statsError } = await supabase
    .rpc('get_campaign_lead_stats', { p_campaign_ids: campaignIds });

  const statsMap = new Map<string, any>();
  if (!statsError && statsRows) {
    for (const row of statsRows) {
      statsMap.set(row.campaign_id, {
        total:   Number(row.total)   || 0,
        pending: Number(row.pending) || 0,
        queued:  Number(row.queued)  || 0,
        sent:    Number(row.sent)    || 0,
        failed:  Number(row.failed)  || 0,
        replied: Number(row.replied) || 0,
      });
    }
  }

  return campaigns.map((campaign: any) => {
    const leadStats = statsMap.get(campaign.id) ?? {
      total: 0, pending: 0, queued: 0, sent: 0, failed: 0, replied: 0,
    };
    return { ...toCamelCase(campaign), leadStats };
  });
}

/**
 * Get a single campaign with lead details and steps.
 * Runs the three sub-queries in parallel to eliminate sequential waterfall.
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

  const [leadsResult, statsResult, stepsResult] = await Promise.all([
    supabase
      .from('leads')
      .select('*')
      .eq('campaign_id', id)
      .order('created_at', { ascending: true })
      .limit(100),
    supabase
      .rpc('get_campaign_lead_stats', { p_campaign_ids: [id] }),
    supabase
      .from('campaign_steps')
      .select('*')
      .eq('campaign_id', id)
      .order('step_number', { ascending: true }),
  ]);

  const statsRow = statsResult.data?.[0];
  const leadStats = {
    total:   Number(statsRow?.total)   || 0,
    pending: Number(statsRow?.pending) || 0,
    queued:  Number(statsRow?.queued)  || 0,
    sent:    Number(statsRow?.sent)    || 0,
    failed:  Number(statsRow?.failed)  || 0,
    replied: Number(statsRow?.replied) || 0,
  };

  return {
    ...toCamelCase(campaign),
    leads: leadsResult.data ? toCamelCase(leadsResult.data) : [],
    steps: stepsResult.data ? toCamelCase(stepsResult.data) : [],
    leadStats,
  };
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

  // Verify user has a connected WhatsApp instance
  const { data: instance, error: instanceError } = await supabase
    .from('whatsapp_instances')
    .select('status')
    .eq('user_id', ownerId)
    .maybeSingle();

  if (instanceError || !instance || instance.status !== 'connected') {
    throw createError("You must connect a WhatsApp number under 'Connections' and ensure it is fully linked before launching a campaign.", 400);
  }

  // Fetch User Settings
  const { data: settings } = await supabase
    .from('user_settings')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  const userSettings = settings || {
    max_daily_sends: 500,
    min_send_delay: 30,
    max_send_delay: 60,
    macro_cooldown_enabled: true,
    macro_cooldown_messages: 20,
    macro_cooldown_delay_min: 10,
  };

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
  const minDelay = userSettings.min_send_delay;
  const maxDelay = userSettings.max_send_delay;
  const dailyLimit = userSettings.max_daily_sends;

  const existingJobs = await messageQueue.getJobs(['waiting', 'delayed']);
  const existingJobIds = new Set(existingJobs.filter(Boolean).map((j: any) => j.id));

  const jobsToAdd: { name: string; data: SendMessageJobData; opts: { delay: number; jobId: string } }[] = [];
  const leadIdsToQueue: string[] = [];

  for (let i = 0; i < leads.length; i++) {
    const lead = leads[i];

    const messageDelay = randomBetween(minDelay, maxDelay) * 1000;
    cumulativeDelay += messageDelay;

    if (userSettings.macro_cooldown_enabled && i > 0 && i % userSettings.macro_cooldown_messages === 0) {
      const cooldownMs = userSettings.macro_cooldown_delay_min * 60 * 1000;
      cumulativeDelay += cooldownMs;
    }

    const jobId = `campaign-${campaign.id}-lead-${lead.id}-step-0`;

    if (existingJobIds.has(jobId)) {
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
      dailyLimit,
      minDelay,
      maxDelay,
      stepNumber: 0,
      stepId: step0Id,
    };

    jobsToAdd.push({ name: `send-${lead.id}`, data: jobData, opts: { delay: cumulativeDelay, jobId } });
    leadIdsToQueue.push(lead.id);
  }

  await Promise.all(jobsToAdd.map(({ name, data, opts }) => messageQueue.add(name, data, opts)));

  if (leadIdsToQueue.length > 0) {
    await supabase.from('leads').update({ status: 'queued' }).in('id', leadIdsToQueue);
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
    if (!job) continue; // BullMQ v5 may return undefined slots in the array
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
    if (!job) continue; // BullMQ v5 may return undefined slots in the array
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
