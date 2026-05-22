import { Job, Queue } from 'bullmq';
import IORedis from 'ioredis';
import { getSupabaseAdmin } from './supabase';
import {
  isWithinWorkingHours,
  msUntilNextWorkingHour,
  isDailyLimitReached,
  getRandomDelay,
} from './safetyEngine';
import { generateMessage, addSubtleVariation } from './templateEngine';

// Evolution API config from env
const EVOLUTION_API_URL = process.env.EVOLUTION_API_URL || 'http://localhost:8080';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || '';
const EVOLUTION_INSTANCE_NAME = process.env.EVOLUTION_INSTANCE_NAME || 'outreach-instance';

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const REDIS_USERNAME = process.env.REDIS_USERNAME;
const REDIS_PASSWORD = process.env.REDIS_PASSWORD;
const QUEUE_NAME = 'message-sending';

interface SendMessageJobData {
  leadId: string;
  campaignId: string;
  businessName: string;
  phoneNumber: string;
  messageTemplate: string;
  mediaUrl: string | null;
  mediaType: string | null;
  dailyLimit: number;
  minDelay: number;
  maxDelay: number;
  stepNumber: number;       // 0 = initial, 1 = first follow-up, etc.
  isSingleSend?: boolean;
}

// Lazy-initialised queue reference for scheduling follow-up jobs
let _followupQueue: Queue | null = null;

function getFollowupQueue(): Queue {
  if (!_followupQueue) {
    const connection = new IORedis({
      host: REDIS_HOST,
      port: REDIS_PORT,
      username: REDIS_USERNAME,
      password: REDIS_PASSWORD,
      maxRetriesPerRequest: null,
    });
    _followupQueue = new Queue(QUEUE_NAME, { connection });
  }
  return _followupQueue;
}

/**
 * Process a message sending job.
 */
export async function processMessage(job: Job<SendMessageJobData | { dummy: true; campaignId: string }>): Promise<void> {
  if (job.name === 'wakeup') {
    console.log(`⏰ Worker woken up for campaign ${job.data.campaignId}`);
    return;
  }

  const {
    leadId,
    campaignId,
    businessName,
    phoneNumber,
    messageTemplate,
    mediaUrl,
    mediaType,
    dailyLimit,
    minDelay,
    maxDelay,
    isSingleSend,
    stepNumber = 0,
  } = job.data as SendMessageJobData;

  const supabase = getSupabaseAdmin()!;

  console.log(`📨 Processing job ${job.id} | Lead: ${businessName} (${phoneNumber}) | Step: ${stepNumber}`);

  // ─── Step 1: Check if campaign is still running ───
  const { data: campaign } = await supabase
    .from('campaigns')
    .select('status')
    .eq('id', campaignId)
    .single();

  if (!isSingleSend && (!campaign || campaign.status !== 'running')) {
    console.log(`⏸️  Campaign ${campaignId} is not running. Skipping.`);
    return;
  }

  // ─── Step 2: Check if lead has already replied (abort follow-up chain) ───
  const { data: lead } = await supabase
    .from('leads')
    .select('status, current_step_number')
    .eq('id', leadId)
    .single();

  if (lead?.status === 'replied') {
    console.log(`💬 Lead ${leadId} has replied. Aborting follow-up chain.`);
    return;
  }

  // ─── Step 3: Duplicate check — skip if this step was already processed ───
  if (lead && lead.current_step_number > stepNumber) {
    console.log(`✅ Lead ${leadId} already processed step ${stepNumber}. Skipping.`);
    return;
  }

  // ─── Step 4: Check working hours ───
  if (!isWithinWorkingHours()) {
    const delay = msUntilNextWorkingHour();
    console.log(`🌙 Outside working hours. Re-delaying job by ${Math.round(delay / 60000)} minutes.`);
    await job.moveToDelayed(Date.now() + delay, job.token);
    throw new Error('OUTSIDE_WORKING_HOURS');
  }

  // ─── Step 5: Check daily limit ───
  if (await isDailyLimitReached(campaignId, dailyLimit)) {
    const delay = msUntilNextWorkingHour();
    console.log(`🛑 Daily limit reached for campaign ${campaignId}. Re-delaying to next day.`);
    await job.moveToDelayed(Date.now() + delay, job.token);
    throw new Error('DAILY_LIMIT_REACHED');
  }

  // ─── Step 6: Generate personalized message ───
  const rawMessage = generateMessage(messageTemplate, {
    business_name: businessName,
  });
  const message = addSubtleVariation(rawMessage);

  console.log(`💬 Message for ${businessName} [Step ${stepNumber}]: "${message.substring(0, 50)}..."`);

  // ─── Step 7: Send message via Evolution API ───
  let result: { success: boolean; response?: unknown; error?: string };

  try {
    if (mediaUrl && mediaType) {
      result = await sendMediaViaAPI(phoneNumber, mediaUrl, mediaType, message);
    } else {
      result = await sendTextViaAPI(phoneNumber, message);
    }
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Unknown send error';
    result = { success: false, error: errMsg };
  }

  // ─── Step 8: Log the result ───
  await supabase.from('message_logs').insert({
    lead_id: leadId,
    message,
    status: result.success ? 'sent' : 'failed',
    response: JSON.stringify(result.response || result.error),
  });

  // ─── Step 9: Update lead status ───
  if (result.success) {
    await supabase.from('leads').update({
      status: 'sent',
      last_sent_at: new Date().toISOString(),
      error_message: null,
      current_step_number: stepNumber,
    }).eq('id', leadId);
    
    console.log(`✅ Message sent to ${businessName} (${phoneNumber}) — Step ${stepNumber}`);

    // ─── Step 10: Schedule next follow-up step if one exists ───
    if (!isSingleSend) {
      await scheduleNextStep({
        leadId,
        campaignId,
        businessName,
        phoneNumber,
        dailyLimit,
        minDelay,
        maxDelay,
        currentStepNumber: stepNumber,
      });
    }
  } else {
    await supabase.from('leads').update({
      status: 'failed',
      error_message: result.error || 'Unknown error',
    }).eq('id', leadId);
    
    console.error(`❌ Failed to send to ${businessName}: ${result.error}`);
    throw new Error(result.error);
  }
}

