/**
 * Calendar-date helpers.
 *
 * Expiry dates are calendar days, not instants, so we never store them as
 * JavaScript Date objects (which carry a time and a timezone and cause
 * off-by-one bugs). An ISODate is a plain "YYYY-MM-DD" string, and all
 * arithmetic is done on whole day numbers counted from 1970-01-01.
 */

export type ISODate = string & { readonly __brand: 'ISODate' };

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/** Default timezone for "today". All of Renewly's users are in the UAE. */
export const UAE_TIMEZONE = 'Asia/Dubai';

/** Returns true when y-m-d is a real calendar date (e.g. rejects 2026-02-30). */
export function isValidYMD(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function makeISODate(year: number, month: number, day: number): ISODate {
  if (!isValidYMD(year, month, day)) {
    throw new RangeError(`Not a valid calendar date: ${year}-${month}-${day}`);
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` as ISODate;
}

/** Validates and brands a "YYYY-MM-DD" string. Throws on anything else. */
export function parseISODate(value: string): ISODate {
  const m = ISO_RE.exec(value);
  if (!m) throw new RangeError(`Expected YYYY-MM-DD, got "${value}"`);
  return makeISODate(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string') return false;
  const m = ISO_RE.exec(value);
  return m !== null && isValidYMD(Number(m[1]), Number(m[2]), Number(m[3]));
}

/** Whole days since 1970-01-01 (UTC calendar). */
export function toDayNumber(date: ISODate): number {
  const m = ISO_RE.exec(date)!;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_PER_DAY;
}

export function fromDayNumber(dayNumber: number): ISODate {
  const d = new Date(dayNumber * MS_PER_DAY);
  return makeISODate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Number of days from `from` to `to` (positive when `to` is later). */
export function diffDays(from: ISODate, to: ISODate): number {
  return toDayNumber(to) - toDayNumber(from);
}

/** Today's calendar date in the given timezone (defaults to the UAE). */
export function todayIn(timeZone: string = UAE_TIMEZONE, now: Date = new Date()): ISODate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return makeISODate(get('year'), get('month'), get('day'));
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "2026-12-09" -> "09 Dec 2026". Unambiguous for UAE (day-first) and other readers. */
export function formatDisplayDate(date: ISODate): string {
  const m = ISO_RE.exec(date)!;
  return `${m[3]} ${MONTHS_SHORT[Number(m[2]) - 1]} ${m[1]}`;
}
