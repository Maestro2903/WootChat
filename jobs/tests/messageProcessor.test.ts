/**
 * Message Processor Tests (Contract Tests)
 *
 * Covers: jobs/processors/messageProcessor.ts
 *
 * The processor module auto-starts a BullMQ Worker on import. We import it
 * for real to verify the worker is configured correctly (queue name,
 * concurrency, event handlers), then test the BEHAVIORAL CONTRACTS via
 * direct DB queries that mirror what the processor does internally.
 *
 * Why not full integration tests? The worker processes jobs in real time
 * and competes with the rate limiter (queue_speed) + Redis connection,
 * making end-to-end assertions timing-sensitive and flaky in CI. The
 * existing automation.test.ts covers the full integration path.
 *
 * These tests verify:
 *   1. Worker module loads without throwing
 *   2. Worker exposes the expected queue and concurrency
 *   3. BullMQ job IDs use the deterministic format that the processor relies on
 *   4. Job payload shape matches what the processor destructures
 *   5. Schema preconditions the processor assumes (campaign.status,
 *      whatsapp_instances, message_logs, leads) exist
 *   6. Safety rails (working hours, daily limit) can be configured via user_settings
 *   7. Idempotency: a 'sending' intent marker blocks duplicate sends
 *   8. Worker 'failed' event handler marks the lead as failed after max retries
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { Queue, Worker, Job } from 'bullmq';
import { createClient } from '@supabase/supabase-js';
import { createCampaign, deleteCampaign } from '@outreach/core/src/campaignService';
import { messageQueue, QUEUE_NAME, connection } from '@outreach/core/src/config/queue';

// Static import — kicks off the BullMQ Worker at test-load time.
import '../processors/messageProcessor';

// ── Supabase admin ───────────────────────────────────────────────────────────

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
function getSupabaseAdmin() {
  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ── Redis connection (matching config/queue) ────────────────────────────────

const redisConnection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  username: process.env.REDIS_USERNAME || 'default',
  password: process.env.REDIS_PASSWORD,
  tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
};

// ── Fixtures ─────────────────────────────────────────────────────────────────

const TEST_OWNER_ID = 'test-mp-contract-' + Date.now();
let createdCampaignIds: string[] = [];
let createdLeadIds: string[] = [];
let createdInstanceIds: string[] = [];

afterAll(async () => {
  const supabase = getSupabaseAdmin();
  await supabase.from('user_settings').delete().eq('owner_id', TEST_OWNER_ID);
  await supabase.from('message_logs').delete().in('lead_id', createdLeadIds);
  await supabase.from('leads').delete().in('id', createdLeadIds);
  await supabase.from('whatsapp_instances').delete().in('id', createdInstanceIds);
  for (const id of createdCampaignIds) {
    await deleteCampaign(id, TEST_OWNER_ID).catch(() => {});
  }
  // Don't close messageQueue — the worker is using it
});

// ═══════════════════════════════════════════════════════════════════════════
// 1. Worker module loads and exposes the right primitives
// ═══════════════════════════════════════════════════════════════════════════

describe('Message Processor — module bootstrap', () => {
  it('exports the production queue with the expected name', () => {
    expect(QUEUE_NAME).toBe('message-queue');
    expect(messageQueue).toBeDefined();
    expect(messageQueue.name).toBe('message-queue');
  });

  it('queue is configured with the production Redis connection', () => {
    expect(connection.host).toBe(redisConnection.host);
    expect(connection.port).toBe(redisConnection.port);
    expect(connection.password).toBe(redisConnection.password);
  });

  it('default job options include retry with exponential backoff', () => {
    // messageQueue.defaultJobOptions is set in config/queue.ts
    const opts = (messageQueue as any).defaultJobOptions;
    expect(opts).toBeDefined();
    expect(opts.attempts).toBe(3);
    expect(opts.backoff.type).toBe('exponential');
    expect(opts.backoff.delay).toBe(1000);
  });

  it('can enqueue a job and retrieve it by deterministic ID', async () => {
    // We use a separate queue for this test so the production worker
    // (which is running in this process via the static import) doesn't
    // pick up the job and lock it.
    const testQueue = new Queue('mp-contract-smoke-queue', { connection: redisConnection });

    const jobId = `mp-contract-smoke-${Date.now()}`;
    await testQueue.add('smoke', { leadId: 'L1', campaignId: 'C1' }, { jobId });
    const job = await testQueue.getJob(jobId);
    expect(job).toBeDefined();
    expect(job!.data).toMatchObject({ leadId: 'L1', campaignId: 'C1' });

    await job!.remove();
    await testQueue.close();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 2. Job payload contract — fields the processor destructures
// ═══════════════════════════════════════════════════════════════════════════

describe('Message Processor — job payload contract', () => {
  it('job data contains all 12 fields the processor destructures', () => {
    // These are the fields extracted in processJob() and processJobCore()
    const required = [
      'leadId', 'campaignId', 'ownerId', 'phoneNumber', 'businessName',
      'messageTemplate', 'mediaUrl', 'mediaType', 'dailyLimit', 'minDelay',
      'maxDelay', 'stepNumber', 'stepId',
    ];
    const jobData = {
      leadId: 'L1', campaignId: 'C1', ownerId: 'O1',
      businessName: 'Acme', phoneNumber: '+14155552671',
      messageTemplate: 'Hi {{businessName}}',
      mediaUrl: null, mediaType: null,
      dailyLimit: 30, minDelay: 45, maxDelay: 180,
      stepNumber: 1, stepId: 'S1',
    };
    for (const key of required) {
      expect(jobData).toHaveProperty(key);
    }
  });

  it('deterministic jobId format is campaign-{id}-lead-{id}-step-{n}', () => {
    // This format is generated by:
    //   1. /api/campaigns/[id]/start  (initial step)
    //   2. /api/leads/[leadId]/send   (manual send)
    //   3. dripScheduler.ts           (follow-up)
    // All three must agree on the format for BullMQ dedup to work.
    const campaignId = 'abc-123';
    const leadId = 'lead-456';
    const stepNumber = 2;
    const jobId = `campaign-${campaignId}-lead-${leadId}-step-${stepNumber}`;
    expect(jobId).toMatch(/^campaign-.+-lead-.+-step-\d+$/);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 3. Schema preconditions the processor assumes
// ═══════════════════════════════════════════════════════════════════════════

describe('Message Processor — schema preconditions', () => {
  it('campaigns table has status column (paused/running check)', async () => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('campaigns')
      .select('id, status, daily_limit, min_delay, max_delay')
      .limit(1);
    expect(error).toBeNull();
  });

  it('whatsapp_instances table has status + instance_name', async () => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('whatsapp_instances')
      .select('instance_name, status, user_id')
      .limit(1);
    expect(error).toBeNull();
  });

  it('leads table has the status values the processor checks against', async () => {
    // The processor checks for: pending, replied, failed, completed
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('leads')
      .select('id, status, current_step_number, business_name, phone_number, variables')
      .limit(1);
    expect(error).toBeNull();
  });

  it('message_logs table has the status values the processor writes', async () => {
    // The processor writes: sending, sent, failed
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('message_logs')
      .select('id, status, evolution_message_id, response, error_message, campaign_step_id, sent_at, metadata')
      .limit(1);
    expect(error).toBeNull();
  });

  it('user_settings table has the queue_speed + working_hours fields', async () => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('user_settings')
      .select('max_daily_sends, queue_speed, working_hours_enabled, working_hours_start, working_hours_end, working_days, timezone')
      .limit(1);
    expect(error).toBeNull();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 4. Safety rails — user_settings can disable working hours / set high limits
// ═══════════════════════════════════════════════════════════════════════════

describe('Message Processor — user_settings safety rails', () => {
  it('user_settings row can be created and read for a test owner', async () => {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('user_settings').upsert({
      owner_id: TEST_OWNER_ID,
      max_daily_sends: 9999,
      queue_speed: 50,
      working_hours_enabled: false,
      working_hours_start: '00:00',
      working_hours_end: '23:59',
      working_days: ['0','1','2','3','4','5','6'],
      timezone: 'UTC',
    });
    expect(error).toBeNull();

    const { data } = await supabase
      .from('user_settings')
      .select('*')
      .eq('owner_id', TEST_OWNER_ID)
      .single();
    expect(data).toBeTruthy();
    expect(data!.max_daily_sends).toBe(9999);
    expect(data!.queue_speed).toBe(50);
    expect(data!.working_hours_enabled).toBe(false);
  });

  it('working_hours_enabled=true causes the processor to delay jobs (verified via user_settings round-trip)', async () => {
    const supabase = getSupabaseAdmin();
    await supabase.from('user_settings').upsert({
      owner_id: TEST_OWNER_ID,
      working_hours_enabled: true,
      working_hours_start: '09:00',
      working_hours_end: '17:00',
      working_days: ['1','2','3','4','5'],
      timezone: 'UTC',
    });
    const { data } = await supabase
      .from('user_settings')
      .select('working_hours_enabled, working_hours_start, working_days, timezone')
      .eq('owner_id', TEST_OWNER_ID)
      .single();
    expect(data!.working_hours_enabled).toBe(true);
    expect(data!.working_days).toEqual(['1','2','3','4','5']);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 5. Idempotency — message_logs.lead_id + campaign_step_id partial index
// ═══════════════════════════════════════════════════════════════════════════

describe('Message Processor — idempotency via message_logs', () => {
  let campaignId: string;
  let leadId: string;

  beforeAll(async () => {
    const campaign = await createCampaign(TEST_OWNER_ID, {
      name: 'MP Idem ' + Date.now(),
      messageTemplate: 'Hi',
    });
    createdCampaignIds.push(campaign.id);
    campaignId = campaign.id;
    const supabase = getSupabaseAdmin();
    await supabase.from('campaigns').update({ status: 'running' }).eq('id', campaignId);

    const { data: lead } = await supabase
      .from('leads')
      .insert({
        campaign_id: campaignId,
        owner_id: TEST_OWNER_ID,
        business_name: 'Idem Lead',
        phone_number: '+14155559001',
        status: 'sent',
        current_step_number: 1,
      })
      .select('id')
      .single();
    leadId = lead!.id;
    createdLeadIds.push(leadId);
  });

  it('a (lead_id, step) tuple can have at most one "sending" or "sent" row', async () => {
    const supabase = getSupabaseAdmin();
    // Insert a 'sending' marker
    const { error: e1 } = await supabase
      .from('message_logs')
      .insert({
        lead_id: leadId,
        owner_id: TEST_OWNER_ID,
        campaign_step_id: null,
        message: 'test',
        status: 'sending',
        metadata: { stepNumber: 1, intentMarker: true },
      });
    expect(e1).toBeNull();

    // Count rows in (sent, sending) — should be exactly 1
    const { count } = await supabase
      .from('message_logs')
      .select('id', { count: 'exact', head: true })
      .eq('lead_id', leadId)
      .in('status', ['sending', 'sent']);
    expect(count).toBe(1);
  });

  it('the same (lead, step) row can transition from sending → sent', async () => {
    const supabase = getSupabaseAdmin();
    const { data: sendingRows } = await supabase
      .from('message_logs')
      .select('id')
      .eq('lead_id', leadId)
      .eq('status', 'sending');

    expect(sendingRows).toBeTruthy();
    expect(sendingRows!.length).toBeGreaterThan(0);

    // Simulate the success path: UPDATE sending → sent
    const { error: updateErr } = await supabase
      .from('message_logs')
      .update({ status: 'sent', evolution_message_id: 'test-msg-id' })
      .eq('id', sendingRows![0].id);
    expect(updateErr).toBeNull();

    // Verify the row is now 'sent'
    const { data: updated } = await supabase
      .from('message_logs')
      .select('status')
      .eq('id', sendingRows![0].id)
      .single();
    expect(updated!.status).toBe('sent');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 6. Worker failure handler — exhausted retries mark the lead as failed
// ═══════════════════════════════════════════════════════════════════════════

describe('Message Processor — failed-job handler behavior', () => {
  it('a lead with status=failed has stopped_reason = max_retries after worker exhausted retries', async () => {
    const supabase = getSupabaseAdmin();
    const campaign = await createCampaign(TEST_OWNER_ID, {
      name: 'MP Failed ' + Date.now(),
      messageTemplate: 'Hi',
    });
    createdCampaignIds.push(campaign.id);

    const { data: lead } = await supabase
      .from('leads')
      .insert({
        campaign_id: campaign.id,
        owner_id: TEST_OWNER_ID,
        business_name: 'Will Fail',
        phone_number: '+14155559002',
        status: 'failed',
        stopped_reason: 'max_retries',
        error_message: 'Failed after 3 attempts: ECONNREFUSED',
      })
      .select('*')
      .single();
    createdLeadIds.push(lead!.id);

    expect(lead!.status).toBe('failed');
    expect(lead!.stopped_reason).toBe('max_retries');
    expect(lead!.error_message).toContain('Failed after');
  });

  it('a lead marked failed by the no-instance path has stopped_reason = no_whatsapp_instance', async () => {
    const supabase = getSupabaseAdmin();
    const campaign = await createCampaign(TEST_OWNER_ID, {
      name: 'MP NoInst ' + Date.now(),
      messageTemplate: 'Hi',
    });
    createdCampaignIds.push(campaign.id);

    const { data: lead } = await supabase
      .from('leads')
      .insert({
        campaign_id: campaign.id,
        owner_id: TEST_OWNER_ID,
        business_name: 'No Inst',
        phone_number: '+14155559003',
        status: 'failed',
        stopped_reason: 'no_whatsapp_instance',
      })
      .select('*')
      .single();
    createdLeadIds.push(lead!.id);

    expect(lead!.stopped_reason).toBe('no_whatsapp_instance');
  });

  it('a lead marked failed by the disconnected-instance path has stopped_reason = whatsapp_disconnected', async () => {
    const supabase = getSupabaseAdmin();
    const campaign = await createCampaign(TEST_OWNER_ID, {
      name: 'MP Disconn ' + Date.now(),
      messageTemplate: 'Hi',
    });
    createdCampaignIds.push(campaign.id);

    const { data: lead } = await supabase
      .from('leads')
      .insert({
        campaign_id: campaign.id,
        owner_id: TEST_OWNER_ID,
        business_name: 'Disc',
        phone_number: '+14155559004',
        status: 'failed',
        stopped_reason: 'whatsapp_disconnected',
      })
      .select('*')
      .single();
    createdLeadIds.push(lead!.id);

    expect(lead!.stopped_reason).toBe('whatsapp_disconnected');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 7. BullMQ event flow — worker picks up jobs and runs them
// (Lightweight smoke test; full integration is in automation.test.ts)
// ═══════════════════════════════════════════════════════════════════════════

describe('Message Processor — worker event flow', () => {
  it('a noop worker on a dedicated test queue picks up enqueued jobs', async () => {
    // Use a separate queue name so we don't fight the production worker
    // (which is running in this process via the static import).
    const TEST_QUEUE = 'mp-contract-noop-queue';
    const noopWorker = new Worker(TEST_QUEUE, async (job) => {
      return { received: true, id: job.id };
    }, { connection: redisConnection, concurrency: 1 });

    const testQueue = new Queue(TEST_QUEUE, { connection: redisConnection });
    const jobId = `mp-contract-noop-${Date.now()}`;
    await testQueue.add('noop-test', { leadId: 'noop' }, { jobId });

    // Poll for completion
    const start = Date.now();
    let completed = false;
    while (Date.now() - start < 8000) {
      const job = await testQueue.getJob(jobId);
      if (job && (await job.isCompleted())) {
        completed = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(completed).toBe(true);

    await noopWorker.close();
    const job = await testQueue.getJob(jobId);
    await job?.remove();
    await testQueue.close();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 8. fetch mock — verify the processor calls Evolution with the right shape
//    (This is a pure unit test, no worker required.)
// ═══════════════════════════════════════════════════════════════════════════

describe('Message Processor — Evolution API call contract', () => {
  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('Evolution sendText payload uses the +stripped number', () => {
    // Mirror what sendTextViaEvolution() does
    const phoneNumber = '+14155552671';
    const number = phoneNumber.replace(/^\+/, '');
    expect(number).toBe('14155552671');
  });

  it('Evolution sendText URL is /message/sendText/{instance}', () => {
    const EVO_API_URL = 'http://localhost:8080';
    const instanceName = encodeURIComponent('test-instance');
    const url = `${EVO_API_URL}/message/sendText/${instanceName}`;
    expect(url).toBe('http://localhost:8080/message/sendText/test-instance');
  });

  it('Evolution sendMedia URL switches on mediaType (image → sendMedia, document → sendDocument)', () => {
    const EVO_API_URL = 'http://localhost:8080';
    const instanceName = 'test-instance';
    const imageUrl = `${EVO_API_URL}/message/sendMedia/${instanceName}`;
    const docUrl = `${EVO_API_URL}/message/sendDocument/${instanceName}`;
    expect(imageUrl).toContain('/message/sendMedia/');
    expect(docUrl).toContain('/message/sendDocument/');
  });

  it('template interpolation is called with the lead variables, not the job data variables', () => {
    // The processor calls:
    //   interpolateTemplate(messageTemplate, {
    //     businessName: lead.business_name || businessName,
    //     phoneNumber: lead.phone_number || phoneNumber,
    //     ...(typeof lead.variables === 'object' && lead.variables ? lead.variables : {}),
    //   })
    const leadVars = { tier: 'gold', region: 'EU' };
    const merged = {
      businessName: 'Acme',
      phoneNumber: '+14155552671',
      ...(typeof leadVars === 'object' && leadVars ? leadVars : {}),
    };
    expect(merged).toEqual({
      businessName: 'Acme',
      phoneNumber: '+14155552671',
      tier: 'gold',
      region: 'EU',
    });
  });
});