/**
 * Look up the next CampaignStep and enqueue a delayed follow-up job if one exists.
 */
async function scheduleNextStep(params: {
  leadId: string;
  campaignId: string;
  businessName: string;
  phoneNumber: string;
  dailyLimit: number;
  minDelay: number;
  maxDelay: number;
  currentStepNumber: number;
}): Promise<void> {
  const { leadId, campaignId, businessName, phoneNumber, dailyLimit, minDelay, maxDelay, currentStepNumber } = params;

  const nextStepNumber = currentStepNumber + 1;
  const supabase = getSupabaseAdmin()!;

  const { data: nextStep } = await supabase
    .from('campaign_steps')
    .select('*')
    .eq('campaign_id', campaignId)
    .eq('step_number', nextStepNumber)
    .single();

  if (!nextStep) {
    console.log(`🏁 No further steps for lead ${leadId} after step ${currentStepNumber}.`);
    return;
  }

  // Base delay: the configured hours for this step
  const baseDelayMs = nextStep.delay_hours * 3_600_000;
  // Add safety jitter on top (minDelay..maxDelay seconds)
  const jitterMs = getRandomDelay(minDelay, maxDelay);
  const totalDelay = baseDelayMs + jitterMs;

  const jobData: SendMessageJobData = {
    leadId,
    campaignId,
    businessName,
    phoneNumber,
    messageTemplate: nextStep.message_template,
    mediaUrl: nextStep.media_url,
    mediaType: nextStep.media_type,
    dailyLimit,
    minDelay,
    maxDelay,
    stepNumber: nextStepNumber,
  };

  await getFollowupQueue().add(`send-${leadId}-step-${nextStepNumber}`, jobData, {
    delay: totalDelay,
    jobId: `campaign-${campaignId}-lead-${leadId}-step-${nextStepNumber}`,
    attempts: 3,
    backoff: { type: 'exponential', delay: 60_000 },
  });

  console.log(
    `⏰ Scheduled follow-up Step ${nextStepNumber} for lead ${leadId} in ${Math.round(totalDelay / 60_000)} minutes.`
  );
}

/**
 * Send a text message via Evolution API.
 */
async function sendTextViaAPI(
  phoneNumber: string,
  text: string
): Promise<{ success: boolean; response?: unknown; error?: string }> {
  const number = phoneNumber.replace(/^\+/, '');
  const instanceName = encodeURIComponent(EVOLUTION_INSTANCE_NAME);
  const url = `${EVOLUTION_API_URL}/message/sendText/${instanceName}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: EVOLUTION_API_KEY,
    },
    body: JSON.stringify({ number, text }),
  });

  const data = await response.json();

  if (!response.ok) {
    return {
      success: false,
      error: `API ${response.status}: ${JSON.stringify(data)}`,
      response: data,
    };
  }

  return { success: true, response: data };
}

/**
 * Send a media message via Evolution API.
 */
async function sendMediaViaAPI(
  phoneNumber: string,
  mediaUrl: string,
  mediaType: string,
  caption: string
): Promise<{ success: boolean; response?: unknown; error?: string }> {
  const number = phoneNumber.replace(/^\+/, '');
  const endpoint = mediaType === 'image' ? 'sendMedia' : 'sendDocument';
  const instanceName = encodeURIComponent(EVOLUTION_INSTANCE_NAME);
  const url = `${EVOLUTION_API_URL}/message/${endpoint}/${instanceName}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: EVOLUTION_API_KEY,
    },
    body: JSON.stringify({
      number,
      mediatype: mediaType,
      media: mediaUrl,
      caption,
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    return {
      success: false,
      error: `API ${response.status}: ${JSON.stringify(data)}`,
      response: data,
    };
  }

  return { success: true, response: data };
}
