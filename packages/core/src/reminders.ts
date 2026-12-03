import { addDays, diffDays, type ISODate } from './dates.ts';

/** Days before expiry when a reminder goes out. 0 = on the expiry day itself. */
export const DEFAULT_REMINDER_OFFSETS = [90, 30, 7, 0] as const;

export interface ReminderSlot {
  offsetDays: number;
  sendOn: ISODate;
}

export type ReminderState = 'sent' | 'skipped' | 'due' | 'scheduled' | 'not_applicable';

export interface ReminderPlanItem extends ReminderSlot {
  state: ReminderState;
}

/** Normalises offsets: integers 0..365, unique, largest (earliest) first. */
export function normaliseOffsets(offsets: readonly number[]): number[] {
  const clean = offsets.filter((o) => Number.isInteger(o) && o >= 0 && o <= 365);
  return [...new Set(clean)].sort((a, b) => b - a);
}

export function reminderSlots(expiresOn: ISODate, offsets: readonly number[] = DEFAULT_REMINDER_OFFSETS): ReminderSlot[] {
  return normaliseOffsets(offsets).map((offsetDays) => ({ offsetDays, sendOn: addDays(expiresOn, -offsetDays) }));
}

export interface PlanInput {
  expiresOn: ISODate;
  /** The day the document was added. Reminders dated before this were never owed. */
  addedOn: ISODate;
  offsets?: readonly number[];
  /** Offsets already handled (sent or skipped), from the reminder log. */
  handledOffsets?: ReadonlySet<number>;
}

/**
 * Works out what to do with each reminder today.
 *
 * Rules (each one is covered by a test):
 * - A reminder dated before the document was added is "not_applicable":
 *   adding a visa that expires in 20 days must not fire the 90-day reminder.
 * - If the scheduler missed some days, only the most recent overdue reminder
 *   is sent ("due"); older overdue ones are "skipped", so nobody gets three
 *   emails at once.
 * - Reminders already in the log are reported as "sent" and never repeat.
 */
export function planReminders(input: PlanInput, today: ISODate): ReminderPlanItem[] {
  const handled = input.handledOffsets ?? new Set<number>();
  const slots = reminderSlots(input.expiresOn, input.offsets);

  const overdue = slots.filter(
    (s) => !handled.has(s.offsetDays) && diffDays(s.sendOn, today) >= 0 && diffDays(input.addedOn, s.sendOn) >= 0,
  );
  // slots are sorted by offset descending, so the last overdue slot is the most recent one.
  const dueOffset = overdue.at(-1)?.offsetDays;

  return slots.map((slot): ReminderPlanItem => {
    if (handled.has(slot.offsetDays)) return { ...slot, state: 'sent' };
    if (diffDays(input.addedOn, slot.sendOn) < 0) return { ...slot, state: 'not_applicable' };
    if (diffDays(slot.sendOn, today) < 0) return { ...slot, state: 'scheduled' };
    return { ...slot, state: slot.offsetDays === dueOffset ? 'due' : 'skipped' };
  });
}
