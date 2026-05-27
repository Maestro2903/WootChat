/**
 * WhatsApp Automation — Persistent Drip Scheduler
 *
 * Responsibilities:
 *  1. Periodically query PostgreSQL for leads with due follow-ups (next_scheduled_at <= now).
 *  2. Fetch campaign and next campaign step info.
 *  3. Enqueue the next step as a deterministic job in BullMQ.
 *  4. Update lead status to 'queued' to prevent double-enqueuing in subsequent ticks.
 */

import { Queue } from 'bullmq';
import { createClient } from '@supabase/supabase-js';
import { connection } from '@outreach/core/src/config/queue';
import type { SendMessageJobData } from '@outreach/shared';

// Supabase admin client
function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const messageQueue = new Queue('message-queue', {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  },
});

async function runSchedulerTick() {
  const supabase = getSupabaseAdmin();
  const nowStr = new Date().toISOString();

  console.log(`[Scheduler] Checking for due scheduled drips at ${nowStr}...`);

  // Query leads with due follow-ups
  // Limit to 50 per tick to prevent memory spikes
  const { data: dueLeads, error: fetchError } = await supabase
    .from('leads')
    .select(`
      id,
      campaign_id,
      owner_id,
      business_name,
      phone_number,
      current_step_number,
      variables,
      status
    `)
    .not('next_scheduled_at', 'is', null)
    .lte('next_scheduled_at', nowStr)
    .not('status', 'in', '("completed", "failed", "replied")')
    .limit(50);

  if (fetchError) {
    console.error('[Scheduler] Failed to fetch due leads:', fetchError.message);
    return;
  }

  if (!dueLeads || dueLeads.length === 0) {
    console.log('[Scheduler] No due scheduled drips found.');
    return;
  }

  console.log(`[Scheduler] Found ${dueLeads.length} lead(s) due for follow-ups.`);

  for (const lead of dueLeads) {
    try {
      // Fetch associated campaign
      const { data: campaign } = await supabase
        .from('campaigns')
        .select('status, daily_limit, min_delay, max_delay')
        .eq('id', lead.campaign_id)
        .single();

      if (!campaign || campaign.status !== 'running') {
        console.log(`[Scheduler] Campaign ${lead.campaign_id} for lead ${lead.id} is not running (status: ${campaign?.status ?? 'deleted'}) — skipping`);
        continue;
      }

      // Fetch all campaign steps to identify the next step
      const { data: steps } = await supabase
        .from('campaign_steps')
        .select('id, step_number, message_template, media_url, media_type')
        .eq('campaign_id', lead.campaign_id)
        .order('step_number', { ascending: true });

      const nextStepNumber = lead.current_step_number + 1;
      const nextStep = (steps ?? []).find((s) => s.step_number === nextStepNumber);

      if (!nextStep) {
        // No more steps found, complete the lead
        await supabase
          .from('leads')
          .update({
            status: 'sent',
            next_scheduled_at: null,
            completed_at: nowStr,
          })
          .eq('id', lead.id);
        console.log(`[Scheduler] Lead ${lead.id} has no more steps — marked completed.`);
        continue;
      }

      // Enqueue next step job deterministically
      const jobId = `campaign-${lead.campaign_id}-lead-${lead.id}-step-${nextStepNumber}`;
      
      const jobData: SendMessageJobData = {
        leadId: lead.id,
        campaignId: lead.campaign_id,
        ownerId: lead.owner_id,
        businessName: lead.business_name || '',
        phoneNumber: lead.phone_number,
        messageTemplate: nextStep.message_template,
        mediaUrl: nextStep.media_url ?? null,
        mediaType: nextStep.media_type ?? null,
        dailyLimit: campaign.daily_limit ?? 30,
        minDelay: campaign.min_delay ?? 30,
        maxDelay: campaign.max_delay ?? 120,
        stepNumber: nextStepNumber,
        stepId: nextStep.id,
      };

      await messageQueue.add(`followup-step${nextStepNumber}`, jobData, {
        jobId,
        delay: 0, // ready immediately
      });

      // Update lead to 'queued' to prevent re-processing in next tick
      await supabase
        .from('leads')
        .update({
          status: 'queued',
        })
        .eq('id', lead.id);

      console.log(`[Scheduler] Successfully enqueued step ${nextStepNumber} for lead ${lead.id} with Job ID ${jobId}`);
    } catch (err: any) {
      console.error(`[Scheduler] Failed to process lead ${lead.id}:`, err.message);
    }
  }
}

// Polling interval: run every 30 seconds
const TICK_INTERVAL_MS = 30_000;
let isRunning = false;

async function startScheduler() {
  console.log('[Scheduler] Starting persistent drip scheduler loop...');
  
  setInterval(async () => {
    if (isRunning) return;
    isRunning = true;
    try {
      await runSchedulerTick();
    } catch (err: any) {
      console.error('[Scheduler] Error during scheduler tick:', err.message);
    } finally {
      isRunning = false;
    }
  }, TICK_INTERVAL_MS);

  // Run initial tick immediately
  isRunning = true;
  try {
    await runSchedulerTick();
  } catch (err: any) {
    console.error('[Scheduler] Initial tick error:', err.message);
  } finally {
    isRunning = false;
  }
}

startScheduler();

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('[Scheduler] Received SIGTERM — shutting down messageQueue client...');
  await messageQueue.close();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('[Scheduler] Received SIGINT — shutting down messageQueue client...');
  await messageQueue.close();
  process.exit(0);
});
