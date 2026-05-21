import { prisma } from '../config/database';
import { createError } from '../middleware/errorHandler';
import csvParser from 'csv-parser';
import { Readable } from 'stream';
import fs from 'fs';
import { messageQueue } from '../config/queue';
import type { SendMessageJobData } from '@outreach/shared';
const PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

interface CSVRow {
  business_name?: string;
  phone_number?: string;
  [key: string]: string | undefined;
}

interface ValidationResult {
  valid: { businessName: string; phoneNumber: string }[];
  invalid: { row: number; reason: string; data: Record<string, string> }[];
  duplicates: number;
}

/**
 * Parse and upload leads from a CSV file.
 */
export async function uploadLeads(
  campaignId: string,
  csvFilePath: string,
  mediaFile?: Express.Multer.File
): Promise<{
  inserted: number;
  skipped: number;
  invalid: { row: number; reason: string }[];
  mediaUrl?: string;
}> {
  // Verify campaign exists
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign) {
    throw createError('Campaign not found', 404);
  }

  // Parse CSV
  const validation = await parseCSV(csvFilePath);

  if (validation.valid.length === 0) {
    throw createError('No valid leads found in CSV', 400);
  }

  // Check for existing leads in this campaign (prevent duplicates)
  const existingPhones = await prisma.lead.findMany({
    where: { campaignId },
    select: { phoneNumber: true },
  });
  const existingSet = new Set(existingPhones.map((l) => l.phoneNumber));

  const newLeads = validation.valid.filter((l) => !existingSet.has(l.phoneNumber));
  const skippedDuplicates = validation.valid.length - newLeads.length;

  // Bulk insert leads
  if (newLeads.length > 0) {
    await prisma.lead.createMany({
      data: newLeads.map((lead) => ({
        campaignId,
        businessName: lead.businessName,
        phoneNumber: lead.phoneNumber,
        status: 'pending',
      })),
      skipDuplicates: true,
    });
  }

  // Handle media upload
  let mediaUrl: string | undefined;
  if (mediaFile) {
    mediaUrl = `/uploads/${mediaFile.filename}`;
    const mediaType = mediaFile.mimetype.startsWith('image/') ? 'image' : 'document';

    await prisma.campaign.update({
      where: { id: campaignId },
      data: { mediaUrl, mediaType },
    });
  }

  // Clean up CSV file after parsing
  try {
    fs.unlinkSync(csvFilePath);
  } catch {
    // Ignore cleanup errors
  }

  return {
    inserted: newLeads.length,
    skipped: skippedDuplicates + validation.duplicates,
    invalid: validation.invalid.map((i) => ({ row: i.row, reason: i.reason })),
    mediaUrl,
  };
}

/**
 * Get leads for a campaign with pagination.
 */
