import { getClerkSupabaseClient } from '@/utils/supabase/browser-singleton';
import { getClerkToken, getClerkUserId, invalidateClerkToken } from '@/utils/clerk/token';
import { toCamelCase, toSnakeCase } from './dbMapping';
import type { EvolutionChat, EvolutionMessage } from './evolution';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';

async function fetchAPI<T>(path: string, options?: RequestInit & { signal?: AbortSignal }): Promise<T> {
  const url = `${API_BASE}${path}`;

  // Inject Clerk JWT for authenticated API requests
  const token = await getClerkToken();

  const headers: HeadersInit = {
    ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...options?.headers,
  };

  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      signal: options?.signal,
    });
  } catch (err: any) {
    console.warn(`[API Connection Warning] Failed to reach ${url}:`, err.message);
    throw new Error(`Connection offline or dev server is restarting. Please verify your connection.`);
  }

  // On 401: cached token may have expired server-side — invalidate and retry once
  if (res.status === 401) {
    invalidateClerkToken();
    const freshToken = await getClerkToken();
    const retryHeaders: HeadersInit = {
      ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...options?.headers,
    };
    if (freshToken) {
      (retryHeaders as Record<string, string>)['Authorization'] = `Bearer ${freshToken}`;
    }
    const retryRes = await fetch(url, { ...options, headers: retryHeaders, signal: options?.signal });
    const retryJson = await retryRes.json();
    if (!retryRes.ok) {
      throw new Error(retryJson.error || `API error: ${retryRes.status}`);
    }
    return retryJson;
  }

  const json = await res.json();

  if (!res.ok) {
    throw new Error(json.error || `API error: ${res.status}`);
  }

  return json;
}

// ──────────────────────────────────────────
// Campaign API
// ──────────────────────────────────────────

export async function getCampaigns() {
  return fetchAPI<{ success: boolean; data: Campaign[] }>('/api/campaigns');
}

export async function getCampaign(id: string) {
  return fetchAPI<{ success: boolean; data: CampaignDetail }>(`/api/campaigns/${id}`);
}

