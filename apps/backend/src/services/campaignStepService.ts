import { getSupabaseAdmin } from '../config/supabase';
import { createError } from '../middleware/errorHandler';
import { toCamelCase, toSnakeCase } from '../utils/dbMapping';

export interface StepInput {
  stepNumber: number;
  messageTemplate: string;
  mediaUrl?: string | null;
  mediaType?: string | null;
  delayHours?: number;
}

/**
 * Get all steps for a campaign, ordered by stepNumber.
 */
export async function getSteps(campaignId: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  
  const { data: campaign, error: campaignError } = await supabase
    .from('campaigns')
    .select('id')
    .eq('id', campaignId)
    .eq('owner_id', ownerId)
    .single();

  if (campaignError || !campaign) throw createError('Campaign not found', 404);

  const { data: steps, error: stepsError } = await supabase
    .from('campaign_steps')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('step_number', { ascending: true });

  if (stepsError && stepsError.code !== '42P01') {
    throw stepsError;
  }

  return steps ? toCamelCase(steps) : [];
}

/**
 * Bulk-upsert all steps for a campaign.
 * Replaces the entire step sequence.
 * Step numbers must be unique within a campaign and should start at 0.
 */
export async function upsertSteps(campaignId: string, ownerId: string, steps: StepInput[]) {
  const supabase = getSupabaseAdmin()!;
  
  const { data: campaign, error: campaignError } = await supabase
    .from('campaigns')
    .select('id')
    .eq('id', campaignId)
    .eq('owner_id', ownerId)
    .single();

  if (campaignError || !campaign) throw createError('Campaign not found', 404);

  if (!Array.isArray(steps) || steps.length === 0) {
    throw createError('steps must be a non-empty array', 400);
  }

  // Validate step numbers are sequential starting from 0
  const stepNumbers = steps.map((s) => s.stepNumber).sort((a, b) => a - b);
  if (stepNumbers[0] !== 0) throw createError('stepNumber must start at 0', 400);

  // Delete all existing steps
  const { error: deleteError } = await supabase
    .from('campaign_steps')
    .delete()
    .eq('campaign_id', campaignId);
    
  if (deleteError) throw deleteError;

  // Insert new steps
  const { error: insertError } = await supabase
    .from('campaign_steps')
    .insert(
      steps.map((s) => toSnakeCase({
        ownerId,
        campaignId,
        stepNumber: s.stepNumber,
        messageTemplate: s.messageTemplate,
        mediaUrl: s.mediaUrl ?? null,
        mediaType: s.mediaType ?? null,
        delayHours: s.delayHours ?? 24,
      }))
    );

  if (insertError) throw insertError;

  const { data: finalSteps, error: fetchError } = await supabase
    .from('campaign_steps')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('step_number', { ascending: true });

  if (fetchError) throw fetchError;

  return toCamelCase(finalSteps);
}
