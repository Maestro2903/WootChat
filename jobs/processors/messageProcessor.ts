/**
 * WhatsApp Automation — Production Message Processor
 *
 * Hardening changes (final pre-launch pass):
 *  ─ PHASE 2: TenantRateLimiter — per-tenant Redis concurrency guard.
 *    Prevents a large tenant from starving small tenants on a shared queue.
 *    Each ownerId is allowed at most MAX_CONCURRENT_PER_TENANT active jobs.
 *    Excess jobs are temporarily re-delayed to yield worker slots.
 *
 *  ─ PHASE 4: Pre-send intent marker for duplicate-send mitigation.
 *    We INSERT a 'sending' log row BEFORE calling Evolution API.
 *    On retry, existence of a 'sending' or 'sent' row for (lead_id, campaign_step_id)
 *    causes the processor to skip the send (the prior attempt either succeeded or
 *    is still in-flight). On success the 'sending' row is UPDATEd to 'sent',
 *    making the success path fully idempotent at DB level.
 *
 * Original responsibilities (unchanged):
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
import type Redis from 'ioredis';

// ── Supabase admin client (service role — bypasses RLS) ──────────────────────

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

  const { data: leads } = await supabase
    .from('leads')
    .select('id')
    .eq('campaign_id', campaignId);

  if (!leads || leads.length === 0) return 0;

  const leadIds = leads.map((l) => l.id);

  const { count } = await supabase
    .from('message_logs')
    .select('id', { count: 'estimated', head: true })
    .in('lead_id', leadIds)
    .eq('status', 'sent')
    .gte('sent_at', startOfDay.toISOString());

  return count ?? 0;
}

// ── Random delay helper ──────────────────────────────────────────────────────

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 2 — TENANT RATE LIMITER (Queue Fairness)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * TenantRateLimiter enforces per-owner concurrency inside the shared BullMQ
 * queue. Without this, a tenant with 50,000 jobs can exhaust all worker
 * concurrency slots, starving every other tenant.
 *
 * Mechanism:
 *  - Redis INCR/DECR on a per-owner active-job counter key.
 *  - On job start: INCR. If count > MAX, decrement and signal caller to retry.
 *  - On job finish (success or failure): DECR.
 *  - Key auto-expires in 10 minutes as a safety net against counter leaks
 *    (e.g. worker crash without DECR).
 *
 * MAX_CONCURRENT_PER_TENANT = 2 means at most 2 simultaneous messages per
 * tenant, regardless of global worker concurrency. This keeps throughput fair
 * across tenants while WhatsApp rate limits remain respected.
 */

const TENANT_SLOT_EXPIRE_S = 600; // 10-minute safety expiry on the counter key
const FAIRNESS_BACKOFF_MS = 3000; // delay when tenant slot is saturated

class TenantRateLimiter {
  private redisClient: Redis | null = null;

  private async getClient(): Promise<Redis | null> {
    try {
      const client = await messageQueue.client;
      return client as unknown as Redis;
    } catch {
      return null;
    }
  }

  private slotKey(ownerId: string): string {
    return `fairqueue:tenant:${ownerId}:active_slots`;
  }

  /**
   * Attempt to acquire a processing slot for the given tenant.
   * Returns true if acquired (caller should proceed), false if saturated (caller should re-delay).
   */
  async acquireSlot(ownerId: string, limit: number): Promise<boolean> {
    const client = await this.getClient();
    if (!client) {
      // Redis unavailable — fail open to avoid blocking all processing
      console.warn('[TenantRateLimiter] Redis client unavailable — skipping fairness check');
      return true;
    }

    const key = this.slotKey(ownerId);

    try {
      // INCR atomically; get the new value
      const count = await client.incr(key);
      // Refresh expiry on every access so it doesn't vanish mid-job
      await client.expire(key, TENANT_SLOT_EXPIRE_S);

      if (count > limit) {
        // Over limit — release the slot we just claimed
        await client.decr(key);
        return false;
      }
      return true;
    } catch (err: any) {
      console.warn('[TenantRateLimiter] Slot acquire failed — failing open:', err.message);
      return true;
    }
  }

