import { FileX2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { problemMessage } from '../../lib/api';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Field } from '../../ui/Field';
import { FilterChips } from '../../ui/FilterChips';
import { PageHeader } from '../../ui/PageHeader';
import { DEFAULT_PERIOD } from '../../lib/period';
import { PeriodSummary } from '../../ui/PeriodSummary';
import { PageSpinner } from '../../ui/Spinner';
import { TextInput } from '../../ui/TextInput';
import { compactMoney } from '../../lib/format';
import { useServicingQueue, useServicingSummary } from './api';
import { RequestCard } from './ServicingPanel';

type View = 'OPEN' | 'SCHEDULED' | 'REFUND_OUTSTANDING' | 'CLOSED';
const VIEWS: { value: View; label: string }[] = [
  { value: 'OPEN', label: 'Open' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'REFUND_OUTSTANDING', label: 'Refund outstanding' },
  { value: 'CLOSED', label: 'Closed' },
];

/** Cancellation and exit requests across visible policies: to send, to decide, scheduled, and refunds to follow. */
export function ServicingQueuePage() {
  const [view, setView] = useState<View>('OPEN');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(q.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);
  const summary = useServicingSummary(DEFAULT_PERIOD);
  const kpi = summary.data;
  const list = useServicingQueue(view, query || undefined, page);
  const rows = list.data?.content ?? [];
  return (
    <>
      <PageHeader title="Cancellations" subtitle="Requests to cancel or exit a policy. A policy ends only when the insurer accepts." />
      {summary.error && !kpi && (
        <div className="mb-5">
          <Alert>{problemMessage(summary.error)}</Alert>
        </div>
      )}
      {kpi && (
        <PeriodSummary
          items={[
            { value: kpi.received, label: 'received' },
            { value: kpi.accepted, label: 'accepted by the insurer' },
            { value: compactMoney(kpi.refundsPaidAmount), label: 'refunds paid' },
          ]}
        />
      )}
      <div className="mb-5 flex flex-col gap-4">
        <Field label="Search customer or policy" htmlFor="svc-search">
          <TextInput id="svc-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Customer name or policy number" />
        </Field>
        {/* Only Open matches a summary count exactly; the refund view also holds expected and disputed refunds. */}
        <FilterChips label="Show" value={view} onChange={(v) => { setView(v ?? 'OPEN'); setPage(0); }}
          options={VIEWS.map((v) => (v.value === 'OPEN' && kpi && !query ? { ...v, count: kpi.open } : v))} />
        {kpi && (kpi.awaitingInsurer > 0 || kpi.refundsOutstanding > 0) && (
          <p className="-mt-2 text-sm text-muted">
            <span className="font-semibold tabular-nums text-ink">{kpi.awaitingInsurer}</span> awaiting the insurer ·{' '}
            <span className={`font-semibold tabular-nums ${kpi.refundsOutstanding ? 'text-warn' : 'text-ink'}`}>{kpi.refundsOutstanding}</span> confirmed refunds to pay
          </p>
        )}
      </div>
      {list.isLoading ? (
        <PageSpinner />
      ) : list.error ? (
        <div className="flex flex-col items-start gap-3">
          <Alert>{problemMessage(list.error)}</Alert>
          <Button variant="secondary" onClick={() => void list.refetch()}>Try again</Button>
        </div>
      ) : !rows.length ? (
        <EmptyState icon={FileX2} title="No requests in this view">Requests are taken from a policy with “Cancel or exit”.</EmptyState>
      ) : (
        <>
          <ul className="flex flex-col gap-4">
            {rows.map((r) => (
              <li key={r.id}>
                <RequestCard r={r} showPolicy />
              </li>
            ))}
          </ul>
          {(list.data?.totalPages ?? 0) > 1 && (
            <div className="mt-5 flex items-center justify-between gap-3">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <span className="text-sm text-muted">Page {page + 1} of {list.data?.totalPages}</span>
              <Button variant="secondary" disabled={page + 1 >= (list.data?.totalPages ?? 0)} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
