// ──────────────────────────────────────────
// Safety & Delay Constants
// ──────────────────────────────────────────

/** Minimum delay between messages in seconds */
export const MIN_DELAY_SECONDS = 45;

/** Maximum delay between messages in seconds */
export const MAX_DELAY_SECONDS = 180;

/** Minimum cooldown pause in minutes (every N messages) */
export const COOLDOWN_MIN_MINUTES = 10;

/** Maximum cooldown pause in minutes (every N messages) */
export const COOLDOWN_MAX_MINUTES = 20;

/** Cooldown triggers every N messages (min range) */
export const COOLDOWN_EVERY_MIN = 15;

/** Cooldown triggers every N messages (max range) */
export const COOLDOWN_EVERY_MAX = 20;

/** Hour to start sending (24h format) */
export const WORKING_HOUR_START = 7;

/** Hour to stop sending (24h format) */
export const WORKING_HOUR_END = 23;

/** Default daily message limit for new campaigns */
export const DEFAULT_DAILY_LIMIT = 30;

// ──────────────────────────────────────────
// Warm-up Schedule (daily limits by week)
// ──────────────────────────────────────────

export const WARMUP_SCHEDULE = [
  { week: 1, minDaily: 20, maxDaily: 30 },
  { week: 2, minDaily: 40, maxDaily: 60 },
  { week: 3, minDaily: 60, maxDaily: 80 },
  { week: 4, minDaily: 80, maxDaily: 100 },
];

// ──────────────────────────────────────────
// CSV & Validation Constants
// ──────────────────────────────────────────

/** Required CSV column headers */
export const REQUIRED_CSV_COLUMNS = ['business_name', 'phone_number'];

/** Phone number validation regex — international format with + prefix */
export const PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

/** Maximum CSV file size in bytes (5 MB) */
export const MAX_CSV_SIZE = 5 * 1024 * 1024;

/** Maximum media file size in bytes (10 MB) */
export const MAX_MEDIA_SIZE = 10 * 1024 * 1024;

/** Allowed media MIME types */
export const ALLOWED_MEDIA_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];

// ──────────────────────────────────────────
// Queue Constants
// ──────────────────────────────────────────

/** BullMQ queue name for message sending */
export const MESSAGE_QUEUE_NAME = 'message-sending';

/** Maximum retry attempts for failed jobs */
export const MAX_RETRY_ATTEMPTS = 3;

/** Backoff delay for retries in ms */
export const RETRY_BACKOFF_DELAY = 60000;

// ──────────────────────────────────────────
// Template Constants
// ──────────────────────────────────────────

/** Delimiter for separating template variants */
export const TEMPLATE_VARIANT_DELIMITER = '---';

/** Regex to find template variables like {{business_name}} */
export const TEMPLATE_VARIABLE_REGEX = /\{\{(\w+)\}\}/g;
