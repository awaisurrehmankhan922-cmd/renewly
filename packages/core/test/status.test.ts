import { describe, expect, it } from 'vitest';
import { describeDaysLeft, getStatus, parseISODate as d } from '../src/index.ts';

const today = d('2026-12-03');

describe('getStatus', () => {
  it('residence visa expired 7 days ago is in its 30-day grace period; fines start on day 31', () => {
    const s = getStatus({ type: 'residence_visa', expiresOn: d('2026-11-26') }, today);
    expect(s.band).toBe('expired');
    expect(s.daysLeft).toBe(-7);
    expect(s.finesStartOn).toBe('2026-12-27');
    expect(s.inGracePeriod).toBe(true);
  });

  it('respects a longer grace period chosen by the user', () => {
    const s = getStatus({ type: 'residence_visa', expiresOn: d('2026-11-26'), graceDays: 90 }, today);
    expect(s.finesStartOn).toBe('2027-02-25');
  });

  it('is no longer in grace once fines have started', () => {
    const s = getStatus({ type: 'residence_visa', expiresOn: d('2026-10-01') }, today);
    expect(s.finesStartOn).toBe('2026-11-01');
    expect(s.inGracePeriod).toBe(false);
  });

  it('has no fine date for documents without a single known rule', () => {
    const s = getStatus({ type: 'trade_licence', expiresOn: d('2026-12-15') }, today);
    expect(s.finesStartOn).toBeNull();
    expect(s.inGracePeriod).toBe(false);
  });

  it.each([
    ['2026-12-03', 'due_30', 0],
    ['2027-01-02', 'due_30', 30],
    ['2027-01-03', 'due_90', 31],
    ['2027-03-03', 'due_90', 90],
    ['2027-03-04', 'ok', 91],
    ['2026-12-02', 'expired', -1],
  ] as const)('expiry %s -> %s (%i days)', (expiry, band, days) => {
    const s = getStatus({ type: 'passport', expiresOn: d(expiry) }, today);
    expect(s.band).toBe(band);
    expect(s.daysLeft).toBe(days);
  });
});

describe('describeDaysLeft', () => {
  it.each([
    [0, 'Expires today'],
    [1, '1 day left'],
    [6, '6 days left'],
    [-1, 'Expired yesterday'],
    [-7, 'Expired 7 days ago'],
  ])('%i -> %s', (n, text) => expect(describeDaysLeft(n)).toBe(text));
});
