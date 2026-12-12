import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';
import { periodQuery, type Period } from '../../lib/period';
import type { InstalmentPaymentInput, PaymentReminder, PaymentReminderSummary, PremiumSchedule } from './types';
import type { Payment, PaymentLedger, PaymentMode, PremiumDue } from './types';

export const paymentKeys = {
  dues: (caseId: string) => ['payments', 'dues', caseId] as const,
  list: (caseId: string) => ['payments', 'list', caseId] as const,
  modes: ['payments', 'modes'] as const,
};

/** `GET /cases/{id}/dues`: the case's installments with paid, outstanding and the derived status. */
export function useDues(caseId: string | undefined) {
  return useQuery({ queryKey: paymentKeys.dues(caseId ?? ''), queryFn: () => api<PremiumDue[]>(`/cases/${caseId}/dues`), enabled: !!caseId });
}

/** `GET /cases/{id}/payments`, newest first. */
export function usePayments(caseId: string | undefined) {
  return useQuery({ queryKey: paymentKeys.list(caseId ?? ''), queryFn: () => api<Payment[]>(`/cases/${caseId}/payments`), enabled: !!caseId });
}

/** ACTIVE payment modes with `instrumentRequired` (cheque fields) and `bounceable` (reversal). */
export function usePaymentModes(enabled = true) {
  return useQuery({ queryKey: paymentKeys.modes, queryFn: () => api<PaymentMode[]>('/payment-modes'), enabled, staleTime: 10 * 60_000 });
}

/** Puts a ledger answer into the dues and payments caches of its case. */
function useApplyLedger(caseId: string) {
  const qc = useQueryClient();
  return (ledger: PaymentLedger) => {
    qc.setQueryData(paymentKeys.dues(caseId), ledger.dues);
    qc.setQueryData(paymentKeys.list(caseId), ledger.payments);
    void qc.invalidateQueries({ queryKey: ['payment-reminders'] });
    void qc.invalidateQueries({ queryKey: ['customers'], predicate: query => query.queryKey[2] === 'policies' });
  };
}

/** `POST /cases/{id}/payments/{paymentId}/reverse`: a bounced cheque, with the bounce reason. */
export function useReversePayment(caseId: string) {
  const qc = useQueryClient();
  const apply = useApplyLedger(caseId);
  return useMutation({
    mutationFn: ({ paymentId, note, externalReference }: { paymentId: string; note: string; externalReference?: string }) =>
      api<PaymentLedger>(`/cases/${caseId}/payments/${paymentId}/reverse`, { method: 'POST', body: { note, externalReference } }),
    onSuccess: apply,
    // Already reversed elsewhere: its dues reopened too.
    onError: () => {
      void qc.invalidateQueries({ queryKey: paymentKeys.dues(caseId) });
      void qc.invalidateQueries({ queryKey: paymentKeys.list(caseId) });
    },
  });
}

export interface ReminderFilters { from?: string; to?: string; status?: string; q?: string; page?: number }

/** `GET /payment-reminders`: unpaid installments of visible issued policies, earliest due first. */
export function usePaymentReminders(filters: ReminderFilters) {
  return useQuery({ queryKey: ['payment-reminders', 'list', filters], queryFn: ({ signal }) => api<Page<PaymentReminder>>('/payment-reminders', { query: { ...filters, size: 25 }, signal }) });
}

/**
 * `GET /payment-reminders/summary`: overdue, due today and due this week, plus payments collected in the period. Without
 * a `period` the server's default (this month) applies, as on Today; with one the request waits while a custom range is
 * incomplete.
 */
export function usePaymentReminderSummary(enabled = true, period?: Period) {
  const query = period ? periodQuery(period) : undefined;
  return useQuery({
    queryKey: query ? ['payment-reminders', 'summary', query] : ['payment-reminders', 'summary'],
    queryFn: ({ signal }) => api<PaymentReminderSummary>('/payment-reminders/summary', { query, signal }),
    enabled: enabled && (!period || !!query),
    placeholderData: keepPreviousData,
  });
}

/** `PUT /cases/{id}/premium-schedule`: corrects future installments; paid ones never change. */
export function useCorrectSchedule(caseId: string) {
  const qc = useQueryClient();
  const apply = useApplyLedger(caseId);
  return useMutation({
    mutationFn: (schedule: PremiumSchedule) => api<PaymentLedger>(`/cases/${caseId}/premium-schedule`, { method: 'PUT', body: schedule }),
    onSuccess: (ledger) => {
      apply(ledger);
      void qc.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

/**
 * `POST /cases/{id}/dues/{dueId}/payments`: one installment in full, to the insurer. The sheet keeps one
 * Idempotency-Key per opening, so a double tap or a retry after a lost response returns the first payment.
 */
export function useRecordInstalment(caseId: string) {
  const qc = useQueryClient();
  const apply = useApplyLedger(caseId);
  return useMutation({
    mutationFn: ({ dueId, body, key }: { dueId: string; body: InstalmentPaymentInput; key: string }) =>
      api<PaymentLedger>(`/cases/${caseId}/dues/${dueId}/payments`, { method: 'POST', body, headers: { 'Idempotency-Key': key } }),
    onSuccess: apply,
    // The dues may have moved under the form (paid elsewhere): show them as they are now.
    onError: () => {
      void qc.invalidateQueries({ queryKey: paymentKeys.dues(caseId) });
      void qc.invalidateQueries({ queryKey: paymentKeys.list(caseId) });
      void qc.invalidateQueries({ queryKey: ['payment-reminders'] });
    },
  });
}

/**
 * `POST /cases/{id}/payments/sync`: one payment settling every installment already due and unpaid. The caller keeps
 * one Idempotency-Key per confirmation, so a double tap or a retry after a lost response returns the first payment.
 */
export function useSyncPayments(caseId: string) {
  const qc = useQueryClient();
  const apply = useApplyLedger(caseId);
  return useMutation({
    mutationFn: (idempotencyKey: string) => api<PaymentLedger>(`/cases/${caseId}/payments/sync`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }),
    onSuccess: apply,
    onError: () => {
      void qc.invalidateQueries({ queryKey: paymentKeys.dues(caseId) });
      void qc.invalidateQueries({ queryKey: paymentKeys.list(caseId) });
      void qc.invalidateQueries({ queryKey: ['payment-reminders'] });
    },
  });
}