export async function getLeadsByCampaign(
  campaignId: string,
  page: number = 1,
  limit: number = 50
) {
  const skip = (page - 1) * limit;

  const [leads, total] = await Promise.all([
    prisma.lead.findMany({
      where: { campaignId },
      orderBy: { createdAt: 'asc' },
      skip,
      take: limit,
    }),
    prisma.lead.count({ where: { campaignId } }),
  ]);

  return {
    data: leads,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Get all leads globally with pagination and search.
 */
export async function getAllLeads(
  page: number = 1,
  limit: number = 50,
  searchQuery?: string
) {
  const skip = (page - 1) * limit;

  const whereClause = searchQuery
    ? {
        OR: [
          { businessName: { contains: searchQuery, mode: 'insensitive' as any } },
          { phoneNumber: { contains: searchQuery } },
        ],
      }
    : {};

  const [leads, total] = await Promise.all([
    prisma.lead.findMany({
      where: whereClause,
      include: {
        campaign: {
          select: { name: true }
        }
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.lead.count({ where: whereClause }),
  ]);

  return {
    data: leads,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Parse a CSV file and validate rows.
 */
async function parseCSV(filePath: string): Promise<ValidationResult> {
  return new Promise((resolve, reject) => {
    const valid: { businessName: string; phoneNumber: string }[] = [];
    const invalid: { row: number; reason: string; data: Record<string, string> }[] = [];
    const seenPhones = new Set<string>();
    let rowNum = 0;
    let duplicates = 0;

    const stream = fs.createReadStream(filePath);

    stream
      .pipe(csvParser())
      .on('data', (row: CSVRow) => {
        rowNum++;

        const businessName = (row.business_name || '').trim();
        const phoneNumber = normalizePhone((row.phone_number || '').trim());

        // Validate business name
        if (!businessName) {
          invalid.push({ row: rowNum, reason: 'Missing business_name', data: row as Record<string, string> });
          return;
        }

        // Validate phone number
        if (!phoneNumber) {
          invalid.push({ row: rowNum, reason: 'Missing phone_number', data: row as Record<string, string> });
          return;
        }

        if (!PHONE_REGEX.test(phoneNumber)) {
          invalid.push({
            row: rowNum,
            reason: `Invalid phone number format: ${phoneNumber}. Expected international format like +919999999999`,
            data: row as Record<string, string>,
          });
          return;
        }

        // Check for duplicates within the CSV
        if (seenPhones.has(phoneNumber)) {
          duplicates++;
          return;
        }

        seenPhones.add(phoneNumber);
        valid.push({ businessName, phoneNumber });
      })
      .on('end', () => {
        resolve({ valid, invalid, duplicates });
      })
      .on('error', (err) => {
        reject(createError(`CSV parsing error: ${err.message}`, 400));
      });
  });
}

/**
 * Normalize a phone number — strip spaces, dashes, parentheses.
 */
function normalizePhone(phone: string): string {
  let cleaned = phone.replace(/[\s\-\(\)]/g, '');
  if (!cleaned.startsWith('+') && cleaned.length > 0) {
    cleaned = '+' + cleaned;
  }
  return cleaned;
}

/**
 * Send an individual lead (bypass bulk scheduling).
 */
export async function sendLead(leadId: string, force: boolean = false) {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    include: { campaign: true },
  });

  if (!lead) {
    throw createError('Lead not found', 404);
  }

  if (lead.status === 'sent' && !force) {
    throw createError('Lead has already been sent', 400);
  }

  if (lead.status === 'queued' || lead.status === 'sending') {
    throw createError('Lead is currently being processed', 400);
  }

  // Update lead status
  await prisma.lead.update({
    where: { id: leadId },
    data: { status: 'queued', errorMessage: null },
  });

  // Create job payload
  const jobData: SendMessageJobData = {
    leadId: lead.id,
    campaignId: lead.campaignId,
    businessName: lead.businessName,
    phoneNumber: lead.phoneNumber,
    messageTemplate: lead.campaign.messageTemplate,
    mediaUrl: lead.campaign.mediaUrl,
    mediaType: lead.campaign.mediaType,
    dailyLimit: lead.campaign.dailyLimit,
    minDelay: lead.campaign.minDelay,
    maxDelay: lead.campaign.maxDelay,
    isSingleSend: true,
  };

  // Enqueue with a small random delay within safety bounds (e.g., 5-15s for single sends to feel responsive but not instant spam)
  const delay = (Math.floor(Math.random() * (15 - 5 + 1)) + 5) * 1000;

  await messageQueue.add(`send-${lead.id}-single`, jobData, {
    delay,
    jobId: `single-lead-${lead.id}-${Date.now()}`,
  });

  return { leadId: lead.id, status: 'queued' };
}

/**
 * Delete an individual lead.
 */
export async function deleteLead(leadId: string) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) {
    throw createError('Lead not found', 404);
  }

  // Optional: could also check if it's currently running/queued
  await prisma.lead.delete({ where: { id: leadId } });
  
  return { deleted: true, leadId };
}
