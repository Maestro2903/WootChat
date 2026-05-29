/**
 * Interpolate template variables in a WhatsApp message template.
 *
 * Supported placeholders (case-sensitive):
 *   {{businessName}}  – lead's business name
 *   {{phoneNumber}}   – lead's phone number (E.164)
 *   {{firstName}}     – first word of businessName, or CSV column "first_name"
 *   Any other {{key}} – looked up in the `extra` map; left as-is if missing
 *
 * Multi-variant templates (separated by "---" on its own line) are supported.
 * A random variant is picked and interpolated.
 */

export interface InterpolationVariables {
  businessName?: string;
  phoneNumber?: string;
  firstName?: string;
  [key: string]: string | undefined;
}

/**
 * Pick a random variant from a template that uses "---" as a separator.
 * If no separator exists, returns the whole template as-is.
 */
function pickVariant(template: string): string {
  const variants = template
    .split(/^---$/m)
    .map((v) => v.trim())
    .filter(Boolean);

  if (variants.length === 0) return template.trim();
  if (variants.length === 1) return variants[0];

  const idx = Math.floor(Math.random() * variants.length);
  return variants[idx];
}

/**
 * Derive firstName from businessName (first word) or explicit CSV column.
 */
function deriveFirstName(vars: InterpolationVariables): string {
  if (vars.firstName) return vars.firstName;
  if (vars.businessName) {
    return vars.businessName.trim().split(/\s+/)[0];
  }
  return '';
}

/**
 * Interpolate all {{variable}} placeholders in a template string.
 *
 * @param template  Raw template with optional "---" variant separators.
 * @param variables Map of variable values. Unknown keys fall back to the raw placeholder.
 * @returns Final message string ready to send.
 */
export function interpolateTemplate(
  template: string,
  variables: InterpolationVariables
): string {
  const variant = pickVariant(template);

  const normalizeKey = (k: string) => k.replace(/[\s_\-]/g, '').toLowerCase();

  const normalizedVars: Record<string, string> = {};

  // Spread all input variables first
  Object.entries(variables).forEach(([k, v]) => {
    if (v !== undefined) {
      normalizedVars[normalizeKey(k)] = String(v);
    }
  });

  // Calculate standard derived variables
  const bName = variables.businessName ?? '';
  const pNum = variables.phoneNumber ?? '';
  const fName = deriveFirstName(variables);

  // Set standard keys & aliases to ensure they exist in their normalized form
  const bNameNormalized = normalizeKey('businessName');
  const pNumNormalized = normalizeKey('phoneNumber');
  const fNameNormalized = normalizeKey('firstName');

  if (!normalizedVars[bNameNormalized] && bName) normalizedVars[bNameNormalized] = bName;
  if (!normalizedVars[pNumNormalized] && pNum) normalizedVars[pNumNormalized] = pNum;
  if (!normalizedVars[fNameNormalized] && fName) normalizedVars[fNameNormalized] = fName;

  // Add specific mappings for common standard aliases
  const aliases: Record<string, string> = {
    business_name: bName,
    businessname: bName,
    company: bName,
    company_name: bName,
    companyname: bName,
    phone_number: pNum,
    phonenumber: pNum,
    first_name: fName,
    firstname: fName,
  };

  Object.entries(aliases).forEach(([k, v]) => {
    const nk = normalizeKey(k);
    if (!normalizedVars[nk] && v) {
      normalizedVars[nk] = v;
    }
  });

  // Replace placeholders: support {{var}} and {{var | fallback}}
  return variant.replace(/\{\{([^}]+)\}\}/g, (match, expression: string) => {
    const parts = expression.split('|').map((p) => p.trim());
    const rawKey = parts[0];
    const fallback = parts[1] ?? '';

    const normalizedKey = normalizeKey(rawKey);
    const value = normalizedVars[normalizedKey];

    if (value !== undefined && value !== '') {
      return value;
    }

    // If an explicit fallback is provided, use it
    if (parts.length > 1) {
      return fallback;
    }

    // Otherwise, leave the original placeholder as-is to allow downstream processing or manual inspection
    return match;
  });
}
