import {
  PHONE_REGEX,
  TEMPLATE_VARIABLE_REGEX,
  WORKING_HOUR_START,
  WORKING_HOUR_END,
} from './constants';

/**
 * Generate a random integer between min and max (inclusive).
 */
export function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Check if the current time is within the allowed sending window.
 * Returns false between WORKING_HOUR_END (11 PM) and WORKING_HOUR_START (7 AM).
 */
export function isWithinWorkingHours(
  now: Date = new Date(),
  start: number = WORKING_HOUR_START,
  end: number = WORKING_HOUR_END
): boolean {
  const hour = now.getHours();
  return hour >= start && hour < end;
}

/**
 * Calculate milliseconds until the next working hour start.
 */
export function msUntilNextWorkingHour(
  now: Date = new Date(),
  start: number = WORKING_HOUR_START
): number {
  const next = new Date(now);

  if (now.getHours() >= start) {
    // Already past start today, so next start is tomorrow
    next.setDate(next.getDate() + 1);
  }

  next.setHours(start, 0, 0, 0);
  return next.getTime() - now.getTime();
}

/**
 * Validate a phone number in international format (+XXXXXXXXXXX).
 */
export function isValidPhoneNumber(phone: string): boolean {
  return PHONE_REGEX.test(phone.trim());
}

/**
 * Normalize a phone number — strip spaces, dashes, parentheses.
 * Ensures it starts with +.
 */
export function formatPhoneNumber(phone: string): string {
  let cleaned = phone.replace(/[\s\-\(\)]/g, '').trim();
  if (!cleaned.startsWith('+')) {
    cleaned = '+' + cleaned;
  }
  return cleaned;
}

/**
 * Replace {{variable}} placeholders in a template with actual values.
 */
export function personalizeMessage(
  template: string,
  variables: Record<string, string>
): string {
  return template.replace(TEMPLATE_VARIABLE_REGEX, (match, key) => {
    return variables[key] !== undefined ? variables[key] : match;
  });
}

/**
 * Pick a random item from an array.
 */
export function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * Sleep for a given number of milliseconds.
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Format a phone number for Evolution API (remove the + prefix).
 * Evolution API expects numbers without the + sign.
 */
export function formatForEvolutionAPI(phone: string): string {
  return phone.replace(/^\+/, '');
}

/**
 * Get a human-readable duration string from milliseconds.
 */
export function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}