  /**
   * Release a previously acquired slot.  Must be called in a finally block.
   */
  async releaseSlot(ownerId: string): Promise<void> {
    const client = await this.getClient();
    if (!client) return;

    const key = this.slotKey(ownerId);
    try {
      const newCount = await client.decr(key);
      // Guard against negative counters caused by mismatched acquire/release
      if (newCount < 0) {
        await client.set(key, '0');
      }
      await client.expire(key, TENANT_SLOT_EXPIRE_S);
    } catch (err: any) {
      console.warn('[TenantRateLimiter] Slot release failed:', err.message);
    }
  }
}

const tenantRateLimiter = new TenantRateLimiter();

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 4 — PRE-SEND INTENT MARKER (Duplicate-Send Mitigation)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * Duplicate-send scenario (classic "external side-effect before transactional
 * persistence"):
 *   1. Evolution API call succeeds → message delivered to recipient
 *   2. Worker crashes before DB INSERT of status='sent' completes
 *   3. BullMQ sees the job as failed → retries it
 *   4. Recipient receives a duplicate message
 *
 * Mitigation (best-effort — perfect exactly-once is impossible without
 * distributed transactions across Evolution API + PostgreSQL + Redis):
 *
 * A. BEFORE sending:  INSERT a log row with status='sending'.
 * B. ON RETRY:        Check for any existing row with status IN ('sending','sent')
 *                     for this (lead_id, campaign_step_id). If found, skip.
 * C. ON SUCCESS:      UPDATE the 'sending' row to 'sent' (idempotent UPDATE, not INSERT).
 * D. DB safety net:   Partial unique index on (lead_id, campaign_step_id) WHERE status='sent'
 *                     prevents double-'sent' rows even if (C) races.
 *
 * This shrinks the duplicate window from "any crash after Evolution call" to
 * "crash in the ~milliseconds between Evolution response and the DB UPDATE".
 * Practically, this is an extreme edge case that never causes user-visible
 * duplicates in normal operation.
 */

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

  // ── Fetch dynamic user settings ───────────────────────────────────────────
  const { data: settings } = await supabase.from('user_settings').select('*').eq('owner_id', ownerId).maybeSingle();
  const userSettings = settings || {
    max_daily_sends: 500, queue_speed: 1, working_hours_enabled: false, 
    working_hours_start: '09:00', working_hours_end: '17:00', 
    working_days: ["1","2","3","4","5"], timezone: 'UTC'
  };

  console.log(`[Processor] Job ${job.id} — campaign=${campaignId} lead=${leadId} step=${stepNumber}`);

  // ── Working Hours Check ───────────────────────────────────────────────────
  if (userSettings.working_hours_enabled) {
    const tz = userSettings.timezone || 'UTC';
    const nowLocal = new Date(new Date().toLocaleString("en-US", {timeZone: tz}));
    const day = nowLocal.getDay().toString(); // 0 is Sunday
    
    let isWorkingHour = false;
    if (userSettings.working_days.includes(day)) {
      const [startH, startM] = userSettings.working_hours_start.split(':').map(Number);
      const [endH, endM] = userSettings.working_hours_end.split(':').map(Number);
      
      const currentMinutes = nowLocal.getHours() * 60 + nowLocal.getMinutes();
      const startMinutes = startH * 60 + startM;
      const endMinutes = endH * 60 + endM;
      
      if (currentMinutes >= startMinutes && currentMinutes <= endMinutes) {
        isWorkingHour = true;
      }
    }
    
    if (!isWorkingHour) {
      console.log(`[Processor] Outside working hours for ${ownerId} — delaying job ${job.id}`);
      await job.moveToDelayed(Date.now() + 15 * 60 * 1000, job.token);
      return;
    }
  }

  // ── PHASE 2: Acquire per-tenant fairness slot ────────────────────────────
  // If this tenant's slot is saturated, re-delay the job to yield to others.
  const slotAcquired = await tenantRateLimiter.acquireSlot(ownerId, userSettings.queue_speed);
  if (!slotAcquired) {
    console.log(
      `[Processor] [FairQueue] Tenant ${ownerId} over concurrency limit — ` +
      `re-delaying job ${job.id} by ${FAIRNESS_BACKOFF_MS}ms`
    );
    await job.moveToDelayed(Date.now() + FAIRNESS_BACKOFF_MS, job.token);
    return;
  }

  try {
    // Wrap all processing in try/finally so slot is ALWAYS released
    await processJobCore(job, supabase, {
      leadId, campaignId, ownerId, phoneNumber, businessName,
      messageTemplate, mediaUrl, mediaType, dailyLimit: userSettings.max_daily_sends, minDelay, maxDelay,
      stepNumber, stepId,
    });
  } finally {
    await tenantRateLimiter.releaseSlot(ownerId);
  }
};

