import { CalendarCog, ChevronDown, ExternalLink, ListChecks, Paperclip, Plus, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { date, dateTime, moneyText, plainDate } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { todayIso } from '../../ui/DateField';
import { Spinner } from '../../ui/Spinner';
import { useToast } from '../../ui/Toast';
import { newIdempotencyKey, openDocument } from '../cases/api';
import { useDues, usePayments, useSyncPayments } from './api';
import { EditScheduleSheet } from './EditScheduleSheet';
import { RecordPaymentSheet } from './RecordPaymentSheet';
import { ReversePaymentSheet } from './ReversePaymentSheet';
import type { DueStatus, Payment, PaymentDocument, PremiumDue } from './types';

const rupees = (v: number) => moneyText(String(v));
const DUE_TONE: Record<DueStatus, 'neutral' | 'warn' | 'success'> = { PENDING: 'neutral', PART_PAID: 'warn', SETTLED: 'success' };
const DUE_LABEL: Record<DueStatus, string> = { PENDING: 'Unpaid', PART_PAID: 'Part paid', SETTLED: 'Paid' };

interface Props {
  caseId: string;
  /** How the case is named in sentences, e.g. "PR-000123" or "policy HP-1001". */
  label: string;
  /** Recording a payment makes sense (not on a closed case). */
  canRecord?: boolean;
  /** Lets a detail drawer replace itself while recording a payment. */
  onRecordPayment?: () => void;
  /** Customer 360 shows a read-only financial-year view. */
  variant?: 'portfolio';
  /** An issued policy's explicit schedule, which operations can correct here. */
  schedule?: Omit<EditScheduleProps, 'caseId' | 'onClose'>;
}

type EditScheduleProps = Parameters<typeof EditScheduleSheet>[0];

/**
 * The dues of a case or policy with their derived status, and its payments with allocations, receipts and reversals
 * (S8.1–S8.3). Operations (`payment:record`) record payments and reverse bounced ones here.
 */
export function PaymentsPanel({ caseId, label, canRecord = true, schedule, variant, onRecordPayment }: Props) {
  const { can } = useAuth();
  const toast = useToast();
  const dues = useDues(caseId);
  const payments = usePayments(caseId);
  const [recording, setRecording] = useState(false);
  const [reversing, setReversing] = useState<Payment>();
  const [editing, setEditing] = useState(false);
  // The Idempotency-Key of the open confirmation; undefined while closed.
  const [confirmingSync, setConfirmingSync] = useState<string>();
  const sync = useSyncPayments(caseId);
  const portfolio = variant === 'portfolio';
  const recorder = can(PERMS.paymentRecord) && !portfolio;

  if (dues.isLoading || payments.isLoading)
    return (
      <p className="flex items-center gap-2 text-sm text-muted" role="status">
        <Spinner className="size-4" /> Loading dues and payments…
      </p>
    );
  if (dues.error || payments.error)
    return (
      <div className="flex flex-col items-start gap-3">
        <Alert>{problemMessage(dues.error ?? payments.error)}</Alert>
        <Button
          variant="secondary"
          onClick={() => {
            void dues.refetch();
            void payments.refetch();
          }}
        >
          Try again
        </Button>
      </div>
    );

  const list = dues.data ?? [];
  const ledger = payments.data ?? [];
  // Summed in paise: amounts arrive as JSON numbers.
  const sum = (pick: (d: PremiumDue) => number) => list.reduce((s, d) => s + Math.round(pick(d) * 100), 0) / 100;
  const total = sum((d) => d.amount);
  const paid = sum((d) => d.paidAmount);
  const outstanding = sum((d) => d.outstandingAmount);
  // Sync settles the installments already due; later ones keep their schedule.
  const today = todayIso();
  const syncable = list.filter((d) => d.outstandingAmount > 0 && d.dueOn <= today);

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby={`dues-${caseId}`} className="flex flex-col gap-3 rounded-xl border border-line p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id={`dues-${caseId}`} className="font-semibold">
            Dues
          </h3>
          {recorder && canRecord && (
            <div className="flex flex-wrap gap-2">
              {schedule && (
                <Button variant="secondary" className="h-11" onClick={() => setEditing(true)}>
                  <CalendarCog className="size-4" /> Correct schedule
                </Button>
              )}
              <Button onClick={onRecordPayment ?? (() => setRecording(true))} className="h-11" disabled={outstanding <= 0}>
                <Plus className="size-4" /> Record payment
              </Button>
              {syncable.length > 0 && (
                <Button variant="secondary" className="h-11" onClick={() => setConfirmingSync(newIdempotencyKey())}>
                  <ListChecks className="size-4" /> Sync payments
                </Button>
              )}
            </div>
          )}
        </div>
        {list.length === 0 ? (
          <p className="text-sm text-muted">No dues yet. They appear once the gross premium and the cover start date are recorded.</p>
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-2 rounded-xl bg-rail px-4 py-3 text-center">
              <Total label="Premium" value={rupees(total)} />
              <Total label="Paid" value={rupees(paid)} />
              <Total label="Outstanding" value={rupees(outstanding)} strong={outstanding > 0} />
            </dl>
            {portfolio ? (
              <FinancialYearDues dues={list} payments={ledger} />
            ) : (
              <ul className="flex flex-col gap-2">
                {list.map((d) => <DueRow key={d.id} due={d} />)}
              </ul>
            )}
          </>
        )}
      </section>

      {portfolio ? (
        <details className="group rounded-xl border border-line px-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <ChevronDown className="size-4 -rotate-90 text-muted group-open:rotate-0" aria-hidden />
            Payment history
          </summary>
          <div className="pb-3">
            <PaymentHistory payments={ledger} />
          </div>
        </details>
      ) : (
        <section aria-labelledby={`payments-${caseId}`} className="flex flex-col gap-3">
          <h3 id={`payments-${caseId}`} className="font-semibold">Payments</h3>
          <PaymentHistory payments={ledger} onReverse={recorder ? setReversing : undefined} />
        </section>
      )}

      {recording && <RecordPaymentSheet caseId={caseId} label={label} onClose={() => setRecording(false)} />}
      {editing && schedule && <EditScheduleSheet caseId={caseId} {...schedule} onClose={() => setEditing(false)} />}
      {reversing && <ReversePaymentSheet caseId={caseId} payment={reversing} onClose={() => setReversing(undefined)} />}
      <ConfirmDialog
        open={!!confirmingSync}
        title="Sync payments?"
        onClose={() => { if (!sync.isPending) setConfirmingSync(undefined); }}
        actions={
          <>
            <Button variant="secondary" disabled={sync.isPending} onClick={() => setConfirmingSync(undefined)}>Cancel</Button>
            <Button
              loading={sync.isPending}
              onClick={() =>
                sync.mutate(confirmingSync!, {
                  onSuccess: () => {
                    setConfirmingSync(undefined);
                    toast('All due installments marked as paid');
                  },
                  onError: (e) => {
                    setConfirmingSync(undefined);
                    toast(problemMessage(e), 'error');
                  },
                })
              }
            >
              Yes, Sync it!
            </Button>
          </>
        }
      >
        Are you sure? This will mark all previous payments as paid.
      </ConfirmDialog>
    </div>
  );
}

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={`truncate tabular-nums ${strong ? 'font-semibold text-ink' : ''}`}>{value}</dd>
    </div>
  );
}

