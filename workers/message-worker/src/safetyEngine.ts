import { getSupabaseAdmin } from './supabase';

const WORKING_HOUR_START = parseInt(process.env.WORKING_HOUR_START || '7', 10);
const WORKING_HOUR_END = parseInt(process.env.WORKING_HOUR_END || '23', 10);

/**
 * Check if current time is within allowed sending hours.
 */
export function isWithinWorkingHours(): boolean {
  const now = new Date();
  const hour = now.getHours();
  return hour >= WORKING_HOUR_START && hour < WORKING_HOUR_END;
}

/**
 * Calculate milliseconds until the next working hour window opens.
 */
export function msUntilNextWorkingHour(): number {
  const now = new Date();
  const next = new Date(now);

  if (now.getHours() >= WORKING_HOUR_START) {
    // Past start today → next start is tomorrow
    next.setDate(next.getDate() + 1);
  }

  next.setHours(WORKING_HOUR_START, 0, 0, 0);
  return next.getTime() - now.getTime();
}

/**
 * Get the count of messages sent today for a campaign.
 */
export async function getDailySentCount(campaignId: string): Promise<number> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const supabase = getSupabaseAdmin()!;
  const { count } = await supabase
    .from('leads')
    .select('*', { count: 'exact', head: true })
    .eq('campaign_id', campaignId)
    .eq('status', 'sent')
    .gte('last_sent_at', startOfDay.toISOString());

  return count || 0;
}

/**
 * Check if the daily limit has been reached.
 */
export async function isDailyLimitReached(
  campaignId: string,
  dailyLimit: number
): Promise<boolean> {
  const sentToday = await getDailySentCount(campaignId);
  return sentToday >= dailyLimit;
}

/**
 * Determine if a cooldown pause should happen based on message index.
 * Every 15-20 messages, take a 10-20 minute break.
 */
export function shouldCooldown(messageIndex: number): boolean {
  if (messageIndex === 0) return false;
  const interval = randomBetween(15, 20);
  return messageIndex % interval === 0;
}

/**
 * Get a random cooldown duration in milliseconds (10-20 minutes).
 */
export function getCooldownDelay(): number {
  return randomBetween(10, 20) * 60 * 1000;
}

/**
 * Get a random delay between messages in milliseconds.
 */
export function getRandomDelay(min: number, max: number): number {
  return randomBetween(min, max) * 1000;
}

/**
 * Check if this lead has already been sent a message (duplicate prevention).
 */
export async function hasAlreadyBeenSent(leadId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin()!;
  const { data: lead } = await supabase
    .from('leads')
    .select('status')
    .eq('id', leadId)
    .single();
    
  return lead?.status === 'sent';
}

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
