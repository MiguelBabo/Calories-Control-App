import { describe, expect, it } from 'vitest';
import { addDays, isRealDate, isValidTimeZone, todayIn } from '../src/utils/dates.js';

describe('todayIn', () => {
  // 23:30 on 7 Dec in São Paulo (UTC-3) is already 02:30 on 8 Dec in UTC
  const lateEvening = new Date('2026-12-08T02:30:00Z');

  it("uses the family's time zone, not the server's", () => {
    expect(todayIn('America/Sao_Paulo', lateEvening)).toBe('2026-12-07');
    expect(todayIn('UTC', lateEvening)).toBe('2026-12-08');
  });

  it('flips to the next day at local midnight', () => {
    expect(todayIn('America/Sao_Paulo', new Date('2026-12-08T02:59:59Z'))).toBe('2026-12-07');
    expect(todayIn('America/Sao_Paulo', new Date('2026-12-08T03:00:00Z'))).toBe('2026-12-08');
  });

  it('returns the zero-padded YYYY-MM-DD format', () => {
    expect(todayIn('America/Sao_Paulo', new Date('2026-01-05T15:00:00Z'))).toBe('2026-01-05');
  });
});

describe('isRealDate', () => {
  it.each(['2026-12-07', '2024-02-29', '2026-01-01'])('accepts %s', (value) => {
    expect(isRealDate(value)).toBe(true);
  });

  it.each([
    '2026-02-30',
    '2026-02-29', // not a leap year
    '2026-13-01',
    '2026-00-10',
    '2026-12-32',
    '26-12-07',
    '2026/12/07',
    'ontem',
    '',
    null,
    20261207,
  ])('rejects %j', (value) => {
    expect(isRealDate(value)).toBe(false);
  });
});

describe('addDays', () => {
  it('moves across months and years', () => {
    expect(addDays('2026-12-07', 1)).toBe('2026-12-08');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(addDays('2026-12-07', 0)).toBe('2026-12-07');
  });
});

describe('isValidTimeZone', () => {
  it('validates IANA names', () => {
    expect(isValidTimeZone('America/Sao_Paulo')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus_Mons')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});