function FinancialYearDues({ dues, payments }: { dues: PremiumDue[]; payments: Payment[] }) {
  const years = new Map<number, PremiumDue[]>();
  for (const due of dues) {
    const [year, month] = due.dueOn.split('-').map(Number);
    const startYear = month >= 4 ? year : year - 1;
    const group = years.get(startYear) ?? [];
    group.push(due);
    years.set(startYear, group);
  }

  const paymentsByDue = new Map<string, Payment[]>();
  for (const payment of payments) {
    if (payment.status !== 'RECEIVED') continue;
    for (const { premiumDueId } of payment.allocations) {
      const allocated = paymentsByDue.get(premiumDueId) ?? [];
      allocated.push(payment);
      paymentsByDue.set(premiumDueId, allocated);
    }
  }

  return [...years.entries()].sort(([a], [b]) => a - b).map(([year, group]) => (
    <details key={year} className="group rounded-xl border border-line px-3">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-2 rounded-lg text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 -rotate-90 text-muted group-open:rotate-0" aria-hidden />
        FY {year}-{year + 1}
        <span className="font-normal text-muted">· {group.length} {group.length === 1 ? 'instalment' : 'instalments'}</span>
      </summary>
      <ul className="grid gap-3 pb-3 lg:grid-cols-2">
        {group.map(due => <DueCard key={due.id} due={due} payments={paymentsByDue.get(due.id) ?? []} />)}
      </ul>
    </details>
  ));
}

function DueCard({ due, payments }: { due: PremiumDue; payments: Payment[] }) {
  const toast = useToast();
  const payers = new Set(payments.flatMap(p => p.payerName ? [p.payerName] : []));
  const receipts = new Map<string, PaymentDocument>();
  for (const payment of payments) {
    for (const doc of payment.documents) receipts.set(doc.documentId, doc);
  }

  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="font-medium">
          {due.endorsementId ? 'Endorsement premium' : `Instalment ${due.instalmentNumber}`}
          <span className="font-normal text-muted"> · due {plainDate(due.dueOn)}</span>
        </p>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2">
          <span className="font-semibold tabular-nums">{rupees(due.amount)}</span>
          <Badge tone={DUE_TONE[due.status]}>{DUE_LABEL[due.status]}</Badge>
          {[...receipts.values()].map(doc => (
            <Button
              key={doc.documentId}
              variant="ghost"
              className="min-h-11 px-2 text-xs"
              onClick={() => openDocument(doc.documentId).catch(e => toast(problemMessage(e), 'error'))}
              aria-label={`View doc: ${doc.name} (opens in a new tab)`}
              title={doc.name}
            >
              <Paperclip className="size-3.5 shrink-0" aria-hidden />
              View doc
            </Button>
          ))}
        </div>
      </div>
      {due.status === 'PART_PAID' && <p className="text-[13px] text-muted tabular-nums">{rupees(due.paidAmount)} paid · {rupees(due.outstandingAmount)} to go</p>}
      {payers.size > 0 && <p className="break-words text-[13px] text-muted">Paid by {[...payers].join(', ')}</p>}
    </li>
  );
}

