/** Premium dues and payments of a case or policy (`/cases/{id}/dues`, `/cases/{id}/payments`; stories S8.1–S8.3). */

export type DueStatus = 'PENDING' | 'PART_PAID' | 'SETTLED';
/** Premium is always paid directly to the insurer; RECEIPT survives only on payments recorded before that rule. */
export type PaymentDirection = 'RECEIPT' | 'DIRECT_TO_INSURER';
export type PaymentStatus = 'RECEIVED' | 'REVERSED';

/** Amounts arrive as JSON numbers (two decimals). */
export interface PremiumDue {
  endorsementId?: string | null;
  id: string;
  instalmentNumber: number;
  dueOn: string;
  amount: number;
  paidAmount: number;
  outstandingAmount: number;
  status: DueStatus;
}

export interface PaymentAllocation {
  premiumDueId: string;
  instalmentNumber: number;
  amount: number;
}

export interface PaymentDocument {
  documentId: string;
  name: string;
  contentType: string;
  size: number;
  documentType?: string | null;
}

export interface Payment {
  id: string;
  caseId: string;
  direction: PaymentDirection;
  paymentModeCode: string | null;
  paymentModeLabel?: string | null;
  /** The mode can bounce, so a received payment can be reversed. */
  bounceable: boolean;
  amount: number;
  currency: string;
  paidOn: string;
  payerName?: string | null;
  externalReference?: string | null;
  chequeNumber?: string | null;
  chequeDatedOn?: string | null;
  bankName?: string | null;
  status: PaymentStatus;
  /** HISTORICAL: migrated from the previous system (it may lack its instrument number). */
  entryMode?: 'LIVE' | 'HISTORICAL';
  allocations: PaymentAllocation[];
  documents: PaymentDocument[];
  reversal?: { adjustmentId: string; note?: string | null; externalReference?: string | null; effectiveAt: string; byUserId?: string | null; byName?: string | null } | null;
  recordedAt: string;
  recordedByUserId?: string | null;
  recordedByName?: string | null;
}

/** The answer to recording or reversing a payment: that payment, and the case's dues and payments now. */
export interface PaymentLedger {
  caseId: string;
  payment: Payment;
  dues: PremiumDue[];
  payments: Payment[];
}

export interface PaymentMode {
  code: string;
  label: string;
  /** Cheque or draft: number, date and bank are required. */
  instrumentRequired: boolean;
  bounceable: boolean;
}

export interface PremiumSchedule {
  paymentFrequencyCode: string;
  paymentTerm: string;
  paymentTermYears?: number;
  instalmentPremium: string | number;
  currentDueOn: string;
  nextDueOn?: string;
}
export interface InstalmentPaymentInput {
  /** Optional only on a booking; issue and the Payments page require it. */
  paymentModeCode?: string;
  paidOn: string;
  externalReference?: string;
  chequeNumber?: string;
  chequeDatedOn?: string;
  bankName?: string;
  documentIds?: string[];
}
export interface PaymentReminderSummary {
  overdueCount: number; overdueAmount: number; dueTodayCount: number; dueTodayAmount: number;
  nextWeekCount: number; nextWeekAmount: number;
  /** Overdue dues still within grace, and those past it. */
  withinGraceCount: number; graceOverCount: number;
  /** Payments received in the requested period and their amount; payments received then reversed. */
  collectedCount: number; collectedAmount: number; reversedCount: number;
}
export interface PaymentReminder {
  dueId: string; caseId: string; customerName: string; customerMobile?: string | null; policyNumber: string;
  insurerName: string; lob: string; paymentFrequencyLabel: string; dueOn: string;
  amount: number; outstandingAmount: number; status: 'OVERDUE' | 'DUE_TODAY' | 'UPCOMING';
  /** The last day to pay within grace under the policy's servicing rule; absent without grace. */
  graceEndsOn?: string | null;
  /** Set on an overdue due with grace. Grace is never proof of cover. */
  graceStatus?: 'WITHIN_GRACE' | 'GRACE_OVER' | null;
}
