import type { FieldValue, FormValues } from './types';
import type { Lob } from '../../lib/enums';

export interface ExtractionReading {
  value: unknown;
  confidence: number;
  page: number;
  evidence: string;
}

export interface ExtractionAnnotation {
  section: string;
  key: string;
  itemKey: string;
  reading?: ExtractionReading;
  normalizedValue?: FieldValue;
  confidence?: number;
  page?: number;
  evidence?: string;
  matchStatus: string;
  /** The server's single review rule: low self-reported estimate or not a clean catalogue/option match. */
  needsReview: boolean;
}

export type ExtractionProgress = 'LOB_DETECTED' | 'SUGGESTIONS_READY';

/** Mirrors ExtractionResultView. Only `detection` is set while progress is LOB_DETECTED. */
export interface ExtractionResult {
  progress?: ExtractionProgress;
  suggestionRevision?: number;
  detection?: { lob: Lob; conflictsWithHint: boolean };
  sections?: FormValues;
  catalogue?: {
    uinStatus: string;
    insurer?: { status: string; id?: string; name?: string };
    /** The product name and UIN as printed (the UIN cleaned by the server; null when unusable). */
    productName?: string | null;
    productUin?: string | null;
    matches: { productId: string; insurerId: string; lob: Lob; matchedBy?: 'UIN' | 'NAME'; variants: { id: string }[] }[];
  };
  warnings?: { code: string; message: string }[];
  premiumReconciliation?: { status: string; taxDerived: boolean };
  planType?: { code: string; source: 'PRINTED' | 'MEMBER_ALLOCATIONS' | 'MODEL_INTERPRETED'; reviewRequired: boolean };
  businessType?: { code: string; source: string; reviewRequired: boolean };
  memberCount?: number;
  missingRequired?: { field: string; section?: string; key?: string; label?: string; message: string }[];
  fieldsExtracted?: number;
  fieldsNeedingReview?: number;
  pageCount?: number;
}

export interface ExtractionView {
  id: string;
  documentId: string;
  status: string;
  lob?: Lob;
  errorCode?: string;
  header: Record<string, ExtractionReading | null>;
  annotations: ExtractionAnnotation[];
  result: ExtractionResult;
}

export const extractionReady = (status: string) => status === 'EXTRACTED' || status === 'NEEDS_REVIEW';
export const extractionRunning = (status?: string) => status === 'QUEUED' || status === 'RUNNING';
export const extractionRevision = (view: ExtractionView) => `${view.id}:${view.status}:${view.result.suggestionRevision ?? 0}`;

/** Readings, catalogue matches and checks are present (not just the detected LOB). */
export const hasExtractionSuggestions = (view: ExtractionView) =>
  extractionReady(view.status) || (view.status === 'RUNNING' && view.result.progress === 'SUGGESTIONS_READY');

/** Anything worth publishing to the form: the detected LOB, then suggestions. */
export const hasExtractionProgress = (view: ExtractionView) =>
  hasExtractionSuggestions(view) || (view.status === 'RUNNING' && view.result.progress === 'LOB_DETECTED');

export type ReadingStep = 'detect' | 'read' | 'check' | 'done';

/** Which of the three visible steps the reading is on. */
export function readingStep(view?: ExtractionView): ReadingStep | undefined {
  if (!view) return undefined;
  if (extractionReady(view.status)) return 'done';
  if (!extractionRunning(view.status)) return undefined;
  if (view.result.progress === 'SUGGESTIONS_READY') return 'check';
  if (view.result.progress === 'LOB_DETECTED') return 'read';
  return 'detect';
}

/** The one status line under the reader. */
export function readingStatus(view: ExtractionView | undefined, starting: boolean, hasCopy: boolean): string {
  if (starting) return 'Starting policy reading…';
  if (view?.status === 'QUEUED' && view.errorCode) return 'Reading was interrupted. Waiting to retry; your entered details are retained.';
  switch (readingStep(view)) {
    case 'detect': return 'Identifying the line of business. You can continue entering details.';
    case 'read': return 'Line of business identified. Reading the policy details…';
    case 'check': return 'Suggestions are available. Review them while additional checks finish.';
  }
  if (hasCopy) return 'Policy copy retained. Read it or continue manually.';
  return 'PDF, JPEG, PNG or WebP · up to 20 MB and 20 pages';
}

const ERROR_COPY: Record<string, string> = {
  EXTRACTION_ENDORSEMENT_LETTER: 'This is an endorsement letter; raise it on the policy.',
  EXTRACTION_NOT_POLICY: 'This copy does not look like an issued policy schedule or certificate. Upload the issued policy, or enter the details manually.',
  EXTRACTION_PASSWORD_REQUIRED: 'This PDF is password-protected. Upload an unlocked copy, or enter the details manually.',
  EXTRACTION_DOCUMENT_DAMAGED: 'This file could not be opened. Upload a fresh copy, or enter the details manually.',
  EXTRACTION_UNSUPPORTED_DOCUMENT: 'This file type cannot be read. Upload a PDF, JPEG, PNG or WebP copy.',
  EXTRACTION_PAGE_LIMIT: 'This copy could not be read within the page limit. Upload the policy schedule pages.',
  EXTRACTION_INVALID_OUTPUT: 'The details could not be read reliably from this copy. Retry with a clearer copy, or enter the details manually.',
  EXTRACTION_INCOMPLETE: 'Reading stopped before it finished. Retry reading, or enter the details manually.',
  EXTRACTION_PROVIDER_UNAVAILABLE: 'Policy reading could not finish. Your copy and entered details are retained. Retry reading or continue manually.',
  EXTRACTION_RETRIES_EXHAUSTED: 'Policy reading failed after several attempts. Your copy and entered details are retained; continue manually.',
  EXTRACTION_INTERRUPTED: 'Reading was interrupted. Retry reading, or continue manually.',
  EXTRACTION_UNAVAILABLE: 'Policy reading is not available right now. Keep the copy and enter the details manually.',
  FORBIDDEN: 'You no longer have access to policy reading. Enter the details manually.',
};