function PaymentHistory({ payments, onReverse }: { payments: Payment[]; onReverse?: (payment: Payment) => void }) {
  if (!payments.length) {
    return (
      <p className="text-sm text-muted">
        {onReverse ? 'No payments recorded yet.' : 'No payments recorded yet. Operations record payments.'}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {payments.map(payment => (
        <PaymentCard key={payment.id} payment={payment}
          onReverse={onReverse && payment.bounceable && payment.status === 'RECEIVED' ? () => onReverse(payment) : undefined} />
      ))}
    </ul>
  );
}

function DueRow({ due: d }: { due: PremiumDue }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-line px-4 py-3">
      <div className="min-w-0">
        <p className="font-medium">
          Installment {d.instalmentNumber} <span className="font-normal text-muted">· due {date(d.dueOn)}</span>
        </p>
        {d.status === 'PART_PAID' && <p className="text-[13px] text-muted tabular-nums">{rupees(d.paidAmount)} paid · {rupees(d.outstandingAmount)} to go</p>}
      </div>
      <span className="flex items-center gap-2">
        <span className="tabular-nums font-medium">{rupees(d.amount)}</span>
        <Badge tone={DUE_TONE[d.status]}>{DUE_LABEL[d.status]}</Badge>
      </span>
    </li>
  );
}

function PaymentCard({ payment: p, onReverse }: { payment: Payment; onReverse?: () => void }) {
  const toast = useToast();
  const reversed = p.status === 'REVERSED';
  const instrument = [p.chequeNumber && `No. ${p.chequeNumber}`, p.chequeDatedOn && `dated ${date(p.chequeDatedOn)}`, p.bankName].filter(Boolean).join(' · ');
  return (
    <li className={`rounded-xl border p-4 ${reversed ? 'border-danger/40' : 'border-line'}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className={`text-lg font-semibold tabular-nums ${reversed ? 'text-muted line-through' : ''}`}>{rupees(p.amount)}</span>
            <span className="font-medium">{p.paymentModeLabel ?? p.paymentModeCode ?? <span className="text-muted">Mode not recorded</span>}</span>
            {reversed && <Badge tone="danger">{p.bounceable ? 'Failed' : 'Reversed'}</Badge>}
            {/* Payments recorded before every premium went to the insurer directly. */}
            {p.direction === 'RECEIPT' && <Badge>Received by us</Badge>}
            {p.entryMode === 'HISTORICAL' && <Badge>Migrated</Badge>}
          </p>
          <p className="text-[13px] text-muted">
            Paid {date(p.paidOn)}
            {p.externalReference ? ` · ref ${p.externalReference}` : ''}
            {p.payerName ? ` · by ${p.payerName}` : ''}
          </p>
          {instrument && <p className="text-[13px] text-muted">{instrument}</p>}
        </div>
        {onReverse && (
          <Button variant="ghost" className="-mr-2 h-11 text-danger hover:bg-danger-soft" onClick={onReverse}>
            <Undo2 className="size-4" /> Reverse
          </Button>
        )}
      </div>
      {p.allocations.length > 0 && (
        <p className="mt-2 text-sm">
          <span className="text-muted">{reversed ? 'Settled (no longer counts): ' : 'Settles: '}</span>
          {p.allocations.map((a) => `installment ${a.instalmentNumber} (${rupees(a.amount)})`).join(', ')}
        </p>
      )}
      {p.reversal && (
        <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {p.bounceable ? `${p.paymentModeLabel ?? 'Payment'} bounced` : 'Reversed'}{p.reversal.note ? `: ${p.reversal.note}` : ''} · {dateTime(p.reversal.effectiveAt)}
          {p.reversal.byName ? ` · by ${p.reversal.byName}` : ''}
        </p>
      )}
      {p.documents.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {p.documents.map((d) => (
            <li key={d.documentId}>
              <button
                type="button"
                onClick={() => openDocument(d.documentId).catch((e) => toast(problemMessage(e), 'error'))}
                className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-brand hover:bg-brand-soft"
                aria-label={`Open ${d.name} in a new tab`}
              >
                <Paperclip className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{d.name}</span>
                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-[13px] text-muted">
        Recorded {dateTime(p.recordedAt)}
        {p.recordedByName ? ` by ${p.recordedByName}` : ''}
      </p>
    </li>
  );
}
