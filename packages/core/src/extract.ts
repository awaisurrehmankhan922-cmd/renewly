import { isValidYMD, makeISODate, type ISODate } from './dates.ts';

/**
 * Finds the most likely expiry date in OCR text.
 *
 * The result is only ever a suggestion: the user always confirms the date
 * before any reminder is scheduled.
 *
 * Numeric dates are read day-first (DD/MM/YYYY), which is how UAE documents
 * print them. Year-first dates (YYYY-MM-DD) and month names are also handled.
 */

export interface DateCandidate {
  date: ISODate;
  /** The exact text that was matched, for highlighting. */
  raw: string;
  index: number;
  /** 0..1 — higher when the date sits next to an expiry keyword. */
  confidence: number;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

const EXPIRY_KEYWORDS = [
  'expiry', 'expiry date', 'date of expiry', 'expires', 'expiration', 'exp',
  'valid until', 'valid till', 'valid to', 'validity', 'end date', 'contract end',
  'تاريخ الانتهاء', 'تاريخ الإنتهاء', 'ينتهي', 'صالح حتى',
];
const ISSUE_KEYWORDS = ['issue', 'issued', 'date of issue', 'birth', 'date of birth', 'dob', 'start date', 'تاريخ الإصدار', 'تاريخ الميلاد'];

const PATTERNS: { re: RegExp; toYMD: (m: RegExpExecArray) => [number, number, number] | null }[] = [
  // 2026-12-09, 2026/12/09, 2026.12.09
  { re: /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g, toYMD: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
  // 09/12/2026, 9-12-2026, 09.12.2026 (day first)
  { re: /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g, toYMD: (m) => [Number(m[3]), Number(m[2]), Number(m[1])] },
  // 09 Dec 2026, 9 December 2026, 09-DEC-2026
  {
    re: /\b(\d{1,2})[\s\-/.]+([A-Za-z]{3,9})[\s\-/.,]+(\d{4})\b/g,
    toYMD: (m) => {
      const month = MONTHS[m[2]!.toLowerCase()];
      return month ? [Number(m[3]), month, Number(m[1])] : null;
    },
  },
  // Dec 09, 2026 / December 9 2026
  {
    re: /\b([A-Za-z]{3,9})[\s.]+(\d{1,2}),?[\s]+(\d{4})\b/g,
    toYMD: (m) => {
      const month = MONTHS[m[1]!.toLowerCase()];
      return month ? [Number(m[3]), month, Number(m[2])] : null;
    },
  },
];

function nearestKeywordDistance(text: string, index: number, keywords: string[]): number {
  const windowStart = Math.max(0, index - 40);
  const before = text.slice(windowStart, index).toLowerCase();
  let best = Infinity;
  for (const kw of keywords) {
    const pos = before.lastIndexOf(kw.toLowerCase());
    if (pos !== -1) best = Math.min(best, before.length - (pos + kw.length));
  }
  return best;
}

export function findDateCandidates(text: string): DateCandidate[] {
  const seen = new Map<number, DateCandidate>();
  for (const { re, toYMD } of PATTERNS) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m !== null; m = re.exec(text)) {
      const ymd = toYMD(m);
      if (!ymd || !isValidYMD(ymd[0], ymd[1], ymd[2])) continue;
      if (seen.has(m.index)) continue;
      const expiryDist = nearestKeywordDistance(text, m.index, EXPIRY_KEYWORDS);
      const issueDist = nearestKeywordDistance(text, m.index, ISSUE_KEYWORDS);
      let confidence = 0.3;
      if (expiryDist < issueDist && expiryDist <= 40) confidence = expiryDist <= 15 ? 0.95 : 0.8;
      else if (issueDist < expiryDist && issueDist <= 40) confidence = 0.1;
      seen.set(m.index, { date: makeISODate(ymd[0], ymd[1], ymd[2]), raw: m[0], index: m.index, confidence });
    }
  }
  return [...seen.values()].sort((a, b) => a.index - b.index);
}

/**
 * Best guess for the expiry date: the most confident candidate; on a tie,
 * the latest date (an expiry date is normally the last date on a document).
 */
export function guessExpiryDate(text: string): DateCandidate | null {
  const candidates = findDateCandidates(text);
  if (candidates.length === 0) return null;
  return candidates.reduce((best, c) => {
    if (c.confidence !== best.confidence) return c.confidence > best.confidence ? c : best;
    return c.date > best.date ? c : best;
  });
}

/** Keeps only the last 4 characters of a document number: "784-1990-1234567-1" -> "•••• 5671". */
export function maskDocumentNumber(value: string): string | null {
  const compact = value.replace(/[^A-Za-z0-9]/g, '');
  if (compact.length === 0) return null;
  return `•••• ${compact.slice(-4)}`;
}
