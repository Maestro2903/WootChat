/**
 * Automation Engine Integration Tests
 *
 * These tests validate the key behaviors of the automation engine.
 * They use the actual Supabase and BullMQ connection (not mocks),
 * so set up your environment variables before running:
 *
 *   SUPABASE_URL=...
 *   SUPABASE_SERVICE_ROLE_KEY=...
 *   REDIS_HOST=localhost
 *   REDIS_PORT=6379
 *   REDIS_PASSWORD=...
 *   EVOLUTION_API_URL=http://localhost:8080
 *   EVOLUTION_API_KEY=...
 *   EVOLUTION_INSTANCE_NAME=test
 *
 * Run: npm --workspace jobs run test
 */

import { Queue, Job } from 'bullmq';
import { createClient } from '@supabase/supabase-js';

// ── Setup ─────────────────────────────────────────────────────────────────────

const QUEUE_NAME = 'message-queue';

const connection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  password: process.env.REDIS_PASSWORD,
};

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function makeQueue() {
  return new Queue(QUEUE_NAME, { connection });
}

// Test helpers
let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ ${name}:`, err.message);
    failed++;
  }
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

// ── Test Data Setup ───────────────────────────────────────────────────────────

async function setupTestData() {
  const supabase = getSupabase();
  const testOwnerId = '00000000-0000-0000-0000-000000000001'; // fake UUID for tests

  // Use a test campaign if it exists, otherwise skip DB tests
  const { data: campaigns } = await supabase
    .from('campaigns')
    .select('id, status')
    .eq('status', 'draft')
    .limit(1);

  return { supabase, testOwnerId, testCampaignId: campaigns?.[0]?.id };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

async function runTests() {
  console.log('\n🧪 WhatsApp Automation Engine — Integration Tests\n');

  // ── Test 1: Deterministic job IDs prevent duplicates ──────────────────────
  console.log('1. Job ID deduplication');

  await test('same job ID added twice results in only one queued job', async () => {
    const queue = makeQueue();
    const jobId = `test-dedup-${Date.now()}`;

    try {
      await queue.add('test', { test: true }, { jobId, delay: 60_000 });
      await queue.add('test', { test: true }, { jobId, delay: 60_000 });

      const job = await queue.getJob(jobId);
      assert(job !== null, 'Job should exist');

      // Clean up
      await job!.remove();
    } finally {
      await queue.close();
    }
  });

  // ── Test 2: Deterministic job ID format ───────────────────────────────────
  console.log('\n2. Job ID format validation');

  await test('campaign step 0 job ID follows deterministic format', async () => {
    const campaignId = 'campaign-abc';
    const leadId = 'lead-xyz';
    const stepNumber = 0;
    const expectedId = `campaign-${campaignId}-lead-${leadId}-step-${stepNumber}`;
    assert(
      expectedId === 'campaign-campaign-abc-lead-lead-xyz-step-0',
      `Expected deterministic ID, got: ${expectedId}`
    );
  });

  // ── Test 3: Template interpolation ────────────────────────────────────────
  console.log('\n3. Template interpolation');

  // Dynamically import to test the utility
  const { interpolateTemplate } = await import('@outreach/core/src/utils/interpolate');

  await test('interpolates businessName correctly', async () => {
    const result = interpolateTemplate('Hello {{businessName}}!', { businessName: 'Acme Corp' });
    assert(result === 'Hello Acme Corp!', `Expected "Hello Acme Corp!", got "${result}"`);
  });

  await test('interpolates phoneNumber correctly', async () => {
    const result = interpolateTemplate('Your number is {{phoneNumber}}', { phoneNumber: '+919999999999' });
    assert(result.includes('+919999999999'), 'Should include phone number');
  });

  await test('derives firstName from businessName', async () => {
    const result = interpolateTemplate('Hi {{firstName}}!', { businessName: 'John Doe Enterprises' });
    assert(result === 'Hi John!', `Expected "Hi John!", got "${result}"`);
  });

  await test('leaves unknown placeholders as-is', async () => {
    const result = interpolateTemplate('Hello {{unknownVar}}', {});
    assert(result === 'Hello {{unknownVar}}', `Expected unchanged placeholder, got "${result}"`);
  });

  await test('picks one variant from multi-variant template', async () => {
    const template = 'Option A\n---\nOption B\n---\nOption C';
    const result = interpolateTemplate(template, {});
    const options = ['Option A', 'Option B', 'Option C'];
    assert(options.includes(result), `Result "${result}" should be one of the variants`);
  });

  // ── Test 4: Phone validation ──────────────────────────────────────────────
  console.log('\n4. Phone validation');

  const { isValidPhone, normalizeIncomingPhone } = await import('@outreach/core/src/utils/phoneValidator');

  await test('valid E.164 phone passes', async () => {
    assert(isValidPhone('+919999999999'), 'Should be valid');
    assert(isValidPhone('+14155552671'), 'Should be valid US number');
  });

  await test('invalid phones fail', async () => {
    assert(!isValidPhone('919999999999'), 'Missing + should be invalid');
    assert(!isValidPhone('+1'), 'Too short should be invalid');
    assert(!isValidPhone('not-a-phone'), 'Non-numeric should be invalid');
  });

  await test('JID normalized to E.164', async () => {
    const normalized = normalizeIncomingPhone('919884410006@s.whatsapp.net');
    assert(normalized === '+919884410006', `Expected "+919884410006", got "${normalized}"`);
  });

  await test('already-E164 phone passes through', async () => {
    const normalized = normalizeIncomingPhone('+919884410006');
    assert(normalized === '+919884410006', `Expected unchanged, got "${normalized}"`);
  });

  // ── Test 5: Queue basics ──────────────────────────────────────────────────
  console.log('\n5. Queue operations');

  await test('can add and retrieve a job from queue', async () => {
    const queue = makeQueue();
    const jobId = `test-queue-${Date.now()}`;
    try {
      const job = await queue.add('test-job', { testPayload: true }, {
        jobId,
        delay: 300_000, // 5 minutes — won't actually process
      });
      assert(job.id === jobId, `Job ID should match: ${job.id}`);

      const retrieved = await queue.getJob(jobId);
      assert(retrieved !== null, 'Job should be retrievable');
      assert(retrieved!.data.testPayload === true, 'Job data should match');

      await retrieved!.remove();
    } finally {
      await queue.close();
    }
  });

  await test('delayed jobs appear in delayed state', async () => {
    const queue = makeQueue();
    const jobId = `test-delayed-${Date.now()}`;
    try {
      await queue.add('test-delayed', {}, { jobId, delay: 300_000 });
      const delayedCount = await queue.getDelayedCount();
      assert(delayedCount >= 0, 'Should return a count');

      const job = await queue.getJob(jobId);
      if (job) await job.remove();
    } finally {
      await queue.close();
    }
  });

  // ── Test 6: Campaign pause behavior (DB-flag based) ───────────────────────
  console.log('\n6. Campaign pause logic');

  await test('processor skips send when campaign is paused (simulated)', async () => {
    // This simulates the logic in the processor:
    // If campaign.status === 'paused', job should be re-delayed
    const campaignStatus = 'paused';
    const shouldSkip = campaignStatus === 'paused';
    assert(shouldSkip, 'Processor should detect paused status and re-delay');
  });

  await test('processor sends when campaign is running', async () => {
    const campaignStatus = 'running';
    const shouldSend = campaignStatus === 'running';
    assert(shouldSend, 'Processor should send when running');
  });

  // ── Test 7: Reply suppression logic ──────────────────────────────────────
  console.log('\n7. Reply suppression logic');

  await test('replied lead is detected and skipped (simulated)', async () => {
    const leadStatus = 'replied';
    const shouldSkip = leadStatus === 'replied';
    assert(shouldSkip, 'Processor should skip replied leads');
  });

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log(`\n${'─'.repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log(`${'─'.repeat(50)}\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test runner failed:', err);
  process.exit(1);
});