export async function createCampaign(data: CreateCampaignData) {
  return fetchAPI<{ success: boolean; data: Campaign }>('/api/campaigns', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateCampaign(id: string, data: Partial<CreateCampaignData>) {
  return fetchAPI<{ success: boolean; data: Campaign }>(`/api/campaigns/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function startCampaign(id: string) {
  return fetchAPI<{ success: boolean; data: { campaignId: string; enqueuedCount: number; estimatedDurationMs: number } }>(`/api/campaigns/${id}/start`, {
    method: 'POST',
  });
}

export async function pauseCampaign(id: string) {
  return fetchAPI<{ success: boolean }>(`/api/campaigns/${id}/pause`, {
    method: 'POST',
  });
}

export async function resumeCampaign(id: string) {
  return fetchAPI<{ success: boolean }>(`/api/campaigns/${id}/resume`, {
    method: 'POST',
  });
}

export async function resetCampaign(id: string) {
  return fetchAPI<{ success: boolean }>(`/api/campaigns/${id}/reset`, {
    method: 'POST',
  });
}

export async function deleteCampaign(id: string) {
  return fetchAPI<{ success: boolean }>(`/api/campaigns/${id}`, {
    method: 'DELETE',
  });
}

// ──────────────────────────────────────────
// Campaign Steps API
// ──────────────────────────────────────────

export async function getSteps(campaignId: string) {
  return fetchAPI<{ success: boolean; data: CampaignStep[] }>(
    `/api/campaigns/${campaignId}/steps`
  );
}

export async function upsertSteps(
  campaignId: string,
  steps: Pick<CampaignStep, 'stepNumber' | 'messageTemplate' | 'mediaUrl' | 'mediaType' | 'delayHours' | 'scheduledAt'>[]
) {
  return fetchAPI<{ success: boolean; data: CampaignStep[] }>(
    `/api/campaigns/${campaignId}/steps`,
    {
      method: 'PUT',
      body: JSON.stringify({ steps }),
    }
  );
}

// ──────────────────────────────────────────
// Leads API
// ──────────────────────────────────────────

export async function uploadLeads(campaignId: string, formData: FormData) {
  return fetchAPI<{ success: boolean; data: UploadResult }>(`/api/leads/upload/${campaignId}`, {
    method: 'POST',
    body: formData,
  });
}

export async function addLead(campaignId: string, businessName: string, phoneNumber: string) {
  return fetchAPI<{ success: boolean; data: Lead }>('/api/leads', {
    method: 'POST',
    body: JSON.stringify({ campaignId, businessName, phoneNumber }),
  });
}

export async function getLeads(campaignId: string, page = 1, limit = 50) {
  return fetchAPI<{
    success: boolean;
    data: Lead[];
    total: number;
    page: number;
    totalPages: number;
  }>(`/api/leads?campaignId=${campaignId}&page=${page}&limit=${limit}`);
}

export async function getAllLeads(page = 1, limit = 50, search?: string) {
  const qs = new URLSearchParams();
  qs.set('page', String(page));
  qs.set('limit', String(limit));
  if (search) qs.set('search', search);
  return fetchAPI<{
    success: boolean;
    data: Lead[];
    total: number;
    page: number;
    totalPages: number;
  }>(`/api/leads?${qs}`);
}

export async function sendLead(leadId: string, force?: boolean) {
  return fetchAPI<{ success: boolean; data: any }>(`/api/leads/${leadId}/send`, {
    method: 'POST',
    body: JSON.stringify({ force }),
  });
}

export async function deleteLead(leadId: string) {
  return fetchAPI<{ success: boolean; data: any }>(`/api/leads/${leadId}`, {
    method: 'DELETE',
  });
}

// ──────────────────────────────────────────
// Queue API
// ──────────────────────────────────────────

export async function getQueueStats() {
  return fetchAPI<{ success: boolean; data: QueueStats }>('/api/queue/stats');
}

export async function getFailedJobs() {
  return fetchAPI<{ success: boolean; data: FailedJob[] }>('/api/queue/failed');
}

export async function retryJob(jobId: string) {
  return fetchAPI<{ success: boolean; data: any }>('/api/queue/retry', {
    method: 'POST',
    body: JSON.stringify({ jobId }),
  });
}

// ──────────────────────────────────────────
// Message Logs API
// ──────────────────────────────────────────

export async function getMessageLogs(campaignId: string, page = 1) {
  return fetchAPI<{ success: boolean; data: MessageLog[]; total: number; page: number; totalPages: number }>(
    `/api/logs/${campaignId}?page=${page}`
  );
}

export async function retryLead(leadId: string) {
  return fetchAPI<{ success: boolean; data: any }>(`/api/logs/${leadId}/retry`, {
    method: 'POST',
  });
}

// ──────────────────────────────────────────
// Health API
// ──────────────────────────────────────────

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'disconnected';
  evolution: {
    connected: boolean;
    reachable: boolean;
    state: string;
    latencyMs?: number;
  };
  database: {
    connected: boolean;
    latencyMs?: number;
  };
  instance: {
    exists: boolean;
    status: string | null;
    instanceName: string | null;
  };
  checkedAt: string;
}

export async function getHealth(): Promise<{ success: boolean; data: HealthStatus }> {
  return fetchAPI<{ success: boolean; data: HealthStatus }>('/api/health');
}

// ──────────────────────────────────────────
// Templates API (via /api/templates)
// ──────────────────────────────────────────

export async function getTemplates() {
  return fetchAPI<{ success: boolean; data: Template[] }>('/api/templates');
}

export async function getTemplate(id: string) {
  return fetchAPI<{ success: boolean; data: Template | null }>(`/api/templates/${id}`);
}

export async function createTemplate(data: { name: string; content: string }) {
  return fetchAPI<{ success: boolean; data: Template }>('/api/templates', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateTemplate(id: string, data: { name?: string; content?: string }) {
  return fetchAPI<{ success: boolean; data: Template }>(`/api/templates/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteTemplate(id: string) {
  return fetchAPI<{ success: boolean }>(`/api/templates/${id}`, {
    method: 'DELETE',
  });
}

// ──────────────────────────────────────────
// Types
// ──────────────────────────────────────────

export interface Campaign {
  id: string;
  name: string;
  status: string;
  messageTemplate: string;
  mediaUrl: string | null;
  mediaType: string | null;
  dailyLimit: number;
  minDelay: number;
  maxDelay: number;
  createdAt: string;
  updatedAt: string;
  _count?: { leads: number };
  leadStats?: LeadStats;
}

export interface CampaignStep {
  id: string;
  campaignId: string;
  stepNumber: number;
  messageTemplate: string;
  mediaUrl: string | null;
  mediaType: string | null;
  delayHours: number;
  scheduledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignDetail extends Campaign {
  leads: Lead[];
  steps: CampaignStep[];
}

export interface LeadStats {
  total: number;
  pending: number;
  queued: number;
  sent: number;
  failed: number;
  replied: number;
}

export interface Lead {
  id: string;
  campaignId: string;
  businessName: string;
  phoneNumber: string;
  status: string;
  lastSentAt: string | null;
  lastMessageAt: string | null;
  errorMessage: string | null;
  currentStepNumber: number;
  repliedAt: string | null;
  nextScheduledAt: string | null;
  completedAt: string | null;
  stoppedReason: string | null;
  createdAt: string;
}

export interface CreateCampaignData {
  name: string;
  messageTemplate: string;
  mediaUrl?: string;
  mediaType?: string;
  dailyLimit?: number;
  minDelay?: number;
  maxDelay?: number;
}

export interface UploadResult {
  inserted: number;
  skipped: number;
  invalid: { row: number; reason: string }[];
  mediaUrl?: string;
}

export interface QueueStats {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: number;
}

export interface FailedJob {
  id: string;
  name: string;
  data: Record<string, unknown>;
  failedReason: string;
  attemptsMade: number;
  timestamp: number;
}

export interface MessageLog {
  id: string;
  leadId: string;
  message: string;
  status: string;
  sentAt: string;
  response: string | null;
  campaignStepId: string | null;
  evolutionMessageId: string | null;
  errorMessage: string | null;
  metadata: Record<string, unknown> | null;
  lead?: {
    businessName: string;
    phoneNumber: string;
  };
}

export interface Template {
  id: string;
  name: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

// ──────────────────────────────────────────
// Chats / Conversations Types
// Re-exported from evolution.ts to prevent duplication
// ──────────────────────────────────────────

export type { EvolutionChat, EvolutionMessage } from './evolution';


// ──────────────────────────────────────────
// Chats API
// ──────────────────────────────────────────

export async function getChats(signal?: AbortSignal) {
  return fetchAPI<{ success: boolean; data: EvolutionChat[] }>('/api/chats', { signal });
}

export async function getChatMessages(remoteJid: string, limit = 50, signal?: AbortSignal) {
  return fetchAPI<{ success: boolean; data: EvolutionMessage[] }>(
    `/api/chats/${encodeURIComponent(remoteJid)}/messages?limit=${limit}`,
    { signal }
  );
}

export async function markChatRead(remoteJid: string, messageId: string, fromMe: boolean) {
  return fetchAPI<{ success: boolean }>(`/api/chats/${encodeURIComponent(remoteJid)}/read`, {
    method: 'POST',
    body: JSON.stringify({ messageId, fromMe }),
  });
}

export async function sendChatMessage(remoteJid: string, text: string) {
  return fetchAPI<{ success: boolean; data?: unknown }>(`/api/chats/${encodeURIComponent(remoteJid)}/send`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

// ──────────────────────────────────────────
// New Evolution Feature Types
// ──────────────────────────────────────────

export type PresenceType = 'composing' | 'recording' | 'paused' | 'available';

export interface MessageKey {
  remoteJid: string;
  fromMe: boolean;
  id: string;
  participant?: string;
}

export interface WhatsAppNumberCheck {
  number: string;
  exists: boolean;
  jid?: string;
  name?: string;
}

export interface ProfilePicResult {
  profilePictureUrl: string | null;
  number: string;
}

export interface MediaBase64Result {
  base64: string;
  mimetype: string;
  fileName?: string;
}

export interface EvolutionContact {
  id: string;
  remoteJid: string;
  pushName?: string;
  name?: string;
  verifiedName?: string;
  profilePictureUrl?: string;
}

// ──────────────────────────────────────────
// Chat Advanced Features
// ──────────────────────────────────────────

export async function archiveChat(remoteJid: string, archive: boolean, lastMessageKey: MessageKey) {
  return fetchAPI<{ success: boolean; archived: boolean }>(`/api/chats/${encodeURIComponent(remoteJid)}/archive`, {
    method: 'POST',
    body: JSON.stringify({ archive, lastMessageKey }),
  });
}

export async function markChatUnread(remoteJid: string, lastMessageKey: MessageKey) {
  return fetchAPI<{ success: boolean }>(`/api/chats/${encodeURIComponent(remoteJid)}/unread`, {
    method: 'POST',
    body: JSON.stringify({ lastMessageKey }),
  });
}

export async function fetchProfilePic(remoteJid: string) {
  return fetchAPI<{ success: boolean; data: ProfilePicResult }>(`/api/chats/${encodeURIComponent(remoteJid)}/profile-pic`, {
    method: 'POST',
  });
}

export async function sendPresenceUpdate(remoteJid: string, presence: PresenceType, delay?: number) {
  return fetchAPI<{ success: boolean; throttled?: boolean }>(`/api/chats/${encodeURIComponent(remoteJid)}/presence`, {
    method: 'POST',
    body: JSON.stringify({ presence, delay }),
  });
}

// ──────────────────────────────────────────
// Message Advanced Features
// ──────────────────────────────────────────

export async function deleteMessageEveryone(
  remoteJid: string,
  messageId: string,
  fromMe: boolean,
  participant?: string
) {
  return fetchAPI<{ success: boolean; deleted: string }>(`/api/messages/${encodeURIComponent(messageId)}/delete`, {
    method: 'DELETE',
    body: JSON.stringify({ remoteJid, fromMe, participant }),
  });
}

export async function editMessage(remoteJid: string, messageId: string, fromMe: boolean, text: string) {
  return fetchAPI<{ success: boolean; messageId: string }>(`/api/messages/${encodeURIComponent(messageId)}/update`, {
    method: 'POST',
    body: JSON.stringify({ remoteJid, fromMe, text }),
  });
}

export async function getMediaBase64(messageId: string, convertToMp4 = false) {
  return fetchAPI<{ success: boolean; data: MediaBase64Result }>(`/api/messages/${encodeURIComponent(messageId)}/base64`, {
    method: 'POST',
    body: JSON.stringify({ convertToMp4 }),
  });
}

// ──────────────────────────────────────────
// Contacts Features
// ──────────────────────────────────────────

export async function searchContacts(query?: string) {
  return fetchAPI<{ success: boolean; data: EvolutionContact[] }>('/api/contacts/search', {
    method: 'POST',
    body: JSON.stringify({ query }),
  });
}

export async function checkWhatsAppNumbers(numbers: string[]) {
  return fetchAPI<{ success: boolean; data: WhatsAppNumberCheck[] }>('/api/contacts/check-whatsapp', {
    method: 'POST',
    body: JSON.stringify({ numbers }),
  });
}

export async function searchMessages(remoteJid: string, query: string, page = 1) {
  return fetchAPI<{ success: boolean; data: EvolutionMessage[]; total: number }>('/api/messages/search', {
    method: 'POST',
    body: JSON.stringify({ remoteJid, query, page, offset: 20 }),
  });
}


// ──────────────────────────────────────────
// Advanced Message Sending
// ──────────────────────────────────────────

/** Re-export all message payload types for consumers that import from api.ts */
export type {
  MessagePayload,
  TextPayload,
  AudioPayload,
  MediaPayload,
  ButtonsPayload,
  ButtonItem,
  ListPayload,
  ListSection,
  ListRow,
  PollPayload,
  ReactionPayload,
  StickerPayload,
  LocationPayload,
  ContactPayload,
  ContactItem,
  StatusPayload,
  StatusType,
  StatusFont,
} from '@/lib/evolution';

/**
 * Send any message type via the unified /api/messages/send endpoint.
 * Handles all 11 Evolution API message types through a single call.
 */
export async function sendMessage(payload: import('@/lib/evolution').MessagePayload) {
  return fetchAPI<{ success: boolean; data?: unknown }>('/api/messages/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface UploadResult {
  url: string;
  base64: string;
  mimetype: string;
  fileName: string;
  sizeBytes: number;
}

/**
 * Upload a media file to /api/messages/upload.
 * Returns both a relative URL (for production) and a base64 data URI (for local dev).
 */
export async function uploadMedia(
  file: File,
  type: 'audio' | 'media' | 'sticker'
): Promise<{ success: boolean; data: UploadResult }> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('type', type);

  const res = await fetch('/api/messages/upload', {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to upload media');
  }
  return res.json();
}

// ──────────────────────────────────────────
// Analytics API
// ──────────────────────────────────────────

export interface AnalyticsTotals {
  total: number;
  sent: number;
  replied: number;
  failed: number;
  queued: number;
  pending: number;
  completed: number;
}

export interface CampaignAnalytics {
  id: string;
  name: string;
  status: string;
  total: number;
  sent: number;
  replied: number;
  failed: number;
  queued: number;
  pending: number;
}

export interface AnalyticsData {
  totals: AnalyticsTotals;
  campaigns: CampaignAnalytics[];
}

export async function getAnalytics(campaignId?: string) {
  const qs = campaignId ? `?campaignId=${campaignId}` : '';
  return fetchAPI<{ success: boolean; data: AnalyticsData }>(`/api/analytics${qs}`);
}

// ──────────────────────────────────────────
// Campaign Engagement API
// ──────────────────────────────────────────

export interface EngagementLead {
  id: string;
  businessName: string | null;
  phoneNumber: string;
  status: string;
  lastSentAt: string | null;
  createdAt: string;
  campaignId: string;
  campaign: { name: string } | null;
}

export async function getCampaignEngagement(params?: { campaignId?: string; page?: number; limit?: number }) {
  const qs = new URLSearchParams();
  if (params?.campaignId) qs.set('campaignId', params.campaignId);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString() ? `?${qs}` : '';
  return fetchAPI<{ success: boolean; data: EngagementLead[]; total: number; page: number; totalPages: number }>(
    `/api/campaigns/engagement${query}`
  );
}

// ──────────────────────────────────────────
// Campaign Queue API
// ──────────────────────────────────────────

export interface QueueLead {
  id: string;
  businessName: string | null;
  phoneNumber: string;
  status: string;
  nextScheduledAt: string | null;
  currentStepNumber: number;
  campaignId: string;
  campaign: { name: string } | null;
}

export async function getCampaignQueue(params?: { campaignId?: string; page?: number; limit?: number }) {
  const qs = new URLSearchParams();
  if (params?.campaignId) qs.set('campaignId', params.campaignId);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString() ? `?${qs}` : '';
  return fetchAPI<{ success: boolean; data: QueueLead[]; total: number; page: number; totalPages: number }>(
    `/api/campaigns/queue${query}`
  );
}

// ──────────────────────────────────────────
// Campaign Replies API
// ──────────────────────────────────────────

export interface ReplyLead {
  id: string;
  businessName: string | null;
  phoneNumber: string;
  status: string;
  repliedAt: string | null;
  campaignId: string;
  campaign: { name: string } | null;
}

export async function getCampaignReplies(params?: { campaignId?: string; sort?: 'asc' | 'desc'; page?: number; limit?: number }) {
  const qs = new URLSearchParams();
  if (params?.campaignId) qs.set('campaignId', params.campaignId);
  if (params?.sort) qs.set('sort', params.sort);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString() ? `?${qs}` : '';
  return fetchAPI<{ success: boolean; data: ReplyLead[]; total: number; page: number; totalPages: number }>(
    `/api/campaigns/replies${query}`
  );
}

// ──────────────────────────────────────────
// Campaign Reporting API
// ──────────────────────────────────────────

export interface ReportingRow {
  id: string;
  name: string;
  status: string;
  createdAt: string;
  dailyLimit: number;
  total: number;
  sent: number;
  replied: number;
  failed: number;
  replyRate: number;
}

export async function getCampaignReporting() {
  return fetchAPI<{ success: boolean; data: ReportingRow[] }>('/api/campaigns/reporting');
}

// ──────────────────────────────────────────
// Companies API
// ──────────────────────────────────────────

export interface Company {
  id: string;
  name: string;
  website: string | null;
  domain: string | null;
  phone: string | null;
  industry: string | null;
  companySize: string | null;
  linkedinUrl: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  peopleCount?: number;
  createdAt: string;
}

export interface CreateCompanyData {
  name: string;
  website?: string;
  industry?: string;
  companySize?: string;
  linkedinUrl?: string;
  country?: string;
  state?: string;
  city?: string;
}

export async function getCompanies(params?: {
  search?: string;
  sizeFilter?: string;
  industryFilter?: string;
  page?: number;
  limit?: number;
  listId?: string;
}) {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.sizeFilter && params.sizeFilter !== 'all') qs.set('size', params.sizeFilter);
  if (params?.industryFilter && params.industryFilter !== 'all') qs.set('industry', params.industryFilter);
  if (params?.listId) qs.set('listId', params.listId);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString() ? `?${qs}` : '';
  return fetchAPI<{ success: boolean; data: Company[]; total: number; page: number; totalPages: number }>(
    `/api/companies${query}`
  );
}

export async function createCompany(data: CreateCompanyData) {
  return fetchAPI<{ success: boolean; data: Company }>('/api/companies', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function deleteCompany(id: string) {
  return fetchAPI<{ success: boolean }>(`/api/companies/${id}`, {
    method: 'DELETE',
  });
}

export async function bulkDeleteCompanies(ids: string[]) {
  return fetchAPI<{ success: boolean; deleted: number }>('/api/companies/bulk-delete', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
}

export async function getCompanyIndustries() {
  return fetchAPI<{ success: boolean; data: string[] }>('/api/companies/industries');
}

// ──────────────────────────────────────────
// Lists API
// ──────────────────────────────────────────

export interface CustomList {
  id: string;
  name: string;
  type: 'people' | 'company';
  memberCount: number;
  createdAt: string;
}

export async function getLists(type: 'people' | 'company') {
  return fetchAPI<{ success: boolean; data: CustomList[] }>(`/api/lists?type=${type}`);
}

export async function createList(name: string, type: 'people' | 'company') {
  return fetchAPI<{ success: boolean; data: CustomList }>('/api/lists', {
    method: 'POST',
    body: JSON.stringify({ name, type }),
  });
}

export async function deleteList(id: string, type: 'people' | 'company') {
  return fetchAPI<{ success: boolean }>(`/api/lists/${id}?type=${type}`, {
    method: 'DELETE',
  });
}

export async function testSegment(industry?: string, size?: string) {
  return fetchAPI<{ success: boolean; data: { count: number } }>('/api/lists/segment-test', {
    method: 'POST',
    body: JSON.stringify({ industry, size }),
  });
}

// ──────────────────────────────────────────
// Imports History API
// ──────────────────────────────────────────

export interface ImportRecord {
  id: string;
  fileName: string;
  status: string;
  totalRows: number;
  processedRows: number;
  successfulRows: number;
  failedRows: number;
  errorMessage: string | null;
  createdAt: string;
  type: 'people' | 'company';
}

export async function getImportHistory() {
  return fetchAPI<{ success: boolean; data: ImportRecord[] }>('/api/imports/history');
}

export async function deleteImportRecord(importId: string, importType: 'people' | 'company') {
  return fetchAPI<{ success: boolean }>('/api/imports/history', {
    method: 'DELETE',
    body: JSON.stringify({ importId, importType }),
  });
}

export async function clearAllImportHistory() {
  return fetchAPI<{ success: boolean }>('/api/imports/history', {
    method: 'DELETE',
    body: JSON.stringify({}),
  });
}

export interface WizardMetadata {
  campaigns: { id: string; name: string }[];
  lists: { id: string; name: string }[];
}

export async function getImportWizardMetadata(entityType: 'people' | 'company') {
  return fetchAPI<{ success: boolean; data: WizardMetadata }>(
    `/api/imports/wizard-metadata?entityType=${entityType}`
  );
}

// ──────────────────────────────────────────
// Opt-outs API
// ──────────────────────────────────────────

export interface OptOutLead {
  id: string;
  businessName: string | null;
  phoneNumber: string;
  stoppedReason: string | null;
  updatedAt: string;
  campaignId: string;
  campaign: { name: string } | null;
}

export async function getOptOuts(search?: string) {
  const qs = search ? `?search=${encodeURIComponent(search)}` : '';
  return fetchAPI<{ success: boolean; data: OptOutLead[] }>(`/api/opt-outs${qs}`);
}

export async function removeOptOut(leadId: string) {
  return fetchAPI<{ success: boolean }>(`/api/opt-outs/${leadId}`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'remove' }),
  });
}

// ──────────────────────────────────────────
// Instances API
// ──────────────────────────────────────────

export interface WhatsAppInstance {
  id: string;
  instanceName: string;
  status: string;
  evolutionInstanceId: string | null;
  apiToken: string | null;
  phoneNumber: string | null;
  ownerJid: string | null;
  profileName: string | null;
  profilePicUrl: string | null;
}

export async function getInstance() {
  return fetchAPI<{ success: boolean; data: WhatsAppInstance | null }>('/api/instances');
}

export async function upsertInstance(instanceName: string, data: Partial<Omit<WhatsAppInstance, 'id' | 'instanceName'>>) {
  return fetchAPI<{ success: boolean; data: WhatsAppInstance }>(`/api/instances/${instanceName}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteInstance(instanceName: string) {
  return fetchAPI<{ success: boolean }>(`/api/instances/${instanceName}`, {
    method: 'DELETE',
  });
}
export async function getPeople(params?: {
  search?: string;
  companyId?: string;
  tag?: string;
  page?: number;
  limit?: number;
  listId?: string;
}) {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.companyId) qs.set('companyId', params.companyId);
  if (params?.tag) qs.set('tag', params.tag);
  if (params?.listId) qs.set('listId', params.listId);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));

  return fetchAPI<{
    success: boolean;
    data: any[];
    total: number;
    page: number;
    totalPages: number;
  }>(`/api/people?${qs}`);
}

export async function createPerson(data: any) {
  return fetchAPI<{ success: boolean; data: any }>('/api/people', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updatePerson(id: string, data: any) {
  return fetchAPI<{ success: boolean; data: any }>(`/api/people/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deletePeople(ids: string[]) {
  return fetchAPI<{ success: boolean; deleted: number }>('/api/people/bulk-delete', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
}

export async function getPeopleTags() {
  return fetchAPI<{ success: boolean; data: string[] }>('/api/people/tags');
}

export async function stageImport(
  entityType: 'people' | 'company',
  fileName: string,
  rows: string[][],
  columnMappings: Record<number, string>
) {
  return fetchAPI<{ success: boolean; importId: string }>('/api/imports/stage', {
    method: 'POST',
    body: JSON.stringify({ entityType, fileName, rows, columnMappings }),
  });
}

// ──────────────────────────────────────────
// Folders API
// ──────────────────────────────────────────

export interface FolderList {
  id: string;
  name: string;
  type: 'people' | 'company';
  memberCount: number;
  folderId: string | null;
}

export interface Folder {
  id: string;
  ownerId: string;
  name: string;
  createdAt: string;
  lists: FolderList[];
  listCount: number;
}

export async function getFolders() {
  return fetchAPI<{ success: boolean; data: Folder[] }>('/api/folders');
}

export async function createFolder(name: string) {
  return fetchAPI<{ success: boolean; data: Folder }>('/api/folders', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export async function updateFolder(id: string, name: string) {
  return fetchAPI<{ success: boolean; data: Folder }>(`/api/folders/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ name }),
  });
}

export async function deleteFolder(id: string) {
  return fetchAPI<{ success: boolean; data: { success: boolean } }>(`/api/folders/${id}`, {
    method: 'DELETE',
  });
}

export async function getFolderLists(folderId: string) {
  return fetchAPI<{ success: boolean; data: FolderList[] }>(`/api/folders/${folderId}/lists`);
}

export async function enrichImport(
  rows: any[],
  entityType: 'people' | 'company',
  features: { autoCity: boolean; autoIndustry: boolean; autoWebsite: boolean; autoRating: boolean }
) {
  return fetchAPI<{ success: boolean; data: { counts: any } }>('/api/imports/enrich', {
    method: 'POST',
    body: JSON.stringify({ rows, entityType, features }),
  });
}

export async function validateImport(
  rows: any[],
  entityType: 'people' | 'company',
  rules: { verifyPhoneFormat: boolean; removeDuplicates: boolean; skipMissingPhone: boolean; storeEmail: boolean }
) {
  return fetchAPI<{ success: boolean; data: any }>('/api/imports/validate', {
    method: 'POST',
    body: JSON.stringify({ rows, entityType, rules }),
  });
}

export async function processPeopleImport(
  importId: string,
  deduplication: string,
  campaignId: string,
  listId: string,
  tags: string
) {
  const qs = `?importId=${importId}&deduplication=${deduplication}&campaignId=${campaignId}&listId=${listId}&tags=${encodeURIComponent(tags)}`;
  return fetchAPI<{ success: boolean; successCount: number; failedCount: number }>(`/api/imports/people/process${qs}`, {
    method: 'POST',
  });
}

export async function processCompaniesImport(
  importId: string,
  deduplication: string,
  listId: string,
  tags: string
) {
  const qs = `?importId=${importId}&deduplication=${deduplication}&listId=${listId}&tags=${encodeURIComponent(tags)}`;
  return fetchAPI<{ success: boolean; successCount: number; failedCount: number }>(`/api/imports/companies/process${qs}`, {
    method: 'POST',
  });
}

export async function moveContactsToList(payload: {
  entityType: 'people' | 'company';
  folderId?: string;
  newFolderName?: string;
  listId?: string;
  newListName?: string;
  contactIds: string[];
  fromListId?: string;
}) {
  return fetchAPI<{ success: boolean; folderId: string | null; listId: string }>('/api/lists/move-contacts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

