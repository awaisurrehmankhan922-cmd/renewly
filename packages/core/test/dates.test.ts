import { describe, expect, it } from 'vitest';
import { addDays, diffDays, formatDisplayDate, isISODate, parseISODate, todayIn } from '../src/index.ts';

const d = parseISODate;

describe('parseISODate', () => {
  it('accepts real dates', () => {
    expect(d('2026-12-09')).toBe('2026-12-09');
    expect(d('2028-02-29')).toBe('2028-02-29'); // leap year
  });
  it.each(['2026-02-30', '2027-02-29', '2026-13-01', '2026-12-9', '09/12/2026', '', '2026-00-10'])('rejects "%s"', (bad) => {
    expect(() => d(bad)).toThrow(RangeError);
    expect(isISODate(bad)).toBe(false);
  });
});

describe('day arithmetic', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays(d('2026-12-09'), 30)).toBe('2027-01-08');
    expect(addDays(d('2026-03-01'), -1)).toBe('2026-02-28');
    expect(addDays(d('2028-03-01'), -1)).toBe('2028-02-29');
  });
  it('counts days between dates', () => {
    expect(diffDays(d('2026-12-03'), d('2026-12-09'))).toBe(6);
    expect(diffDays(d('2026-12-03'), d('2026-11-26'))).toBe(-7);
    expect(diffDays(d('2026-12-03'), d('2027-01-18'))).toBe(46);
  });
});

describe('todayIn', () => {
  it('uses the UAE date, not the server (UTC) date', () => {
    // 21:30 UTC on 3 Dec is already 01:30 on 4 Dec in Dubai (UTC+4).
    const now = new Date('2026-12-03T21:30:00Z');
    expect(todayIn('Asia/Dubai', now)).toBe('2026-12-04');
    expect(todayIn('UTC', now)).toBe('2026-12-03');
  });
});

describe('formatDisplayDate', () => {
  it('prints an unambiguous date', () => {
    expect(formatDisplayDate(d('2026-12-09'))).toBe('09 Dec 2026');
  });
});
