import { addDays, diffDays, type ISODate } from './dates.ts';
import { EXPIRY_RULES, type DocumentType } from './rules.ts';

export type StatusBand = 'expired' | 'due_30' | 'due_90' | 'ok';

export interface DocumentStatus {
  band: StatusBand;
  /** Days until expiry. 0 = expires today, negative = already expired. */
  daysLeft: number;
  /** First day a fine applies, when the grace period is known. */
  finesStartOn: ISODate | null;
  /** True when expired but still inside the grace period. */
  inGracePeriod: boolean;
}

export interface StatusInput {
  type: DocumentType;
  expiresOn: ISODate;
  /** Overrides the type's default grace period (e.g. 60 or 90 days for some visas). */
  graceDays?: number | null;
}

export function resolveGraceDays(input: StatusInput): number | null {
  if (input.graceDays !== undefined && input.graceDays !== null) return input.graceDays;
  return EXPIRY_RULES[input.type].defaultGraceDays;
}

/**
 * Bands: expired (the expiry date has passed), due within 30 days (including
 * today), due within 31–90 days, or fine.
 */
export function getStatus(input: StatusInput, today: ISODate): DocumentStatus {
  const daysLeft = diffDays(today, input.expiresOn);
  const grace = resolveGraceDays(input);
  // A document is valid through its expiry date; the grace period starts the day after.
  // With a 30-day grace period, days +1..+30 are grace and fines start on day +31.
  const finesStartOn = grace === null ? null : addDays(input.expiresOn, grace + 1);

  let band: StatusBand;
  if (daysLeft < 0) band = 'expired';
  else if (daysLeft <= 30) band = 'due_30';
  else if (daysLeft <= 90) band = 'due_90';
  else band = 'ok';

  const inGracePeriod = daysLeft < 0 && finesStartOn !== null && diffDays(today, finesStartOn) > 0;

  return { band, daysLeft, finesStartOn, inGracePeriod };
}

/** Short human label: "Expires today", "6 days left", "Expired 7 days ago". */
export function describeDaysLeft(daysLeft: number): string {
  if (daysLeft === 0) return 'Expires today';
  if (daysLeft === 1) return '1 day left';
  if (daysLeft > 1) return `${daysLeft} days left`;
  if (daysLeft === -1) return 'Expired yesterday';
  return `Expired ${-daysLeft} days ago`;
}
