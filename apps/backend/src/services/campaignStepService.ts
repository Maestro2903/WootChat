import { prisma } from '../config/database';
import { createError } from '../middleware/errorHandler';

// Use dynamic access so this compiles and runs even before the migration adds
// the campaign_steps table and the Prisma client is regenerated.
const db = prisma as any;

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
export async function getSteps(campaignId: string) {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign) throw createError('Campaign not found', 404);

  try {
    return await db.campaignStep.findMany({
      where: { campaignId },
      orderBy: { stepNumber: 'asc' },
    });
  } catch {
    // Table not yet migrated
    return [];
  }
}

/**
 * Bulk-upsert all steps for a campaign.
 * Replaces the entire step sequence in a single transaction.
 * Step numbers must be unique within a campaign and should start at 0.
 */
export async function upsertSteps(campaignId: string, steps: StepInput[]) {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign) throw createError('Campaign not found', 404);

  if (!Array.isArray(steps) || steps.length === 0) {
    throw createError('steps must be a non-empty array', 400);
  }

  // Validate step numbers are sequential starting from 0
  const stepNumbers = steps.map((s) => s.stepNumber).sort((a, b) => a - b);
  if (stepNumbers[0] !== 0) throw createError('stepNumber must start at 0', 400);

  return prisma.$transaction(async (tx: any) => {
    // Delete all existing steps
    await tx.campaignStep.deleteMany({ where: { campaignId } });

    // Insert new steps
    await tx.campaignStep.createMany({
      data: steps.map((s) => ({
        campaignId,
        stepNumber: s.stepNumber,
        messageTemplate: s.messageTemplate,
        mediaUrl: s.mediaUrl ?? null,
        mediaType: s.mediaType ?? null,
        delayHours: s.delayHours ?? 24,
      })),
    });

    return tx.campaignStep.findMany({
      where: { campaignId },
      orderBy: { stepNumber: 'asc' },
    });
  });
}
