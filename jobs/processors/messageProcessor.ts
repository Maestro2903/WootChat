/**
 * WhatsApp Automation — Production Message Processor
 *
 * Responsibilities:
 *  1. Check campaign pause state before each send
 *  2. Validate phone number
 *  3. Interpolate template variables
 *  4. Send message via Evolution API (text or media)
 *  5. Log result to message_logs
 *  6. Update lead tracking fields
 *  7. Schedule next follow-up step (if any)
 *  8. Enforce daily send limit (re-delay when hit)
 *  9. Detect and skip replied leads
 * 10. Handle BullMQ retry / final failure marking
 */

import { Worker, Job, Queue } from 'bullmq';
import { createClient } from '@supabase/supabase-js';
import { QUEUE_NAME, connection, messageQueue } from '@outreach/core/src/config/queue';
import { env } from '@outreach/core/src/config/env';
import { interpolateTemplate } from '@outreach/core/src/utils/interpolate';
import { isValidPhone, toEvolutionNumber } from '@outreach/core/src/utils/phoneValidator';
import type { SendMessageJobData } from '@outreach/shared';

// ── Supabase admin client (service role — bypasses RLS) ─────────────────────

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ── Evolution API helpers ────────────────────────────────────────────────────

const EVO_API_URL = process.env.EVOLUTION_API_URL || 'http://localhost:8080';
const EVO_API_KEY = process.env.EVOLUTION_API_KEY || '';

async function sendTextViaEvolution(
  instanceName: string,
  phone: string,
  text: string
): Promise<{ success: boolean; messageId?: string; error?: string; raw?: unknown }> {
  const number = toEvolutionNumber(phone);
  try {
    const res = await fetch(
      `${EVO_API_URL}/message/sendText/${encodeURIComponent(instanceName)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: EVO_API_KEY },
        body: JSON.stringify({ number, text }),
        signal: AbortSignal.timeout(20_000),
      }
    );
    const data: any = await res.json();
    if (!res.ok) {
      return { success: false, error: `Evolution API ${res.status}: ${JSON.stringify(data)}`, raw: data };
    }
    const messageId = data?.key?.id || data?.id || undefined;
    return { success: true, messageId, raw: data };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

async function sendMediaViaEvolution(
  instanceName: string,
  phone: string,
  mediaUrl: string,
  mediaType: 'image' | 'video' | 'document',
  caption?: string
): Promise<{ success: boolean; messageId?: string; error?: string; raw?: unknown }> {
  const number = toEvolutionNumber(phone);
  try {
    const res = await fetch(
      `${EVO_API_URL}/message/sendMedia/${encodeURIComponent(instanceName)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: EVO_API_KEY },
        body: JSON.stringify({ number, mediatype: mediaType, media: mediaUrl, caption }),
        signal: AbortSignal.timeout(30_000),
      }
    );
    const data: any = await res.json();
    if (!res.ok) {
      return { success: false, error: `Evolution API ${res.status}: ${JSON.stringify(data)}`, raw: data };
    }
    const messageId = data?.key?.id || data?.id || undefined;
    return { success: true, messageId, raw: data };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ── Daily limit helper ───────────────────────────────────────────────────────

async function getTodaySendCount(campaignId: string, supabase: ReturnType<typeof getSupabaseAdmin>): Promise<number> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  // Get all lead IDs for this campaign first
  const { data: leads } = await supabase
    .from('leads')
    .select('id')
    .eq('campaign_id', campaignId);

  if (!leads || leads.length === 0) return 0;

  const leadIds = leads.map((l) => l.id);

  const { count } = await supabase
    .from('message_logs')
    .select('id', { count: 'exact', head: true })
    .in('lead_id', leadIds)
    .eq('status', 'sent')
    .gte('sent_at', startOfDay.toISOString());

  return count ?? 0;
}

// ── Random delay helper ──────────────────────────────────────────────────────

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// ── Main processor ───────────────────────────────────────────────────────────

