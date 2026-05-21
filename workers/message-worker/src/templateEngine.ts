const TEMPLATE_VARIANT_DELIMITER = '---';
const TEMPLATE_VARIABLE_REGEX = /\{\{(\w+)\}\}/g;

/**
 * Parse a message template into variants.
 * Variants are separated by "---" on its own line.
 *
 * Example:
 * "Hey {{business_name}}, noticed your business online...
 * ---
 * Hi {{business_name}} team, I came across your business..."
 *
 * Returns: ["Hey {{business_name}}, noticed...", "Hi {{business_name}} team..."]
 */
export function parseTemplateVariants(template: string): string[] {
  const variants = template
    .split(new RegExp(`^${TEMPLATE_VARIANT_DELIMITER}$`, 'm'))
    .map((v) => v.trim())
    .filter((v) => v.length > 0);

  // If no delimiter found, treat the whole template as a single variant
  return variants.length > 0 ? variants : [template.trim()];
}

/**
 * Pick a random variant from the list.
 */
export function pickRandomVariant(variants: string[]): string {
  return variants[Math.floor(Math.random() * variants.length)];
}

/**
 * Replace {{variable}} placeholders with actual values.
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
 * Generate a personalized message for a lead.
 * Picks a random variant and replaces variables.
 */
export function generateMessage(
  messageTemplate: string,
  variables: Record<string, string>
): string {
  const variants = parseTemplateVariants(messageTemplate);
  const selected = pickRandomVariant(variants);
  return personalizeMessage(selected, variables);
}

/**
 * Add subtle random variations to make messages less identical.
 * Randomly adds/removes punctuation, changes casing, adds spaces.
 */
export function addSubtleVariation(message: string): string {
  const variations = [
    // Sometimes add a trailing space
    () => (Math.random() > 0.5 ? message + ' ' : message),
    // Sometimes add/remove trailing period
    () => {
      if (message.endsWith('.') && Math.random() > 0.5) {
        return message.slice(0, -1);
      }
      if (!message.endsWith('.') && !message.endsWith('!') && !message.endsWith('?') && Math.random() > 0.7) {
        return message + '.';
      }
      return message;
    },
    // Sometimes change exclamation to period
    () => {
      if (Math.random() > 0.7) {
        return message.replace(/!$/, '.');
      }
      return message;
    },
  ];

  // Apply one random variation
  const variation = variations[Math.floor(Math.random() * variations.length)];
  return variation();
}
