/**
 * Phone number validation and normalization utilities.
 * Uses E.164 format as the canonical form: +[country][number]
 */

const E164_REGEX = /^\+[1-9]\d{6,14}$/;

/**
 * Returns true if the phone number is valid E.164.
 */
export function isValidPhone(phone: string): boolean {
  return E164_REGEX.test(phone);
}

/**
 * Strip +prefix for Evolution API (it expects raw digits).
 */
export function toEvolutionNumber(phone: string): string {
  return phone.replace(/^\+/, '');
}

/**
 * Normalize an incoming JID or phone string from Evolution webhook to E.164.
 * Handles:
 *   - "919884410006@s.whatsapp.net" → "+919884410006"
 *   - "919884410006"                → "+919884410006"
 *   - "+919884410006"               → "+919884410006" (already normalized)
 */
export function normalizeIncomingPhone(raw: string): string {
  // Strip WhatsApp JID suffix
  const stripped = raw.replace(/@.*$/, '').trim();

  // Already E.164?
  if (stripped.startsWith('+')) return stripped;

  // Add + prefix
  return `+${stripped}`;
}