const processJob = async (job: Job<SendMessageJobData>) => {
  const {
    leadId,
    campaignId,
    ownerId,
    phoneNumber,
    businessName,
    messageTemplate,
    mediaUrl,
    mediaType,
    dailyLimit,
    minDelay,
    maxDelay,
    stepNumber,
    stepId,
  } = job.data;

  const supabase = getSupabaseAdmin();

  console.log(`[Processor] Job ${job.id} — campaign=${campaignId} lead=${leadId} step=${stepNumber}`);

  // ── 1. Fetch campaign to check pause state ──────────────────────────────
  const { data: campaign } = await supabase
    .from('campaigns')
    .select('status, daily_limit, min_delay, max_delay')
    .eq('id', campaignId)
    .single();

  if (!campaign) {
    console.warn(`[Processor] Campaign ${campaignId} not found — discarding job ${job.id}`);
    return; // Don't throw — campaign was deleted
  }

  if (campaign.status === 'paused') {
    console.log(`[Processor] Campaign ${campaignId} is paused — re-delaying job ${job.id}`);
    // Move to delayed rather than completing or failing
    const delayMs = 5 * 60 * 1000; // re-check in 5 minutes
    await job.moveToDelayed(Date.now() + delayMs, job.token);
    return;
  }

  if (campaign.status !== 'running') {
    console.log(`[Processor] Campaign ${campaignId} is ${campaign.status} — discarding job ${job.id}`);
    return;
  }

  // ── 1b. Fetch campaign owner's active WhatsApp instance ────────────────
  const { data: instanceRecord, error: instanceError } = await supabase
    .from('whatsapp_instances')
    .select('instance_name, status')
    .eq('user_id', ownerId)
    .maybeSingle();

  if (instanceError || !instanceRecord) {
    const errorMsg = `No WhatsApp instance found for owner ${ownerId}. Campaign paused.`;
    console.error(`[Processor] ${errorMsg}`);
    
    await supabase.from('message_logs').insert({
      lead_id: leadId,
      owner_id: ownerId,
      campaign_step_id: stepId ?? null,
      message: messageTemplate,
      status: 'failed',
      error_message: errorMsg,
      metadata: { stepNumber, jobId: job.id },
    });

    await supabase
      .from('leads')
      .update({ 
        status: 'failed', 
        error_message: errorMsg,
        stopped_reason: 'no_whatsapp_instance'
      })
      .eq('id', leadId);

    await supabase
      .from('campaigns')
      .update({ status: 'paused' })
      .eq('id', campaignId);

    return;
  }

  if (instanceRecord.status !== 'connected') {
    const errorMsg = `WhatsApp instance "${instanceRecord.instance_name}" is disconnected (${instanceRecord.status}). Campaign paused.`;
    console.warn(`[Processor] ${errorMsg}`);

    await supabase.from('message_logs').insert({
      lead_id: leadId,
      owner_id: ownerId,
      campaign_step_id: stepId ?? null,
      message: messageTemplate,
      status: 'failed',
      error_message: errorMsg,
      metadata: { stepNumber, jobId: job.id },
    });

    await supabase
      .from('leads')
      .update({ 
        status: 'failed', 
        error_message: errorMsg,
        stopped_reason: 'whatsapp_disconnected'
      })
      .eq('id', leadId);

    await supabase
      .from('campaigns')
      .update({ status: 'paused' })
      .eq('id', campaignId);

    return;
  }

  const activeInstanceName = instanceRecord.instance_name;

  // ── 1c. Per-instance Rate Limiter ──────────────────────────────────────
  // Enforce a minimum delay of 5 seconds between sends for the same WhatsApp instance
  // to avoid WhatsApp rate-limiting/spam flags and ensure multi-tenant safety.
  try {
    const redisClient = await messageQueue.client;
    const lastSentKey = `rate-limit:instance:${activeInstanceName}:last-sent`;
    const minIntervalMs = 5000; // 5 seconds
    
    const lastSentStr = await redisClient.get(lastSentKey);
    if (lastSentStr) {
      const lastSent = parseInt(lastSentStr, 10);
      const elapsed = Date.now() - lastSent;
      if (elapsed < minIntervalMs) {
        const sleepMs = minIntervalMs - elapsed;
        console.log(`[Rate Limiter] Instance "${activeInstanceName}" is rate-limited. Sleeping ${sleepMs}ms to maintain safety.`);
        await new Promise((resolve) => setTimeout(resolve, sleepMs));
      }
    }
    await redisClient.set(lastSentKey, Date.now().toString());
  } catch (rateErr: any) {
    console.error(`[Rate Limiter] Failed to enforce instance rate limit:`, rateErr.message);
  }

  // ── 2. Fetch lead ───────────────────────────────────────────────────────
  const { data: lead } = await supabase
    .from('leads')
    .select('id, status, current_step_number, business_name, phone_number, variables')
    .eq('id', leadId)
    .single();

  if (!lead) {
    console.warn(`[Processor] Lead ${leadId} not found — discarding`);
    return;
  }

  // Skip if lead is pending (reset state)
  if (lead.status === 'pending') {
    console.log(`[Processor] Lead ${leadId} is pending (likely reset) — skipping residual job`);
    return;
  }

  // Skip if lead already replied or is in a terminal state
  if (lead.status === 'replied') {
    console.log(`[Processor] Lead ${leadId} already replied — skipping`);
    return;
  }

  if (lead.status === 'failed' || lead.status === 'completed') {
    console.log(`[Processor] Lead ${leadId} already in status=${lead.status} — skipping`);
    return;
  }

  // ── 2a. Progress Guard ──────────────────────────────────────────────────
  // If the lead has already progressed past this job's step, discard it.
  if (lead.current_step_number > stepNumber) {
    console.warn(`[Processor] Progress Guard: Lead ${leadId} is already at step ${lead.current_step_number}, skipping delayed job for step ${stepNumber}`);
    return;
  }

  // ── 2b. Idempotency Check ───────────────────────────────────────────────
  // Verify if this message step has already been successfully sent to this lead
  if (stepId) {
    const { data: existingLog } = await supabase
      .from('message_logs')
      .select('id')
      .eq('lead_id', leadId)
      .eq('campaign_step_id', stepId)
      .eq('status', 'sent')
      .maybeSingle();

    if (existingLog) {
      console.warn(`[Processor] Idempotency Block: Message step ${stepNumber} already successfully sent to lead ${leadId} — discarding job ${job.id}`);
      return;
    }
  } else {
    // Legacy step 0 campaigns (where stepId is null)
    const { data: existingLog } = await supabase
      .from('message_logs')
      .select('id')
      .eq('lead_id', leadId)
      .eq('status', 'sent')
      .eq('metadata->>stepNumber', String(stepNumber))
      .maybeSingle();

    if (existingLog) {
      console.warn(`[Processor] Idempotency Block: Message step ${stepNumber} (legacy) already successfully sent to lead ${leadId} — discarding job ${job.id}`);
      return;
    }
  }

  // ── 3. Phone validation ─────────────────────────────────────────────────
  if (!isValidPhone(phoneNumber)) {
    console.error(`[Processor] Invalid phone ${phoneNumber} for lead ${leadId}`);
    await supabase
      .from('message_logs')
      .insert({
        lead_id: leadId,
        owner_id: ownerId,
        campaign_step_id: stepId ?? null,
        message: messageTemplate,
        status: 'failed',
        error_message: `Invalid phone number: ${phoneNumber}`,
        metadata: { stepNumber, jobId: job.id },
      });
    await supabase
      .from('leads')
      .update({ status: 'failed', error_message: `Invalid phone number: ${phoneNumber}` })
      .eq('id', leadId);
    return; // Don't throw — no point retrying an invalid phone
  }

  // ── 4. Daily limit check ────────────────────────────────────────────────
  const effectiveDailyLimit = campaign.daily_limit ?? dailyLimit;
  const todayCount = await getTodaySendCount(campaignId, supabase);

  if (todayCount >= effectiveDailyLimit) {
    console.log(
      `[Processor] Daily limit reached (${todayCount}/${effectiveDailyLimit}) for campaign ${campaignId} — re-delaying 1 hour`
    );
    const tomorrowMs = 60 * 60 * 1000; // re-try in 1 hour
    await job.moveToDelayed(Date.now() + tomorrowMs, job.token);
    return;
  }

  // ── 5. Template interpolation ───────────────────────────────────────────
  const finalText = interpolateTemplate(messageTemplate, {
    businessName: lead.business_name || businessName,
    phoneNumber: lead.phone_number || phoneNumber,
    ...(typeof lead.variables === 'object' && lead.variables ? lead.variables : {}),
  });

  // ── 6. Send via Evolution API ───────────────────────────────────────────
  let result: { success: boolean; messageId?: string; error?: string; raw?: unknown };

  if (mediaUrl) {
    const mType: 'image' | 'video' | 'document' =
      mediaType === 'image' ? 'image' : mediaType === 'video' ? 'video' : 'document';
    result = await sendMediaViaEvolution(activeInstanceName, phoneNumber, mediaUrl, mType, finalText);
  } else {
    result = await sendTextViaEvolution(activeInstanceName, phoneNumber, finalText);
  }

  const now = new Date().toISOString();

  // ── 7. Handle success ───────────────────────────────────────────────────
  if (result.success) {
    console.log(`[Processor] ✓ Sent to ${phoneNumber} (step ${stepNumber}) — msgId=${result.messageId}`);

    // Insert success log
    await supabase.from('message_logs').insert({
      lead_id: leadId,
      owner_id: ownerId,
      campaign_step_id: stepId ?? null,
      message: finalText,
      status: 'sent',
      sent_at: now,
      evolution_message_id: result.messageId ?? null,
      response: JSON.stringify(result.raw ?? {}),
      metadata: { stepNumber, jobId: job.id },
    });

    // Fetch all steps to determine if there's a next one
    const { data: allSteps } = await supabase
      .from('campaign_steps')
      .select('id, step_number, message_template, media_url, media_type, delay_hours')
      .eq('campaign_id', campaignId)
      .order('step_number', { ascending: true });

    const nextStep = (allSteps ?? []).find((s) => s.step_number === stepNumber + 1);

    if (nextStep) {
      // Schedule follow-up
      const delayMs = (nextStep.delay_hours ?? 24) * 60 * 60 * 1000;
      const nextScheduledAt = new Date(Date.now() + delayMs).toISOString();

      // Add random jitter (±10% of delay, min 30s, max 5min)
      const jitterMs = Math.min(
        5 * 60 * 1000,
        Math.max(30_000, delayMs * 0.1 * (Math.random() * 2 - 1))
      );
      const finalDelayMs = Math.max(0, delayMs + jitterMs);

      const nextJobData: SendMessageJobData = {
        leadId,
        campaignId,
        ownerId,
        businessName: lead.business_name || businessName,
        phoneNumber: lead.phone_number || phoneNumber,
        messageTemplate: nextStep.message_template,
        mediaUrl: nextStep.media_url ?? null,
        mediaType: nextStep.media_type ?? null,
        dailyLimit: effectiveDailyLimit,
        minDelay: campaign.min_delay ?? minDelay,
        maxDelay: campaign.max_delay ?? maxDelay,
        stepNumber: nextStep.step_number,
        stepId: nextStep.id,
      };

      const nextJobId = `campaign-${campaignId}-lead-${leadId}-step-${nextStep.step_number}`;

      await messageQueue.add(`followup-step${nextStep.step_number}`, nextJobData, {
        delay: finalDelayMs,
        jobId: nextJobId, // deterministic — prevents duplicate jobs
      });

      console.log(
        `[Processor] Scheduled step ${nextStep.step_number} for lead ${leadId} in ${Math.round(finalDelayMs / 60000)}min`
      );

      // Update lead with next schedule info
      await supabase.from('leads').update({
        status: 'sent',
        current_step_number: stepNumber,
        last_sent_at: now,
        last_message_at: now,
        next_scheduled_at: nextScheduledAt,
        error_message: null,
      }).eq('id', leadId);
    } else {
      // All steps completed
      await supabase.from('leads').update({
        status: 'sent',
        current_step_number: stepNumber,
        last_sent_at: now,
        last_message_at: now,
        next_scheduled_at: null,
        completed_at: now,
        error_message: null,
      }).eq('id', leadId);

      console.log(`[Processor] Lead ${leadId} completed all ${stepNumber + 1} step(s)`);
    }

    // ── 8. Anti-spam jitter between sends ────────────────────────────────
    // BullMQ handles the delay on the NEXT job, but if this is a batch,
    // we add a small sleep to avoid hammering Evolution API
    const jitterMs = randomBetween(
      (campaign.min_delay ?? minDelay) * 100, // 10% of min_delay in ms
      (campaign.max_delay ?? maxDelay) * 200  // 20% of max_delay in ms
    );
    if (jitterMs > 0 && jitterMs < 10_000) {
      await new Promise((r) => setTimeout(r, jitterMs));
    }

  } else {
    // ── 9. Handle failure ─────────────────────────────────────────────────
    console.error(`[Processor] ✗ Failed to send to ${phoneNumber} (step ${stepNumber}): ${result.error}`);

    await supabase.from('message_logs').insert({
      lead_id: leadId,
      owner_id: ownerId,
      campaign_step_id: stepId ?? null,
      message: finalText,
      status: 'failed',
      sent_at: now,
      error_message: result.error ?? 'Unknown error',
      response: JSON.stringify(result.raw ?? {}),
      metadata: { stepNumber, jobId: job.id, attempt: job.attemptsMade },
    });

    await supabase.from('leads').update({
      error_message: result.error ?? 'Unknown error',
    }).eq('id', leadId);

    // Throw to let BullMQ handle retries with exponential backoff
    throw new Error(result.error || 'Evolution API send failed');
  }
};

