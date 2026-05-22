import { createClient } from '@/utils/supabase/client';
import { toCamelCase, toSnakeCase } from './dbMapping';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

async function fetchAPI<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`;
  
  // Phase A: Auth Hardening - Inject JWT safely without breaking existing anonymous flow
  let token = null;
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token;
  } catch (err) {
    // Ignore error if client not ready or SSR
  }

  const headers: HeadersInit = {
    ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...options?.headers,
  };

  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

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
  steps: Pick<CampaignStep, 'stepNumber' | 'messageTemplate' | 'mediaUrl' | 'mediaType' | 'delayHours'>[]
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

export async function getLeads(campaignId: string, page = 1, limit = 50) {
  return fetchAPI<{ success: boolean; data: Lead[]; total: number; page: number; totalPages: number }>(
    `/api/leads/${campaignId}?page=${page}&limit=${limit}`
  );
}

export async function getAllLeads(page = 1, limit = 50, search?: string) {
  const params = new URLSearchParams();
  params.append('page', page.toString());
  params.append('limit', limit.toString());
  if (search) params.append('search', search);
  return fetchAPI<{ success: boolean; data: Lead[]; total: number; page: number; totalPages: number }>(
    `/api/leads?${params.toString()}`
  );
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
  return fetchAPI<{ success: boolean }>(`/api/queue/retry/${jobId}`, {
    method: 'POST',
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
  return fetchAPI<{ success: boolean }>(`/api/logs/${leadId}/retry`, {
    method: 'POST',
  });
}

// ──────────────────────────────────────────
// Health API
// ──────────────────────────────────────────

export async function getHealth() {
  return fetchAPI<{ success: boolean; data: { status: string; evolution: { connected: boolean; state?: string } } }>('/api/health');
}

// ──────────────────────────────────────────
// Templates API (Direct Supabase)
// ──────────────────────────────────────────

export async function getTemplates() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { data, error } = await supabase
    .from('templates')
    .select('*')
    .eq('owner_id', user.id)
    .order('updated_at', { ascending: false });

  if (error) throw error;
  return { success: true, data: toCamelCase(data) };
}

export async function getTemplate(id: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { data, error } = await supabase
    .from('templates')
    .select('*')
    .eq('id', id)
    .eq('owner_id', user.id)
    .single();

  if (error && error.code !== 'PGRST116') throw error;
  return { success: true, data: data ? toCamelCase(data) : null };
}

export async function createTemplate(data: { name: string; content: string }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { data: result, error } = await supabase
    .from('templates')
    .insert(toSnakeCase({ ...data, ownerId: user.id }))
    .select()
    .single();

  if (error) throw error;
  return { success: true, data: toCamelCase(result) };
}

export async function updateTemplate(id: string, data: { name?: string; content?: string }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { data: result, error } = await supabase
    .from('templates')
    .update(toSnakeCase(data))
    .eq('id', id)
    .eq('owner_id', user.id)
    .select()
    .single();

  if (error) throw error;
  return { success: true, data: toCamelCase(result) };
}

export async function deleteTemplate(id: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { error } = await supabase
    .from('templates')
    .delete()
    .eq('id', id)
    .eq('owner_id', user.id);

  if (error) throw error;
  return { success: true };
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
  errorMessage: string | null;
  currentStepNumber: number;
  repliedAt: string | null;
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
// These match the NORMALISED objects returned by the backend (not raw Evolution API)
// ──────────────────────────────────────────

/** Normalised chat object — backend resolves all @lid / field-name / dedup issues. */
export interface EvolutionChat {
  id: string;                   // internal CUID (React key)
  remoteJid: string;            // canonical JID for fetching messages
  canonicalPhone: string;       // E.164 digits e.g. "919884410006" — empty for groups
  displayName: string;          // always human-readable, never "Você" or raw @lid
  phoneDisplay: string;         // formatted "+919884410006" or "" for groups
  isGroup: boolean;
  unreadCount: number;
  profilePicUrl: string | null;
  lastMessageText: string;
  lastMessageFromMe: boolean;
  lastMessageTimestamp: number; // Unix ms
  updatedAt: string;
}

export interface EvolutionMessage {
  id: string;
  key: {
    remoteJid: string;
    fromMe: boolean;
    id: string;
    remoteJidAlt?: string;
  };
  pushName?: string | null;
  message?: {
    conversation?: string;
    extendedTextMessage?: { text?: string };
    imageMessage?: { caption?: string; url?: string };
    videoMessage?: { caption?: string };
    documentMessage?: { title?: string };
    audioMessage?: Record<string, unknown>;
    stickerMessage?: Record<string, unknown>;
    reactionMessage?: { text?: string };
  };
  messageType?: string;
  messageTimestamp?: number | string;
  status?: string;
  source?: string;
}

// ──────────────────────────────────────────
// Chats API
// ──────────────────────────────────────────

export async function getChats() {
  return fetchAPI<{ success: boolean; data: EvolutionChat[] }>('/api/chats');
}

export async function getChatMessages(remoteJid: string, limit = 50) {
  return fetchAPI<{ success: boolean; data: EvolutionMessage[] }>(
    `/api/chats/${encodeURIComponent(remoteJid)}/messages?limit=${limit}`
  );
}

export async function markChatRead(remoteJid: string, messageId: string, fromMe: boolean) {
  return fetchAPI<{ success: boolean }>(`/api/chats/${encodeURIComponent(remoteJid)}/read`, {
    method: 'POST',
    body: JSON.stringify({ messageId, fromMe }),
  });
}

export async function sendChatMessage(remoteJid: string, text: string) {
  return fetchAPI<{ success: boolean; data?: unknown }>(
    `/api/chats/${encodeURIComponent(remoteJid)}/send`,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    }
  );
}
