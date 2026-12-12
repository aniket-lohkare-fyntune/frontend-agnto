import { BellRing, Copy, ListChecks, Phone, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { LOB, type Lob } from '../../lib/enums';
import { compactMoney, date, moneyText } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { DateInput, resolveDateBound, todayIso } from '../../ui/DateField';
import { EmptyState } from '../../ui/EmptyState';
import { Field } from '../../ui/Field';
import { FilterChips } from '../../ui/FilterChips';
import { PageHeader } from '../../ui/PageHeader';
import { DEFAULT_PERIOD } from '../../lib/period';
import { PeriodSummary } from '../../ui/PeriodSummary';
import { RowActions } from '../../ui/RowActions';
import { PageSpinner } from '../../ui/Spinner';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { newIdempotencyKey } from '../cases/api';
import { usePaymentReminders, usePaymentReminderSummary, useSyncPayments, type ReminderFilters } from './api';
import { RecordPaymentSheet } from './RecordPaymentSheet';
import type { PaymentReminder } from './types';

type Range = 'soon' | 'overdue' | 'grace' | 'graceOver' | 'today' | '7' | '30' | 'custom';
const RANGES: { value: Range; label: string }[] = [
  { value: 'soon', label: 'Overdue + 30 days' }, { value: 'overdue', label: 'Overdue' },
  { value: 'grace', label: 'Payment OverDue(Grace)' }, { value: 'graceOver', label: 'Grace over' }, { value: 'today', label: 'Today' },
  { value: '7', label: 'Next 7 days' }, { value: '30', label: 'Next 30 days' }, { value: 'custom', label: 'Custom dates' },
];
const STATUS = { OVERDUE: 'Overdue', DUE_TODAY: 'Payment Due', UPCOMING: 'Payment Due' };

function rangeFilters(range: Range, from: string, to: string): ReminderFilters {
  switch (range) {
    case 'overdue': return { status: 'OVERDUE' };
    case 'grace': return { status: 'WITHIN_GRACE' };
    case 'graceOver': return { status: 'GRACE_OVER' };
    case 'today': return { status: 'DUE_TODAY' };
    case 'custom': return { from: from || undefined, to: to || undefined };
    case '7': return { from: todayIso(), to: resolveDateBound('today+7d') };
    case '30': return { from: todayIso(), to: resolveDateBound('today+30d') };
    default: return { to: resolveDateBound('today+30d') };
  }
}

/** The message an agent sends the customer: premium is paid to the insurer, never to us. */
export function reminderText(r: PaymentReminder) {
  const when = r.status === 'OVERDUE' ? `was due on ${date(r.dueOn)}` : r.status === 'DUE_TODAY' ? 'is due today' : `is due on ${date(r.dueOn)}`;
  const by = r.graceStatus === 'WITHIN_GRACE' && r.graceEndsOn ? ` by ${date(r.graceEndsOn)}` : '';
  return `Dear ${r.customerName}, the ${r.paymentFrequencyLabel.toLowerCase()} premium of ${moneyText(String(r.outstandingAmount))} for your ${r.insurerName} policy ${r.policyNumber} ${when}. Please pay ${r.insurerName} directly${by} to keep your cover active.`;
}

/** Premium installments to follow up: manual tracking, no automated messages, no money collected. */
export function PaymentRemindersPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [range, setRange] = useState<Range>('soon');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [recording, setRecording] = useState<PaymentReminder>();
  const [syncing, setSyncing] = useState<PaymentReminder>();
  useEffect(() => { const timer = setTimeout(() => { setQuery(q.trim()); setPage(0); }, 300); return () => clearTimeout(timer); }, [q]);
  const list = usePaymentReminders({ q: query || undefined, page, ...rangeFilters(range, from, to) });
  const summary = usePaymentReminderSummary(true, DEFAULT_PERIOD);
  // Counts and rupee totals sit on the due-date chips only while no search narrows the list, so each matches its list.
  const counted = summary.data && !query ? summary.data : undefined;
  const RANGE_COUNTS: Partial<Record<Range, [number | undefined, number | undefined, 'danger' | 'warn' | undefined]>> = {
    overdue: [counted?.overdueCount, counted?.overdueAmount, 'danger'],
    today: [counted?.dueTodayCount, counted?.dueTodayAmount, 'warn'],
    '7': [counted?.nextWeekCount, counted?.nextWeekAmount, undefined],
  };
  const rangeOptions = RANGES.map((r) => {
    const [count, amount, tone] = RANGE_COUNTS[r.value] ?? [];
    return { ...r, count, tone, extra: amount ? compactMoney(amount) : undefined };
  });
  const rows = list.data?.content ?? [];
  const canRecord = can(PERMS.paymentRecord);
  useEffect(() => {
    if (list.data && page > 0 && page >= list.data.totalPages) setPage(Math.max(0, list.data.totalPages - 1));
  }, [list.data, page]);
  const choose = (next: Range) => { setRange(next); setPage(0); };
  const copy = (r: PaymentReminder) => navigator.clipboard.writeText(reminderText(r))
    .then(() => toast('Reminder copied — paste it into WhatsApp or SMS'), () => toast('Could not copy the reminder', 'error'));
  const actions = (r: PaymentReminder) => <div className="flex items-center gap-2">
    {r.customerMobile && <a href={`tel:${r.customerMobile}`} aria-label={`Call ${r.customerName}`} className="grid size-11 place-items-center rounded-xl border border-line hover:bg-rail"><Phone className="size-4" /></a>}
    <button type="button" onClick={() => void copy(r)} aria-label={`Copy reminder for ${r.customerName}`} title="Copy a reminder message" className="grid size-11 place-items-center rounded-xl border border-line hover:bg-rail"><Copy className="size-4" /></button>
    {canRecord && <Button variant="secondary" className="whitespace-nowrap xl:px-2.5" onClick={() => setRecording(r)}>Record payment</Button>}
    {/* Sync settles every installment of the policy already due, so it is offered only on a row that is due. */}
    <RowActions label={r.customerName} actions={[{ key: 'sync', label: 'Sync payments', icon: ListChecks, hidden: !canRecord || r.dueOn > todayIso(), onSelect: () => setSyncing(r) }]} />
  </div>;

  return <>
    <PageHeader title="Payments" subtitle="Premium installments due to insurance companies. Remind the customer; record the payment once they have paid."
      actions={<Button variant="ghost" onClick={() => { void list.refetch(); void summary.refetch(); }} loading={list.isRefetching} aria-label="Refresh payments"><RefreshCw className="size-4" /><span className="hidden md:inline">Refresh</span></Button>} />

    {summary.error && !summary.data && <div className="mb-5"><Alert>{problemMessage(summary.error)}</Alert></div>}
    {summary.data && <PeriodSummary items={[
      { value: compactMoney(summary.data.collectedAmount), label: `collected in ${summary.data.collectedCount} ${summary.data.collectedCount === 1 ? 'payment' : 'payments'}` },
    ]} />}

    <div className="mb-5 flex flex-col gap-4">
      <Field label="Search customer or policy" htmlFor="reminder-search"><TextInput id="reminder-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Customer name or policy number" /></Field>
      <FilterChips label="Due date" value={range} onChange={v => choose(v ?? 'soon')} options={rangeOptions} wrap />
      {range === 'custom' && <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <Field label="Due from" htmlFor="reminder-from"><DateInput id="reminder-from" value={from} onChange={v => { setFrom(v); setPage(0); }} /></Field>
        <Field label="Due through" htmlFor="reminder-to"><DateInput id="reminder-to" value={to} onChange={v => { setTo(v); setPage(0); }} /></Field>
      </div>}
    </div>

    {list.isLoading ? <PageSpinner /> : list.error ? <div className="flex flex-col items-start gap-3"><Alert>{problemMessage(list.error)}</Alert><Button variant="secondary" onClick={() => void list.refetch()}>Try again</Button></div>
      : !rows.length ? <EmptyState icon={BellRing} title="Nothing due in this view">Installments appear here once a policy is booked or issued with its payment schedule.</EmptyState>
      : <>
        <p role="status" className="mb-3 text-sm text-muted">{list.data?.totalElements} unpaid {list.data?.totalElements === 1 ? 'installment' : 'installments'} · earliest due first</p>
        {/* A table only where it has room beside the sidebar; cards elsewhere. */}
        <div className="hidden overflow-x-auto rounded-xl border border-line bg-canvas xl:block">
          <table className="w-full text-left text-sm"><thead className="border-b border-line bg-rail text-ink"><tr>
            {['LOB', 'Insurance company', 'Customer / Policy no.', 'Amount', 'Payment status', 'Due date', 'Action'].map(h => <th key={h} scope="col" className={`px-3 py-3 text-xs font-semibold ${h === 'Amount' ? 'text-right' : ''}`}>{h}</th>)}
          </tr></thead><tbody className="divide-y divide-line">{rows.map(r => <tr key={r.dueId} className="transition-colors hover:bg-rail focus-within:bg-rail [&>td]:px-3 [&>td]:py-3">
            <td><p className="font-medium">{LOB[r.lob as Lob] ?? r.lob}</p><p className="mt-0.5 text-xs text-muted">{r.paymentFrequencyLabel}</p></td>
            <td className="wrap-anywhere">{r.insurerName}</td>
            <td className="wrap-anywhere"><p className="font-semibold">{r.customerName}</p><Link className="mt-0.5 inline-block text-xs text-brand hover:underline" to={`/policies/${r.caseId}`}>{r.policyNumber}</Link></td>
            <td className="whitespace-nowrap text-right font-semibold tabular-nums">{moneyText(String(r.outstandingAmount))}</td>
            <td><ReminderStatus reminder={r} /></td>
            <td><p className="whitespace-nowrap tabular-nums">{date(r.dueOn)}</p>{r.graceEndsOn && <p className="mt-0.5 text-xs text-muted">Grace ends {date(r.graceEndsOn)}</p>}</td>
            <td>{actions(r)}</td>
          </tr>)}</tbody></table>
        </div>
        <ul className="divide-y divide-line xl:hidden">{rows.map(r => <li key={r.dueId} className="flex flex-col gap-3 py-4">
          <div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{r.customerName}</p><Link className="text-sm text-brand" to={`/policies/${r.caseId}`}>{r.policyNumber}</Link></div><ReminderStatus reminder={r} /></div>
          <p className="text-sm text-muted">{r.insurerName} · {LOB[r.lob as Lob] ?? r.lob} · {r.paymentFrequencyLabel}</p>
          <p className="text-sm">{date(r.dueOn)} · <strong className="tabular-nums">{moneyText(String(r.outstandingAmount))}</strong>{r.graceEndsOn && <span className="text-muted"> · grace ends {date(r.graceEndsOn)}</span>}</p>
          {actions(r)}
        </li>)}</ul>
        {(list.data?.totalPages ?? 0) > 1 && <div className="mt-5 flex items-center justify-between gap-3"><Button variant="secondary" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</Button><span className="text-sm text-muted">Page {page + 1} of {list.data?.totalPages}</span><Button variant="secondary" disabled={page + 1 >= (list.data?.totalPages ?? 0)} onClick={() => setPage(p => p + 1)}>Next</Button></div>}
      </>}
    {syncing && <SyncPaymentsDialog reminder={syncing} onClose={() => setSyncing(undefined)} />}
    {recording && <RecordPaymentSheet caseId={recording.caseId} dueId={recording.dueId} label={`${recording.customerName} · ${recording.policyNumber}`} onClose={() => setRecording(undefined)} />}
  </>;
}

