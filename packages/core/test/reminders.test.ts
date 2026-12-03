import { describe, expect, it } from 'vitest';
import { normaliseOffsets, planReminders, reminderSlots, parseISODate as d } from '../src/index.ts';

const stateOf = (plan: ReturnType<typeof planReminders>) => Object.fromEntries(plan.map((p) => [p.offsetDays, p.state]));

describe('reminderSlots', () => {
  it('computes send dates for 90, 30, 7 and 0 days', () => {
    expect(reminderSlots(d('2026-12-09'))).toEqual([
      { offsetDays: 90, sendOn: '2026-09-10' },
      { offsetDays: 30, sendOn: '2026-11-09' },
      { offsetDays: 7, sendOn: '2026-12-02' },
      { offsetDays: 0, sendOn: '2026-12-09' },
    ]);
  });
  it('cleans custom offsets', () => {
    expect(normaliseOffsets([7, 30, 7, -1, 1.5, 400, 0])).toEqual([30, 7, 0]);
  });
});

describe('planReminders', () => {
  it('sends the reminder whose date is today', () => {
    const plan = planReminders({ expiresOn: d('2026-12-09'), addedOn: d('2026-06-02'), handledOffsets: new Set([90, 30]) }, d('2026-12-02'));
    expect(stateOf(plan)).toEqual({ 90: 'sent', 30: 'sent', 7: 'due', 0: 'scheduled' });
  });

  it('never repeats a reminder that was already sent', () => {
    const plan = planReminders({ expiresOn: d('2026-12-09'), addedOn: d('2026-06-02'), handledOffsets: new Set([90, 30, 7]) }, d('2026-12-03'));
    expect(plan.some((p) => p.state === 'due')).toBe(false);
  });

  it('does not fire old reminders for a document added close to its expiry', () => {
    // Added 20 days before expiry: the 90- and 30-day dates were before it existed.
    const plan = planReminders({ expiresOn: d('2026-12-23'), addedOn: d('2026-12-03') }, d('2026-12-03'));
    expect(stateOf(plan)).toEqual({ 90: 'not_applicable', 30: 'not_applicable', 7: 'scheduled', 0: 'scheduled' });
  });

  it('after missed days, sends only the most recent overdue reminder', () => {
    // Scheduler was down from 1 Nov to 3 Dec: the 30-day and 7-day reminders are both overdue.
    const plan = planReminders({ expiresOn: d('2026-12-09'), addedOn: d('2026-06-02'), handledOffsets: new Set([90]) }, d('2026-12-03'));
    expect(stateOf(plan)).toEqual({ 90: 'sent', 30: 'skipped', 7: 'due', 0: 'scheduled' });
  });

  it('sends the expiry-day reminder on the day itself', () => {
    const plan = planReminders({ expiresOn: d('2026-12-09'), addedOn: d('2026-06-02'), handledOffsets: new Set([90, 30, 7]) }, d('2026-12-09'));
    expect(stateOf(plan)[0]).toBe('due');
  });

  it('a document added on its 7-day reminder date gets that reminder', () => {
    const plan = planReminders({ expiresOn: d('2026-12-10'), addedOn: d('2026-12-03') }, d('2026-12-03'));
    expect(stateOf(plan)[7]).toBe('due');
  });
});
