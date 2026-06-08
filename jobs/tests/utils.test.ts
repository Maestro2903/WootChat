import { describe, it, expect } from 'vitest';
import { interpolateTemplate } from '@outreach/core/src/utils/interpolate';
import { isValidPhone, normalizeIncomingPhone, toEvolutionNumber } from '@outreach/core/src/utils/phoneValidator';
import { toCamelCase, toSnakeCase } from '@outreach/core/src/utils/dbMapping';

describe('Utils — interpolateTemplate', () => {
  it('interpolates businessName correctly', () => {
    const result = interpolateTemplate('Hello {{businessName}}!', { businessName: 'Acme Corp' });
    expect(result).toBe('Hello Acme Corp!');
  });

  it('interpolates phoneNumber correctly', () => {
    const result = interpolateTemplate('Your number is {{phoneNumber}}', { phoneNumber: '+919999999999' });
    expect(result).toBe('Your number is +919999999999');
  });

  it('derives firstName from businessName', () => {
    const result = interpolateTemplate('Hi {{firstName}}!', { businessName: 'John Doe Enterprises' });
    expect(result).toBe('Hi John!');
  });

  it('leaves unknown placeholders as-is', () => {
    const result = interpolateTemplate('Hello {{unknownVar}}', {});
    expect(result).toBe('Hello {{unknownVar}}');
  });

  it('picks one variant from multi-variant template', () => {
    const template = 'Option A\n---\nOption B\n---\nOption C';
    const result = interpolateTemplate(template, {});
    expect(['Option A', 'Option B', 'Option C']).toContain(result);
  });

  it('handles empty template', () => {
    const result = interpolateTemplate('', { businessName: 'Test' });
    expect(result).toBe('');
  });

  it('handles template with no placeholders', () => {
    const result = interpolateTemplate('Hello world', { businessName: 'Test' });
    expect(result).toBe('Hello world');
  });

  it('handles fallback for missing vars', () => {
    const result = interpolateTemplate('Hi {{businessName}}', {});
    expect(result).toBe('Hi {{businessName}}');
  });

  it('handles special characters in values', () => {
    const result = interpolateTemplate('Hello {{businessName}}', { businessName: 'A&B Co. (Ltd)' });
    expect(result).toBe('Hello A&B Co. (Ltd)');
  });
});

describe('Utils — phoneValidator', () => {
  it('valid E.164 phone passes', () => {
    expect(isValidPhone('+919999999999')).toBe(true);
    expect(isValidPhone('+14155552671')).toBe(true);
    expect(isValidPhone('+441234567890')).toBe(true);
  });

  it('invalid phones fail', () => {
    expect(isValidPhone('919999999999')).toBe(false);     // missing +
    expect(isValidPhone('+1')).toBe(false);                // too short
    expect(isValidPhone('not-a-phone')).toBe(false);       // non-numeric
    expect(isValidPhone('')).toBe(false);                  // empty
    expect(isValidPhone('+123')).toBe(false);              // too short
    expect(isValidPhone('+1234567890123456')).toBe(false); // too long
  });

  it('JID normalized to E.164', () => {
    expect(normalizeIncomingPhone('919884410006@s.whatsapp.net')).toBe('+919884410006');
  });

  it('already-E164 phone passes through', () => {
    expect(normalizeIncomingPhone('+919884410006')).toBe('+919884410006');
  });

  it('handles phone with spaces and dashes', () => {
    expect(normalizeIncomingPhone('+1 (415) 555-2671')).toBe('+1 (415) 555-2671');
  });

  it('toEvolutionNumber strips + prefix', () => {
    expect(toEvolutionNumber('+919999999999')).toBe('919999999999');
  });

  it('toEvolutionNumber handles already formatted', () => {
    expect(toEvolutionNumber('919999999999@s.whatsapp.net')).toBe('919999999999@s.whatsapp.net');
  });
});

describe('Utils — dbMapping', () => {
  it('converts snake_case to camelCase', () => {
    const input = { business_name: 'Acme', phone_number: '+123', created_at: '2024-01-01' };
    const result = toCamelCase(input);
    expect(result).toEqual({ businessName: 'Acme', phoneNumber: '+123', createdAt: '2024-01-01' });
  });

  it('converts camelCase to snake_case', () => {
    const input = { businessName: 'Acme', phoneNumber: '+123', createdAt: '2024-01-01' };
    const result = toSnakeCase(input);
    expect(result).toEqual({ business_name: 'Acme', phone_number: '+123', created_at: '2024-01-01' });
  });

  it('handles null values in camelCase conversion', () => {
    const input = { business_name: null, phone_number: '+123' };
    const result = toCamelCase(input);
    expect(result).toEqual({ businessName: null, phoneNumber: '+123' });
  });

  it('handles arrays in camelCase conversion', () => {
    const input = [
      { business_name: 'Acme', phone_number: '+1' },
      { business_name: 'Beta', phone_number: '+2' },
    ];
    const result = toCamelCase(input);
    expect(result).toEqual([
      { businessName: 'Acme', phoneNumber: '+1' },
      { businessName: 'Beta', phoneNumber: '+2' },
    ]);
  });

  it('preserves non-string values', () => {
    const input = { daily_limit: 30, is_active: true, score: 95.5 };
    const result = toCamelCase(input);
    expect(result).toEqual({ dailyLimit: 30, isActive: true, score: 95.5 });
  });
});
