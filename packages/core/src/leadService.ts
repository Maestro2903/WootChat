import { getSupabaseAdmin } from './config/supabase';
import { createError } from './middleware/errorHandler';
import csvParser from 'csv-parser';
import { Readable } from 'stream';
import { messageQueue } from './config/queue';
import type { SendMessageJobData } from '@outreach/shared';
import { uploadMedia } from './storageService';
import { toCamelCase, toSnakeCase } from './utils/dbMapping';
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
  ownerId: string,
  campaignId: string,
  csvFileBuffer: Buffer,
  mediaFile?: {
    buffer: Buffer;
    originalname: string;
    mimetype: string;
  }
): Promise<{
  inserted: number;
  skipped: number;
  invalid: { row: number; reason: string }[];
  mediaUrl?: string;
}> {
  const supabase = getSupabaseAdmin()!;

  // Verify campaign exists
  const { data: campaign, error: campaignError } = await supabase
    .from('campaigns')
    .select('id')
    .eq('id', campaignId)
    .eq('owner_id', ownerId)
    .single();

  if (campaignError || !campaign) {
    throw createError('Campaign not found', 404);
  }

  // Parse CSV
  const validation = await parseCSV(csvFileBuffer);

  if (validation.valid.length === 0) {
    throw createError('No valid leads found in CSV', 400);
  }

  const newPhones = validation.valid.map((l) => l.phoneNumber);

  const { data: conflictingPhones, error: fetchError } = await supabase
    .from('leads')
    .select('phone_number')
    .eq('campaign_id', campaignId)
    .in('phone_number', newPhones);

  if (fetchError) throw fetchError;

  const existingSet = new Set((conflictingPhones || []).map((l: any) => l.phone_number));

  const newLeads = validation.valid.filter((l) => !existingSet.has(l.phoneNumber));
  const skippedDuplicates = validation.valid.length - newLeads.length;

  // Bulk insert leads
  if (newLeads.length > 0) {
    const { error: insertError } = await supabase.from('leads').insert(
      newLeads.map((lead) => toSnakeCase({
        ownerId,
        campaignId,
        businessName: lead.businessName,
        phoneNumber: lead.phoneNumber,
        status: 'pending',
      }))
    );
    if (insertError) throw insertError;
  }

  // Handle media upload
  let mediaUrl: string | undefined;
  if (mediaFile) {
    mediaUrl = await uploadMedia(
      mediaFile.buffer,
      mediaFile.originalname,
      mediaFile.mimetype,
      ownerId
    );
    const mediaType = mediaFile.mimetype.startsWith('image/') ? 'image' : 'document';

    await supabase
      .from('campaigns')
      .update({ media_url: mediaUrl, media_type: mediaType })
      .eq('id', campaignId);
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
  ownerId: string,
  campaignId: string,
  page: number = 1,
  limit: number = 50
) {
  const skip = (page - 1) * limit;
  const supabase = getSupabaseAdmin()!;

  const { data: leads, count, error } = await supabase
    .from('leads')
    .select('*', { count: 'estimated' })
    .eq('campaign_id', campaignId)
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true })
    .range(skip, skip + limit - 1);

  if (error) throw error;

  const total = count || 0;

  return {
    data: toCamelCase(leads || []),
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
  ownerId: string,
  page: number = 1,
  limit: number = 50,
  searchQuery?: string
) {
  const skip = (page - 1) * limit;
  const supabase = getSupabaseAdmin()!;

  let query = supabase
    .from('leads')
    .select(`
      *,
      campaign:campaigns(name)
    `, { count: 'estimated' })
    .eq('owner_id', ownerId);

  if (searchQuery) {
    query = query.or(`business_name.ilike.%${searchQuery}%,phone_number.ilike.%${searchQuery}%`);
  }

  const { data: leads, count, error } = await query
    .order('created_at', { ascending: false })
    .range(skip, skip + limit - 1);

  if (error) throw error;

  const total = count || 0;

  return {
    data: toCamelCase(leads || []),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Parse a CSV file and validate rows.
 */
async function parseCSV(fileBuffer: Buffer): Promise<ValidationResult> {
  return new Promise((resolve, reject) => {
    const valid: { businessName: string; phoneNumber: string }[] = [];
    const invalid: { row: number; reason: string; data: Record<string, string> }[] = [];
    const seenPhones = new Set<string>();
    let rowNum = 0;
    let duplicates = 0;

    const stream = Readable.from(fileBuffer);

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
export async function sendLead(ownerId: string, leadId: string, force: boolean = false) {
  const supabase = getSupabaseAdmin()!;

  const { data: lead, error: leadError } = await supabase
    .from('leads')
    .select(`*, campaign:campaigns(*)`)
    .eq('id', leadId)
    .eq('owner_id', ownerId)
    .single();

  if (leadError || !lead) {
    throw createError('Lead not found', 404);
  }

  if (lead.status === 'sent' && !force) {
    throw createError('Lead has already been sent', 400);
  }

  if (lead.status === 'queued' || lead.status === 'sending') {
    throw createError('Lead is currently being processed', 400);
  }

  const campaign = lead.campaign;

  // Fetch campaign steps
  const { data: steps } = await supabase
    .from('campaign_steps')
    .select('id, step_number, message_template, media_url, media_type')
    .eq('campaign_id', campaign.id)
    .order('step_number', { ascending: true });

  const currentStep = steps?.find((s: any) => s.step_number === (lead.current_step_number ?? 0)) ?? steps?.[0];
  const template = currentStep?.message_template ?? campaign.message_template;
  const mediaUrl = currentStep?.media_url ?? campaign.media_url;
  const mediaType = currentStep?.media_type ?? campaign.media_type;
  const stepId = currentStep?.id;
  const stepNumber = currentStep?.step_number ?? 0;

  // Update lead status
  await supabase
    .from('leads')
    .update({ status: 'queued', error_message: null })
    .eq('id', leadId);

  // Create job payload
  const jobData: SendMessageJobData = {
    leadId: lead.id,
    campaignId: campaign.id,
    ownerId,
    businessName: lead.business_name,
    phoneNumber: lead.phone_number,
    messageTemplate: template,
    mediaUrl: mediaUrl ?? null,
    mediaType: mediaType ?? null,
    dailyLimit: campaign.daily_limit,
    minDelay: campaign.min_delay,
    maxDelay: campaign.max_delay,
    stepNumber,
    stepId,
    isSingleSend: true,
  };

  const delay = (Math.floor(Math.random() * 10) + 5) * 1000;
  const jobId = force
    ? `single-lead-${leadId}-step-${stepNumber}-${Date.now()}`
    : `campaign-${campaign.id}-lead-${leadId}-step-${stepNumber}`;

  await messageQueue.add(`send-${lead.id}-single`, jobData, {
    delay,
    jobId,
  });

  return { leadId: lead.id, status: 'queued' };
}


/**
 * Delete an individual lead.
 */
export async function deleteLead(ownerId: string, leadId: string) {
  const supabase = getSupabaseAdmin()!;

  const { data: lead, error } = await supabase
    .from('leads')
    .select('id')
    .eq('id', leadId)
    .eq('owner_id', ownerId)
    .single();

  if (error || !lead) {
    throw createError('Lead not found', 404);
  }

  await supabase.from('leads').delete().eq('id', leadId);
  
  return { deleted: true, leadId };
}

/**
 * Manually create a single lead.
 */
export async function createLead(
  ownerId: string,
  campaignId: string,
  businessName: string | null,
  phoneNumber: string
) {
  const supabase = getSupabaseAdmin()!;

  // Verify campaign ownership
  const { data: campaign } = await supabase
    .from('campaigns')
    .select('id')
    .eq('id', campaignId)
    .eq('owner_id', ownerId)
    .single();

  if (!campaign) {
    throw createError('Campaign not found', 404);
  }

  const normalized = phoneNumber.trim().replace(/[\s\-\(\)]/g, '');
  const cleanPhone = normalized.startsWith('+') ? normalized : '+' + normalized;

  if (!PHONE_REGEX.test(cleanPhone)) {
    throw createError(`Invalid phone number format. Please use E.164 format, e.g. +14155552671`, 400);
  }

  // Check duplicate
  const { data: existing } = await supabase
    .from('leads')
    .select('id')
    .eq('campaign_id', campaignId)
    .eq('phone_number', cleanPhone)
    .single();

  if (existing) {
    throw createError(`A lead with phone ${cleanPhone} already exists in this campaign`, 409);
  }

  const { data, error } = await supabase
    .from('leads')
    .insert({
      campaign_id: campaignId,
      owner_id: ownerId,
      business_name: businessName?.trim() || null,
      phone_number: cleanPhone,
      status: 'pending',
    })
    .select()
    .single();

  if (error) throw error;
  return toCamelCase(data);
}

