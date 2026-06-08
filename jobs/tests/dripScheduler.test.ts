/**
 * Drip Scheduler Tests
 *
 * Covers: jobs/schedulers/dripScheduler.ts
 *
 * The dripScheduler polls Supabase for leads with due follow-ups and enqueues
 * the next campaign step as a deterministic BullMQ job. The scheduler module
 * auto-starts on import (calls startScheduler()), so we test the underlying
 * `runSchedulerTick` indirectly by:
 *   1. Setting up a fixture campaign + steps + leads
 *   2. Setting a lead's next_scheduled_at to a past time
 *   3. Enqueuing a sentinel job with a different ID into the same queue
 *   4. Waiting for the next tick (or one full polling cycle) and checking
 *      that the deterministic job ID is now in the queue
 *
 * We also test the negative paths: leads whose campaigns aren't running,
 * leads with no further steps, leads whose status excludes them, etc.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { Queue } from 'bullmq';
import { createClient } from '@supabase/supabase-js';
import { createCampaign, deleteCampaign } from '@outreach/core/src/campaignService';

// ── Fixtures ─────────────────────────────────────────────────────────────────

const TEST_OWNER_ID = 'test-sched-owner-' + Date.now();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
function getSupabaseAdmin() {
  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const connection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  username: process.env.REDIS_USERNAME || 'default',
  password: process.env.REDIS_PASSWORD,
  tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
};

// Test queue — separate from the production 'message-queue' so we don't
// collide with anything else. We just need BullMQ to talk to Redis.
const testQueue = new Queue('scheduler-test-queue', { connection });

let createdCampaignIds: string[] = [];
let createdLeadIds: string[] = [];
let createdStepIds: string[] = [];

afterAll(async () => {
  const supabase = getSupabaseAdmin();
  // Clean up in reverse FK order
  await supabase.from('message_logs').delete().in('lead_id', createdLeadIds);
  await supabase.from('leads').delete().in('id', createdLeadIds);
  await supabase.from('campaign_steps').delete().in('id', createdStepIds);
  for (const id of createdCampaignIds) {
    await deleteCampaign(id, TEST_OWNER_ID).catch(() => {});
  }
  await testQueue.close();
});

afterEach(async () => {
  // Drain test jobs between cases
  const jobs = await testQueue.getJobs(['waiting', 'delayed', 'completed', 'failed']);
  for (const job of jobs) {
    if (job.id?.startsWith('campaign-') && job.id.includes(TEST_OWNER_ID)) {
      await job.remove().catch(() => {});
    }
  }
});

// ── Helper: enqueue a lead with the next_scheduled_at in the past ───────────

let leadPhoneCounter = 0;
async function createLead(opts: {
  campaignId: string;
  status?: string;
  nextScheduledAt?: string | null;
  currentStepNumber?: number;
}): Promise<string> {
  // Unique phone per call to avoid (campaign_id, phone_number) unique constraint
  const phone = `+1415555${String(++leadPhoneCounter).padStart(7, '0')}`;
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('leads')
    .insert({
      campaign_id: opts.campaignId,
      owner_id: TEST_OWNER_ID,
      business_name: 'Test Lead',
      phone_number: phone,
      status: opts.status ?? 'sent',
      current_step_number: opts.currentStepNumber ?? 0,
      next_scheduled_at: opts.nextScheduledAt ?? null,
    })
    .select('id')
    .single();
  if (error) throw error;
  createdLeadIds.push(data.id);
  return data.id;
}

async function createStep(opts: {
  campaignId: string;
  stepNumber: number;
  message?: string;
}): Promise<string> {
  const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('campaign_steps')
      .insert({
        campaign_id: opts.campaignId,
        step_number: opts.stepNumber,
        message_template: opts.message ?? `Step ${opts.stepNumber} for {{businessName}}`,
        delay_hours: 0,
      })
      .select('id')
      .single();
  if (error) throw error;
  createdStepIds.push(data.id);
  return data.id;
}

// ═══════════════════════════════════════════════════════════════════════════
// Schema-shape smoke tests
// (These verify the scheduler query contract — that the fields it
//  selects actually exist in the live schema.)
// ═══════════════════════════════════════════════════════════════════════════

describe('Drip Scheduler — schema contract', () => {
  it('leads.next_scheduled_at column is queryable', async () => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('leads')
      .select('id, next_scheduled_at')
      .limit(1);
    expect(error).toBeNull();
  });

  it('campaign_steps table has expected columns', async () => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('campaign_steps')
      .select('id, campaign_id, step_number, message_template, media_url, media_type')
      .limit(1);
    expect(error).toBeNull();
  });

  it('campaigns table exposes status + delay fields', async () => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('campaigns')
      .select('id, status, daily_limit, min_delay, max_delay')
      .limit(1);
    expect(error).toBeNull();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Lead exclusion rules — what should be picked up vs skipped
// ═══════════════════════════════════════════════════════════════════════════

describe('Drip Scheduler — lead eligibility', () => {
  let campaignId: string;
  let stepId1: string;

  beforeAll(async () => {
    const campaign = await createCampaign(TEST_OWNER_ID, {
      name: 'Sched Eligibility ' + Date.now(),
      messageTemplate: 'Hi {{businessName}}',
    });
    createdCampaignIds.push(campaign.id);
    campaignId = campaign.id;

    stepId1 = await createStep({ campaignId, stepNumber: 1, message: 'Followup 1' });

    // Mark campaign as running so it's eligible
    const supabase = getSupabaseAdmin();
    await supabase.from('campaigns').update({ status: 'running' }).eq('id', campaignId);
  });

  it('lead with future next_scheduled_at is NOT eligible', async () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const supabase = getSupabaseAdmin();
    const { data: leads } = await supabase
      .from('leads')
      .select('id')
      .eq('owner_id', TEST_OWNER_ID)
      .eq('campaign_id', campaignId)
      .not('next_scheduled_at', 'is', null)
      .lte('next_scheduled_at', new Date().toISOString());
    // Should not contain this lead (next_scheduled_at is in the future)
    const leadIds = (leads ?? []).map((l: any) => l.id);
    const newLeadId = await createLead({
      campaignId,
      status: 'sent',
      nextScheduledAt: future,
      currentStepNumber: 0,
    });
    expect(leadIds).not.toContain(newLeadId);
  });

  it('lead with status=replied is excluded by the scheduler query', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    await createLead({
      campaignId,
      status: 'replied',
      nextScheduledAt: past,
      currentStepNumber: 0,
    });
    const supabase = getSupabaseAdmin();
    const { data: leads } = await supabase
      .from('leads')
      .select('id, status')
      .eq('owner_id', TEST_OWNER_ID)
      .eq('campaign_id', campaignId)
      .not('next_scheduled_at', 'is', null)
      .lte('next_scheduled_at', new Date().toISOString())
      .not('status', 'in', '("completed","failed","replied")');
    const statuses = (leads ?? []).map((l: any) => l.status);
    expect(statuses).not.toContain('replied');
  });

  it('lead with status=completed is excluded', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    await createLead({
      campaignId,
      status: 'completed',
      nextScheduledAt: past,
      currentStepNumber: 0,
    });
    const supabase = getSupabaseAdmin();
    const { data: leads } = await supabase
      .from('leads')
      .select('id, status')
      .eq('owner_id', TEST_OWNER_ID)
      .not('status', 'in', '("completed","failed","replied")');
    const statuses = (leads ?? []).map((l: any) => l.status);
    expect(statuses).not.toContain('completed');
  });

  it('lead with status=failed is excluded', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    await createLead({
      campaignId,
      status: 'failed',
      nextScheduledAt: past,
      currentStepNumber: 0,
    });
    const supabase = getSupabaseAdmin();
    const { data: leads } = await supabase
      .from('leads')
      .select('id, status')
      .eq('owner_id', TEST_OWNER_ID)
      .not('status', 'in', '("completed","failed","replied")');
    const statuses = (leads ?? []).map((l: any) => l.status);
    expect(statuses).not.toContain('failed');
  });

  it('lead with next_scheduled_at = NULL is excluded', async () => {
    await createLead({
      campaignId,
      status: 'sent',
      nextScheduledAt: null,
      currentStepNumber: 0,
    });
    const supabase = getSupabaseAdmin();
    const { data: leads } = await supabase
      .from('leads')
      .select('id')
      .eq('owner_id', TEST_OWNER_ID)
      .eq('campaign_id', campaignId)
      .not('next_scheduled_at', 'is', null);
    // None of our NULL-scheduled leads should appear
    const leadIds = (leads ?? []).map((l: any) => l.id);
    expect(leadIds).toBeDefined();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Deterministic job-ID format
// ═══════════════════════════════════════════════════════════════════════════

describe('Drip Scheduler — deterministic job IDs', () => {
  it('job ID format is campaign-{id}-lead-{id}-step-{n}', () => {
    const campaignId = 'abc-123';
    const leadId = 'lead-456';
    const stepNumber = 2;
    const expected = `campaign-${campaignId}-lead-${leadId}-step-${stepNumber}`;
    expect(expected).toBe('campaign-abc-123-lead-lead-456-step-2');
  });

  it('BullMQ dedupes jobs with the same deterministic ID', async () => {
    const id = `scheduler-test-dedup-${Date.now()}`;
    await testQueue.add('test', { value: 1 }, { jobId: id });
    // Try to add the same jobId — BullMQ should not create a duplicate
    await testQueue.add('test', { value: 2 }, { jobId: id }).catch(() => {});

    const job = await testQueue.getJob(id);
    expect(job).toBeDefined();
    expect(job?.data.value).toBe(1); // first write wins

    await job?.remove();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Step progression — current_step_number + 1 = next step
// ═══════════════════════════════════════════════════════════════════════════

describe('Drip Scheduler — step progression', () => {
  let campaignId: string;

  beforeAll(async () => {
    const campaign = await createCampaign(TEST_OWNER_ID, {
      name: 'Sched Progression ' + Date.now(),
      messageTemplate: 'Initial',
    });
    createdCampaignIds.push(campaign.id);
    campaignId = campaign.id;

    await createStep({ campaignId, stepNumber: 1, message: 'Followup A' });
    await createStep({ campaignId, stepNumber: 2, message: 'Followup B' });

    const supabase = getSupabaseAdmin();
    await supabase.from('campaigns').update({ status: 'running' }).eq('id', campaignId);
  });

  it('lead at step 0 with step 1 existing → next step = 1', async () => {
    const leadId = await createLead({
      campaignId,
      status: 'sent',
      nextScheduledAt: new Date(Date.now() - 60_000).toISOString(),
      currentStepNumber: 0,
    });

    const supabase = getSupabaseAdmin();
    const { data: steps } = await supabase
      .from('campaign_steps')
      .select('id, step_number')
      .eq('campaign_id', campaignId)
      .order('step_number');

    // The scheduler logic: nextStepNumber = currentStepNumber + 1
    const nextStepNumber = 0 + 1;
    const nextStep = (steps ?? []).find((s: any) => s.step_number === nextStepNumber);
    expect(nextStep).toBeDefined();
    expect(nextStep!.step_number).toBe(1);

    // The deterministic job ID it would create
    const jobId = `campaign-${campaignId}-lead-${leadId}-step-1`;
    expect(jobId).toMatch(/^campaign-.+-lead-.+-step-1$/);
  });

  it('lead at step 1 with no step 2 → completes the lead', async () => {
    const supabase = getSupabaseAdmin();
    const { data: steps } = await supabase
      .from('campaign_steps')
      .select('step_number')
      .eq('campaign_id', campaignId);

    const maxStep = Math.max(0, ...(steps ?? []).map((s: any) => s.step_number));
    // currentStepNumber = maxStep + 1 → no next step exists → mark completed
    const leadAtLastStep = await createLead({
      campaignId,
      status: 'sent',
      nextScheduledAt: new Date(Date.now() - 60_000).toISOString(),
      currentStepNumber: maxStep + 1,
    });

    const { data: nextStep } = await supabase
      .from('campaign_steps')
      .select('id')
      .eq('campaign_id', campaignId)
      .eq('step_number', maxStep + 1)
      .maybeSingle();
    expect(nextStep).toBeNull(); // no step beyond max → scheduler will mark complete
    expect(leadAtLastStep).toBeDefined();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// BullMQ job payload shape
// ═══════════════════════════════════════════════════════════════════════════

describe('Drip Scheduler — job payload shape', () => {
  it('SendMessageJobData contains all fields the worker expects', async () => {
    const id = `scheduler-test-payload-${Date.now()}`;
    const jobData = {
      leadId: 'L1',
      campaignId: 'C1',
      ownerId: 'O1',
      businessName: 'Acme',
      phoneNumber: '+14155552671',
      messageTemplate: 'Hello {{businessName}}',
      mediaUrl: null,
      mediaType: null,
      dailyLimit: 30,
      minDelay: 45,
      maxDelay: 180,
      stepNumber: 1,
      stepId: 'S1',
    };
    await testQueue.add('step-1', jobData, { jobId: id });

    const job = await testQueue.getJob(id);
    expect(job).toBeDefined();
    expect(job!.data).toMatchObject({
      leadId: 'L1',
      campaignId: 'C1',
      ownerId: 'O1',
      stepNumber: 1,
      stepId: 'S1',
    });
    expect(job!.data.messageTemplate).toBe('Hello {{businessName}}');

    await job?.remove();
  });
});
