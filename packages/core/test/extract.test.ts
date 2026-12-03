import { describe, expect, it } from 'vitest';
import { findDateCandidates, guessExpiryDate, maskDocumentNumber } from '../src/index.ts';

describe('guessExpiryDate', () => {
  it('picks the date next to an expiry label over issue and birth dates', () => {
    const text = `RESIDENCE PERMIT\nDate of Birth: 14/03/1990\nIssue Date: 10/12/2024\nExpiry Date: 09/12/2026`;
    expect(guessExpiryDate(text)?.date).toBe('2026-12-09');
  });

  it('reads numeric dates day-first, the UAE format', () => {
    expect(guessExpiryDate('Valid until 05/04/2027')?.date).toBe('2027-04-05');
  });

  it('reads month names', () => {
    expect(guessExpiryDate('Licence valid till 15 Dec 2026')?.date).toBe('2026-12-15');
    expect(guessExpiryDate('Expires: December 15, 2026')?.date).toBe('2026-12-15');
    expect(guessExpiryDate('EXPIRY 18-JAN-2027')?.date).toBe('2027-01-18');
  });

  it('reads year-first dates', () => {
    expect(guessExpiryDate('Contract end date 2027-01-18')?.date).toBe('2027-01-18');
  });

  it('understands Arabic expiry labels', () => {
    const text = 'تاريخ الإصدار 10/12/2024 تاريخ الانتهاء 09/12/2026';
    expect(guessExpiryDate(text)?.date).toBe('2026-12-09');
  });

  it('without labels, prefers the latest date', () => {
    expect(guessExpiryDate('10/12/2024  09/12/2026')?.date).toBe('2026-12-09');
  });

  it('ignores impossible dates', () => {
    expect(findDateCandidates('Expiry 31/02/2027')).toHaveLength(0);
    expect(guessExpiryDate('no dates here')).toBeNull();
  });
});

describe('maskDocumentNumber', () => {
  it('keeps only the last four characters', () => {
    expect(maskDocumentNumber('784-1990-1234567-1')).toBe('•••• 5671');
    expect(maskDocumentNumber('  ')).toBeNull();
  });
});