/** Copy for a failed reading. Never shows a raw code. */
export function extractionErrorMessage(view: ExtractionView, lobLabel: (lob: Lob) => string): string {
  const detected = view.lob ?? (view.header?.lob?.value as Lob | undefined);
  if (view.errorCode === 'EXTRACTION_LOB_REQUIRED' || (view.errorCode === 'EXTRACTION_LOB_UNSUPPORTED' && !detected))
    return 'The line of business could not be identified. Choose it below, then retry reading this copy.';
  if (view.errorCode === 'EXTRACTION_LOB_UNSUPPORTED')
    return `This copy was identified as ${lobLabel(detected!)}, which policy reading does not support yet or is not enabled for bookings. Enter the details manually.`;
  return (view.errorCode && ERROR_COPY[view.errorCode]) ?? 'Policy reading failed. Keep this copy and enter the details manually, or retry with a clearer, unlocked policy schedule.';
}

/** Only an unsure estimate is worth showing; a high one is the quiet default. */
export const confidenceBand = (score: number) => (score >= 0.9 ? 'High' : score >= 0.7 ? 'Medium' : 'Low');

export function sameExtractedValue(a: unknown, b: unknown): boolean {
  const stable = (v: unknown): unknown =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, stable(x)]))
      : Array.isArray(v)
        ? v.map(stable)
        : v;
  return JSON.stringify(stable(a ?? null)) === JSON.stringify(stable(b ?? null));
}

export type ExtractionWarning = { code: string; message: string };
export type WarningHome = 'product' | 'premium' | 'field' | 'hidden';

/**
 * Where each warning is shown. Everything is said once: Product already explains an unmatched UIN, the business-type
 * field carries its own hint, and the Check list covers invalid values. Codes not listed here fall back to the
 * Check panel so nothing is silently dropped.
 */
export const WARNING_HOME: Record<string, WarningHome> = {
  UIN_OTHER_LOB: 'product',
  UIN_UNKNOWN: 'hidden', // Product shows the unmatched-UIN paragraph with its recheck action
  UIN_NOT_READ: 'product', // uinStatus NOT_FOUND has no Product text of its own
  UIN_AMBIGUOUS: 'product',
  UIN_NAME_DISAGREE: 'product',
  PRODUCT_NAME_UNMATCHED: 'product',
  PRODUCT_NAME_NEEDS_INSURER: 'product',
  VARIANT_NOT_IN_CATALOGUE: 'product',
  BUSINESS_TYPE_NOT_ALLOWED: 'hidden',
  BUSINESS_TYPE_CHECK: 'hidden', // the business-type field hint
  INVALID_VALUES: 'hidden',
  ISSUES_REMAIN: 'hidden',
  PREMIUM_MISMATCH: 'premium',
  TAX_DERIVED: 'premium',
  PREMIUM_SUMMED_FROM_MEMBERS: 'premium',
  POLICY_NUMBER_MASKED: 'field',
};

const distinct = (list: ExtractionWarning[]) => list.filter((w, i) => list.findIndex(x => x.code === w.code && x.message === w.message) === i);

export const warningsFor = (view: ExtractionView | undefined, home: WarningHome): ExtractionWarning[] =>
  distinct((view?.result.warnings ?? []).filter(w => WARNING_HOME[w.code] === home));

export const missingDetails = (view: ExtractionView) => view.result.missingRequired ?? [];

/** Readings flagged for review, minus any detail already listed as not found (it would be counted twice). */
export const flaggedReadings = (view: ExtractionView) => {
  const missing = new Set<string>();
  for (const m of missingDetails(view)) {
    if (!m.section || !m.key) continue;
    // A repeated-section path such as INSURED_MEMBER[0].member_dob names an item by position; map it to its key.
    const index = /\[(\d+)]\./.exec(m.field)?.[1];
    const itemKey = index === undefined ? '' : view.result.sections?.[m.section]?.items?.[Number(index)]?.id;
    if (itemKey !== undefined) missing.add(`${m.section}.${itemKey}.${m.key}`);
  }
  return view.annotations.filter(a => a.section !== 'HEADER' && a.needsReview && !missing.has(`${a.section}.${a.itemKey}.${a.key}`));
};

/**
 * Warnings with no home (unknown or RESOLUTION_FAILED) so nothing is silently dropped, plus a masked policy number
 * when the policy number is not among the details to enter (where it would be shown as that entry's reason).
 */
export const fallbackWarnings = (view: ExtractionView): ExtractionWarning[] => {
  const policyNumberListed = missingDetails(view).some(m => m.key === 'policy_number');
  return distinct((view.result.warnings ?? []).filter(w =>
    !WARNING_HOME[w.code] || w.code === 'RESOLUTION_FAILED' || (w.code === 'POLICY_NUMBER_MASKED' && !policyNumberListed)));
};

export const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** Counts from one reading: the reader line shows only `filled`; the Check panel header shows `toCheck` and `toEnter`. */
export function extractionCounts(view: ExtractionView) {
  return {
    filled: view.annotations.filter(a => a.section !== 'HEADER' && a.normalizedValue != null).length,
    toCheck: flaggedReadings(view).length,
    toEnter: missingDetails(view).length,
  };
}
