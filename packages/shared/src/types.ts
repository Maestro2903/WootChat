// ──────────────────────────────────────────
// Campaign Types
// ──────────────────────────────────────────

export enum CampaignStatus {
  DRAFT = 'draft',
  RUNNING = 'running',
  PAUSED = 'paused',
  COMPLETED = 'completed',
}

export interface Campaign {
  id: string;
  name: string;
  status: CampaignStatus;
  messageTemplate: string;
  mediaUrl: string | null;
  mediaType: string | null;
  dailyLimit: number;
  minDelay: number;
  maxDelay: number;
  createdAt: string;
  updatedAt: string;
  leads?: Lead[];
  steps?: CampaignStep[];
  _count?: {
    leads: number;
  };
  leadStats?: LeadStatusCounts;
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

export interface LeadStatusCounts {
  total: number;
  pending: number;
  queued: number;
  sent: number;
  failed: number;
  replied: number;
}

export interface CreateCampaignInput {
  name: string;
  messageTemplate: string;
  mediaUrl?: string;
  mediaType?: string;
  dailyLimit?: number;
  minDelay?: number;
  maxDelay?: number;
}

// ──────────────────────────────────────────
// Lead Types
// ──────────────────────────────────────────

export enum LeadStatus {
  PENDING = 'pending',
  QUEUED = 'queued',
  SENT = 'sent',
  FAILED = 'failed',
  REPLIED = 'replied',
}

export interface Lead {
  id: string;
  campaignId: string;
  businessName: string;
  phoneNumber: string;
  status: LeadStatus;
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

export interface CSVRow {
  business_name: string;
  phone_number: string;
}

export interface CSVValidationResult {
  valid: CSVRow[];
  invalid: { row: number; reason: string; data: Record<string, string> }[];
  duplicates: number;
  totalRows: number;
}

// ──────────────────────────────────────────
// Message Log Types
// ──────────────────────────────────────────

export enum MessageLogStatus {
  SENT = 'sent',
  FAILED = 'failed',
}

export interface MessageLog {
  id: string;
  leadId: string;
  message: string;
  status: MessageLogStatus;
  sentAt: string;
  response: string | null;
  campaignStepId: string | null;
  evolutionMessageId: string | null;
  errorMessage: string | null;
  metadata: Record<string, unknown> | null;
}

// ──────────────────────────────────────────
// Queue Types
// ──────────────────────────────────────────

export interface SendMessageJobData {
  leadId: string;
  campaignId: string;
  ownerId: string;
  businessName: string;
  phoneNumber: string;
  messageTemplate: string;
  mediaUrl: string | null;
  mediaType: string | null;
  dailyLimit: number;
  minDelay: number;
  maxDelay: number;
  stepNumber: number;
  stepId?: string;
  isSingleSend?: boolean;
}

export interface QueueStats {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: number;
}

// ──────────────────────────────────────────
// API Response Types
// ──────────────────────────────────────────

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface UploadLeadsResponse {
  campaignId: string;
  inserted: number;
  skipped: number;
  invalid: { row: number; reason: string }[];
  mediaUrl?: string;
}
