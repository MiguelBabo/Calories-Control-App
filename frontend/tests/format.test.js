import { describe, expect, it } from 'vitest';
import { dateTitle, kcalOf, shiftDate, todayISO, waitText } from '../src/lib/format.js';

describe('format', () => {
  it('"today" follows the family time zone, not UTC', () => {
    // 23:30 in Sao Paulo is already the next day in UTC
    expect(todayISO(new Date('2026-12-16T02:30:00Z'))).toBe('2026-12-15');
    expect(todayISO(new Date('2026-12-16T03:30:00Z'))).toBe('2026-12-16');
  });
  it('shifts dates across month and year ends', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('names today, yesterday and tomorrow', () => {
    expect(dateTitle('2026-12-15', '2026-12-15')).toBe('Hoje');
    expect(dateTitle('2026-12-14', '2026-12-15')).toBe('Ontem');
    expect(dateTitle('2026-12-16', '2026-12-15')).toBe('Amanhã');
    expect(dateTitle('2026-12-01', '2026-12-15')).toBe('1 de dezembro');
  });
  it('writes waits in a friendly way', () => {
    expect(waitText(2)).toBe('em instantes');
    expect(waitText(45)).toBe('~45 s');
    expect(waitText(80)).toBe('~1 min 20 s');
    expect(waitText(1800)).toBe('~30 min');
    expect(waitText(null)).toBe('');
  });
  it('previews calories from quantity', () => {
    expect(kcalOf(150, 165)).toBe(247.5);
    expect(kcalOf(null, 100)).toBe(0);
  });
});