/**
 * Sync Payments for one reminder's policy: one payment settles every installment already due and unpaid; later ones
 * keep their schedule. Mounted per opening, so its Idempotency-Key covers a double tap or a retry.
 */
function SyncPaymentsDialog({ reminder, onClose }: { reminder: PaymentReminder; onClose: () => void }) {
  const toast = useToast();
  const sync = useSyncPayments(reminder.caseId);
  const [key] = useState(newIdempotencyKey);
  const run = () => sync.mutate(key, {
    onSuccess: () => { onClose(); toast('All due installments marked as paid'); },
    onError: (e) => { onClose(); toast(problemMessage(e), 'error'); },
  });
  return <ConfirmDialog open title="Sync payments?" onClose={() => { if (!sync.isPending) onClose(); }}
    actions={<>
      <Button variant="secondary" disabled={sync.isPending} onClick={onClose}>Cancel</Button>
      <Button loading={sync.isPending} onClick={run}>Yes, Sync it!</Button>
    </>}>
    Are you sure? This will mark all previous payments of {reminder.customerName} · {reminder.policyNumber} as paid.
  </ConfirmDialog>;
}

/** Payment status: due, overdue within grace, or grace over. */
function ReminderStatus({ reminder }: { reminder: PaymentReminder }) {
  if (reminder.graceStatus === 'WITHIN_GRACE') return <Badge tone="warn">Payment OverDue(Grace)</Badge>;
  if (reminder.graceStatus === 'GRACE_OVER') return <Badge tone="danger">Grace over</Badge>;
  return <Badge tone={reminder.status === 'OVERDUE' ? 'danger' : reminder.status === 'DUE_TODAY' ? 'warn' : 'neutral'}>{STATUS[reminder.status]}</Badge>;
}