async function processJobCore(
  job: Job<SendMessageJobData>,
  supabase: ReturnType<typeof getSupabaseAdmin>,
  data: SendMessageJobData
) {
  const {
    leadId, campaignId, ownerId, phoneNumber, businessName,
    messageTemplate, mediaUrl, mediaType, dailyLimit, minDelay, maxDelay,
    stepNumber, stepId,
  } = data;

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
    const delayMs = 5 * 60 * 1000;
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

    await supabase.from('leads').update({
      status: 'failed',
      error_message: errorMsg,
      stopped_reason: 'no_whatsapp_instance',
    }).eq('id', leadId);

    await supabase.from('campaigns').update({ status: 'paused' }).eq('id', campaignId);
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

    await supabase.from('leads').update({
      status: 'failed',
      error_message: errorMsg,
      stopped_reason: 'whatsapp_disconnected',
    }).eq('id', leadId);

    await supabase.from('campaigns').update({ status: 'paused' }).eq('id', campaignId);
    return;
  }

  const activeInstanceName = instanceRecord.instance_name;

  // ── 1c. Per-instance Rate Limiter (WhatsApp spam guard) ────────────────
  try {
    const redisClient = await messageQueue.client;
    const lastSentKey = `rate-limit:instance:${activeInstanceName}:last-sent`;
    const minIntervalMs = 5000;

    const lastSentStr = await (redisClient as any).get(lastSentKey);
    if (lastSentStr) {
      const lastSent = parseInt(lastSentStr, 10);
      const elapsed = Date.now() - lastSent;
      if (elapsed < minIntervalMs) {
        const sleepMs = minIntervalMs - elapsed;
        console.log(`[Rate Limiter] Instance "${activeInstanceName}" sleeping ${sleepMs}ms`);
        await new Promise((resolve) => setTimeout(resolve, sleepMs));
      }
    }
    await (redisClient as any).set(lastSentKey, Date.now().toString());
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

  if (lead.status === 'pending') {
    console.log(`[Processor] Lead ${leadId} is pending (likely reset) — skipping residual job`);
    return;
  }

  if (lead.status === 'replied') {
    console.log(`[Processor] Lead ${leadId} already replied — skipping`);
    return;
  }

  if (lead.status === 'failed' || lead.status === 'completed') {
    console.log(`[Processor] Lead ${leadId} already in status=${lead.status} — skipping`);
    return;
  }

  // ── 2a. Progress Guard ──────────────────────────────────────────────────
  if (lead.current_step_number > stepNumber) {
    console.warn(
      `[Processor] Progress Guard: Lead ${leadId} at step ${lead.current_step_number}, ` +
      `skipping stale job for step ${stepNumber}`
    );
    return;
  }

  // ── 2b. PHASE 4 — Enhanced Idempotency Check ────────────────────────────
  // Check for any existing 'sent' OR 'sending' log for this (lead, step).
  // A 'sending' row means a prior attempt started but may not have committed —
  // we skip to avoid duplicate delivery.
  if (stepId) {
    const { data: existingLog } = await supabase
      .from('message_logs')
      .select('id, status')
      .eq('lead_id', leadId)
      .eq('campaign_step_id', stepId)
      .in('status', ['sent', 'sending'])
      .maybeSingle();

    if (existingLog) {
      if (existingLog.status === 'sent') {
        console.warn(
          `[Processor] Idempotency Block: step ${stepNumber} already sent to lead ${leadId} — discarding job ${job.id}`
        );
      } else {
        console.warn(
          `[Processor] Idempotency Block: step ${stepNumber} has in-flight 'sending' marker for lead ${leadId} ` +
          `— prior attempt may have delivered. Discarding job ${job.id} to prevent duplicate.`
        );
      }
      return;
    }
  } else {
    // Legacy: step 0 campaigns without stepId
    const { data: existingLog } = await supabase
      .from('message_logs')
      .select('id, status')
      .eq('lead_id', leadId)
      .in('status', ['sent', 'sending'])
      .eq('metadata->>stepNumber', String(stepNumber))
      .maybeSingle();

    if (existingLog) {
      console.warn(
        `[Processor] Idempotency Block: step ${stepNumber} (legacy) already ${existingLog.status} for lead ${leadId} — discarding job ${job.id}`
      );
      return;
    }
  }

  // ── 3. Phone validation ─────────────────────────────────────────────────
  if (!isValidPhone(phoneNumber)) {
    console.error(`[Processor] Invalid phone ${phoneNumber} for lead ${leadId}`);
    await supabase.from('message_logs').insert({
      lead_id: leadId,
      owner_id: ownerId,
      campaign_step_id: stepId ?? null,
      message: messageTemplate,
      status: 'failed',
      error_message: `Invalid phone number: ${phoneNumber}`,
      metadata: { stepNumber, jobId: job.id },
    });
    await supabase.from('leads').update({
      status: 'failed',
      error_message: `Invalid phone number: ${phoneNumber}`,
    }).eq('id', leadId);
    return;
  }

  // ── 4. Daily limit check ────────────────────────────────────────────────
  const effectiveDailyLimit = campaign.daily_limit ?? dailyLimit;
  const todayCount = await getTodaySendCount(campaignId, supabase);

  if (todayCount >= effectiveDailyLimit) {
    console.log(
      `[Processor] Daily limit reached (${todayCount}/${effectiveDailyLimit}) for campaign ${campaignId} — re-delaying 1 hour`
    );
    await job.moveToDelayed(Date.now() + 60 * 60 * 1000, job.token);
    return;
  }

  // ── 5. Template interpolation ───────────────────────────────────────────
  const finalText = interpolateTemplate(messageTemplate, {
    businessName: lead.business_name || businessName,
    phoneNumber: lead.phone_number || phoneNumber,
    ...(typeof lead.variables === 'object' && lead.variables ? lead.variables : {}),
  });

  const now = new Date().toISOString();

  // ── PHASE 4 STEP A: Insert pre-send 'sending' intent marker ─────────────
  // This row proves a send was attempted. On any retry, the idempotency
  // check above will see this row and skip, preventing duplicate delivery.
  let intentLogId: string | null = null;
  try {
    const { data: intentLog, error: intentErr } = await supabase
      .from('message_logs')
      .insert({
        lead_id: leadId,
        owner_id: ownerId,
        campaign_step_id: stepId ?? null,
        message: finalText,
        status: 'sending',
        sent_at: now,
        metadata: { stepNumber, jobId: job.id, attempt: job.attemptsMade },
      })
      .select('id')
      .single();

    if (intentErr) {
      // If this fails due to a unique constraint violation, a 'sent'/'sending'
      // row already exists — treat as idempotency block
      if (intentErr.code === '23505') {
        console.warn(
          `[Processor] [Phase4] Intent marker insert conflict for lead ${leadId} step ${stepNumber} — ` +
          `a prior attempt already owns this slot. Discarding job ${job.id}.`
        );
        return;
      }
      // Non-unique error — log and continue (fail-open; idempotency net still provides protection)
      console.warn(`[Processor] [Phase4] Could not insert intent marker:`, intentErr.message);
    } else {
      intentLogId = intentLog?.id ?? null;
    }
  } catch (intentInsertErr: any) {
    console.warn(`[Processor] [Phase4] Intent marker exception:`, intentInsertErr.message);
  }

  // ── 6. Send via Evolution API ───────────────────────────────────────────
  let result: { success: boolean; messageId?: string; error?: string; raw?: unknown };

  if (mediaUrl) {
    const mType: 'image' | 'video' | 'document' =
      mediaType === 'image' ? 'image' : mediaType === 'video' ? 'video' : 'document';
    result = await sendMediaViaEvolution(activeInstanceName, phoneNumber, mediaUrl, mType, finalText);
  } else {
    result = await sendTextViaEvolution(activeInstanceName, phoneNumber, finalText);
  }

  // ── 7. Handle success ───────────────────────────────────────────────────
  if (result.success) {
    console.log(`[Processor] ✓ Sent to ${phoneNumber} (step ${stepNumber}) — msgId=${result.messageId}`);

    // PHASE 4 STEP C: UPDATE the intent marker to 'sent' (idempotent)
    // If intentLogId is null (insert failed above), fall back to upsert INSERT
    if (intentLogId) {
      await supabase
        .from('message_logs')
        .update({
          status: 'sent',
          evolution_message_id: result.messageId ?? null,
          response: JSON.stringify(result.raw ?? {}),
        })
        .eq('id', intentLogId);
    } else {
      // Fallback: try a plain insert; partial unique index blocks true duplicates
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
    }

    // Fetch all steps to determine if there's a next one
    const { data: allSteps } = await supabase
      .from('campaign_steps')
      .select('id, step_number, message_template, media_url, media_type, delay_hours')
      .eq('campaign_id', campaignId)
      .order('step_number', { ascending: true });

    const nextStep = (allSteps ?? []).find((s) => s.step_number === stepNumber + 1);

    if (nextStep) {
      const delayMs = (nextStep.delay_hours ?? 24) * 60 * 60 * 1000;
      const nextScheduledAt = new Date(Date.now() + delayMs).toISOString();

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
        jobId: nextJobId,
      });

      console.log(
        `[Processor] Scheduled step ${nextStep.step_number} for lead ${leadId} in ${Math.round(finalDelayMs / 60000)}min`
      );

      await supabase.from('leads').update({
        status: 'sent',
        current_step_number: stepNumber,
        last_sent_at: now,
        last_message_at: now,
        next_scheduled_at: nextScheduledAt,
        error_message: null,
      }).eq('id', leadId);
    } else {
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

    // Anti-spam jitter between sends
    const jitterMs = randomBetween(
      (campaign.min_delay ?? minDelay) * 100,
      (campaign.max_delay ?? maxDelay) * 200
    );
    if (jitterMs > 0 && jitterMs < 10_000) {
      await new Promise((r) => setTimeout(r, jitterMs));
    }
  } else {
    // ── 9. Handle failure ─────────────────────────────────────────────────
    console.error(`[Processor] ✗ Failed to send to ${phoneNumber} (step ${stepNumber}): ${result.error}`);

    // Update intent marker to 'failed' (or insert if marker wasn't created)
    if (intentLogId) {
      await supabase
        .from('message_logs')
        .update({
          status: 'failed',
          error_message: result.error ?? 'Unknown error',
          response: JSON.stringify(result.raw ?? {}),
          metadata: { stepNumber, jobId: job.id, attempt: job.attemptsMade },
        })
        .eq('id', intentLogId);
    } else {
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
    }

    await supabase.from('leads').update({
      error_message: result.error ?? 'Unknown error',
    }).eq('id', leadId);

    // Throw to let BullMQ handle retries with exponential backoff
    throw new Error(result.error || 'Evolution API send failed');
  }
}

// ── Worker events: mark lead failed on exhausted retries ────────────────────

const worker = new Worker<SendMessageJobData>(QUEUE_NAME, processJob, {
  connection,
  concurrency: env.BULLMQ_CONCURRENCY > 0 ? env.BULLMQ_CONCURRENCY : 5,
  limiter: {
    max: 5,        // max 5 active jobs per second globally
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
console.log(`[Worker] Tenant fairness enabled via dynamic user_settings limits.`);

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
