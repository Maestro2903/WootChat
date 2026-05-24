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

  const enriched: Record<string, string> = {
    businessName: variables.businessName ?? '',
    phoneNumber: variables.phoneNumber ?? '',
    firstName: deriveFirstName(variables),
    // Spread any extra CSV columns
    ...Object.fromEntries(
      Object.entries(variables)
        .filter(([k, v]) => v !== undefined && !['businessName', 'phoneNumber', 'firstName'].includes(k))
        .map(([k, v]) => [k, v as string])
    ),
  };

  return variant.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
    const value = enriched[key];
    return value !== undefined ? value : match; // leave unknown placeholders as-is
  });
}
