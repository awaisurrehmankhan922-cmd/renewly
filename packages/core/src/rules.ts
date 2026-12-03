/**
 * What happens after each kind of document expires.
 *
 * Only facts we can source are stated as numbers. Where the rule depends on
 * the issuing authority (trade licences, tenancy contracts), the app tells the
 * user to check with that authority instead of guessing a fine.
 */

export const DOCUMENT_TYPES = [
  'residence_visa',
  'emirates_id',
  'passport',
  'trade_licence',
  'tenancy_contract',
  'other',
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export interface ExpiryRule {
  label: string;
  /** Days after expiry before fines start, or null when it is not a single known number. */
  defaultGraceDays: number | null;
  /** Grace period choices the user can pick from (they differ by visa category). */
  graceDayOptions: readonly number[];
  /** Plain-language fine description, or null when the app should not state one. */
  fineSummary: string | null;
  /** Where the user should check. Shown next to every fine figure. */
  sourceUrl: string | null;
  sourceLabel: string | null;
}

export const EXPIRY_RULES: Record<DocumentType, ExpiryRule> = {
  residence_visa: {
    label: 'Residence visa',
    // 30 days applies to most residence permits; 60, 90 and 180 days apply to
    // specific categories (e.g. guarantor/host permits, skilled workers, Golden/Green visas).
    defaultGraceDays: 30,
    graceDayOptions: [30, 60, 90, 180],
    fineSummary: 'AED 50 for each day of overstay after the grace period ends.',
    sourceUrl:
      'https://u.ae/en/information-and-services/visa-and-emirates-id/residence-visas/general-provisions-for-the-residence-visa/renewing-your-residence-visa',
    sourceLabel: 'UAE Government portal (u.ae)',
  },
  emirates_id: {
    label: 'Emirates ID',
    defaultGraceDays: null,
    graceDayOptions: [],
    fineSummary: null,
    sourceUrl: 'https://icp.gov.ae',
    sourceLabel: 'ICP',
  },
  passport: {
    label: 'Passport',
    defaultGraceDays: null,
    graceDayOptions: [],
    fineSummary: null,
    sourceUrl: null,
    sourceLabel: null,
  },
  trade_licence: {
    label: 'Trade licence',
    defaultGraceDays: null,
    graceDayOptions: [],
    fineSummary: 'Late renewal fees vary by emirate and free zone.',
    sourceUrl: null,
    sourceLabel: 'Your licensing authority',
  },
  tenancy_contract: {
    label: 'Tenancy contract (Ejari)',
    defaultGraceDays: null,
    graceDayOptions: [],
    fineSummary: null,
    sourceUrl: null,
    sourceLabel: null,
  },
  other: {
    label: 'Other document',
    defaultGraceDays: null,
    graceDayOptions: [],
    fineSummary: null,
    sourceUrl: null,
    sourceLabel: null,
  },
};

export function isDocumentType(value: unknown): value is DocumentType {
  return typeof value === 'string' && (DOCUMENT_TYPES as readonly string[]).includes(value);
}