// ── Worker events: mark lead failed on exhausted retries ────────────────────

const worker = new Worker<SendMessageJobData>(QUEUE_NAME, processJob, {
  connection,
  concurrency: env.BULLMQ_CONCURRENCY > 0 ? env.BULLMQ_CONCURRENCY : 5,
  limiter: {
    max: 5,        // max 5 active jobs per second to avoid Evolution rate limits
    duration: 1000,
  },
  settings: {
    backoffStrategy: (attemptsMade: number) => {
      return Math.min(1000 * Math.pow(2, attemptsMade), 60000);
    },
  },
});

worker.on('completed', (job: Job) => {
  console.log(`[Worker] ✓ Job ${job.id} completed`);
});

worker.on('failed', async (job: Job<SendMessageJobData> | undefined, err: Error) => {
  if (!job) return;
  console.error(`[Worker] ✗ Job ${job.id} failed (attempt ${job.attemptsMade}/${job.opts.attempts ?? 3}):`, err.message);

  // On final failure (BullMQ sets attemptsMade === attempts after exhausting all)
  const maxAttempts = typeof job.opts.attempts === 'number' ? job.opts.attempts : 3;
  if (job.attemptsMade >= maxAttempts) {
    try {
      const supabase = getSupabaseAdmin();
      await supabase.from('leads').update({
        status: 'failed',
        error_message: `Failed after ${maxAttempts} attempts: ${err.message}`,
        stopped_reason: 'max_retries',
      }).eq('id', job.data.leadId);
      console.log(`[Worker] Lead ${job.data.leadId} marked failed after max retries`);
    } catch (dbErr) {
      console.error('[Worker] Failed to update lead status after max retries:', dbErr);
    }
  }
});

worker.on('error', (err: Error) => {
  console.error('[Worker] Queue error:', err.message);
});

console.log(`[Worker] BullMQ Message Processor started on queue: ${QUEUE_NAME}`);

// ── Graceful shutdown ────────────────────────────────────────────────────────

const shutdown = async (signal: string) => {
  console.log(`[Worker] Received ${signal} — closing worker gracefully...`);
  try {
    const closeTimeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Worker close timeout')), 10000)
    );
    await Promise.race([
      Promise.all([worker.close(), messageQueue.close()]),
      closeTimeout,
    ]);
    console.log('[Worker] Worker closed, exiting.');
    process.exit(0);
  } catch (error) {
    console.error('[Worker] Error during shutdown:', error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
