import { Mail, MessageSquare, Send, X } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../../../lib/api';
import { dateTime } from '../../../../lib/format';
import { Alert } from '../../../../ui/Alert';
import { Badge } from '../../../../ui/Badge';
import { Button } from '../../../../ui/Button';
import { EmptyState } from '../../../../ui/EmptyState';
import { Facts } from '../../../../ui/Facts';
import { FilterChips } from '../../../../ui/FilterChips';
import { Sheet } from '../../../../ui/Sheet';
import { PageSpinner } from '../../../../ui/Spinner';
import { PERIOD_LABEL, useNotifications, useNotificationSummary, type Channel, type NotificationView, type OpsNotification, type OpsPeriod } from './api';
import { CappedTable, PeriodChips } from './shared';

const VIEW_HINT: Record<NotificationView, string> = {
  FAILED: 'Gave up after the last attempt.',
  STUCK: 'Due but never picked up, or claimed and never finished. Any age.',
  RETRYING: 'Failed at least once and queued again.',
};
const CHANNEL: Record<Channel, string> = { EMAIL: 'Email', SMS: 'SMS' };

/** Outbox delivery across tenants: failed, stuck and retrying messages, with per-tenant counts. */
export function NotificationsView() {
  const [period, setPeriod] = useState<OpsPeriod>('WEEK');
  const [view, setView] = useState<NotificationView>('FAILED');
  const [tenant, setTenant] = useState<{ id: string; name: string }>();
  const [channel, setChannel] = useState<Channel>();
  const [selected, setSelected] = useState<OpsNotification>();
  const summary = useNotificationSummary(period);
  const list = useNotifications(view, period, tenant?.id, channel);
  const rows = list.data?.pages.flatMap((p) => p.content) ?? [];
  const total = list.data?.pages[0]?.totalElements;
  const s = summary.data;
  // Chip counts are platform-wide; they would not match a tenant- or channel-filtered list.
  const exact = !tenant && !channel;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <PeriodChips value={period} onChange={setPeriod} />
        {s && (
          <p className="text-sm text-muted">
            {s.totals.sent} sent · {s.totals.failed} failed · {s.totals.queued + s.totals.sending} waiting in the last {PERIOD_LABEL[period]}
          </p>
        )}
      </div>
      {summary.error && <Alert>{problemMessage(summary.error)}</Alert>}

      <FilterChips<NotificationView> label="Messages" value={view} onChange={(v) => v && setView(v)} options={[
        { value: 'FAILED', label: 'Failed', count: exact ? s?.totals.failed : undefined, tone: 'danger' },
        { value: 'STUCK', label: 'Stuck', count: exact ? s?.stuck : undefined, tone: 'danger' },
        { value: 'RETRYING', label: 'Retrying', count: exact ? s?.retrying : undefined, tone: 'warn' },
      ]} />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">{VIEW_HINT[view]}{view === 'STUCK' && s ? ` Stuck after ${s.stuckAfterMinutes} minutes.` : ''}</span>
        <FilterChips<Channel> label="Channel" value={channel} onChange={setChannel} options={[
          { value: undefined, label: 'All channels' }, { value: 'EMAIL', label: 'Email' }, { value: 'SMS', label: 'SMS' },
        ]} />
        {tenant && (
          <button type="button" onClick={() => setTenant(undefined)} className="flex h-9 items-center gap-1 rounded-full bg-brand-soft px-3 text-brand-strong">
            {tenant.name} <X className="size-4" aria-label="Clear tenant" />
          </button>
        )}
      </div>

      {list.isLoading ? (
        <PageSpinner />
      ) : list.error ? (
        <Alert>{problemMessage(list.error)}</Alert>
      ) : rows.length === 0 ? (
        <EmptyState icon={Send} title="Nothing here">No {view.toLowerCase()} messages{view === 'STUCK' ? '' : ` in the last ${PERIOD_LABEL[period]}`}.</EmptyState>
      ) : (
        <>
          <p role="status" className="text-sm text-muted">Showing {rows.length} of {total ?? rows.length}</p>
          <ul aria-label="Messages" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas">
            {rows.map((m) => {
              const Icon = m.channel === 'EMAIL' ? Mail : MessageSquare;
              return (
                <li key={m.id}>
                  <button type="button" onClick={() => setSelected(m)} className="flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-rail/60">
                    <Icon className="mt-0.5 size-5 shrink-0 text-muted" aria-label={CHANNEL[m.channel]} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{m.tenantName ?? 'Platform'} · {m.template}</span>
                      <span className="block truncate text-sm text-muted">{m.recipient} · {m.attempts} {m.attempts === 1 ? 'attempt' : 'attempts'}</span>
                      {m.lastError && <span className="block truncate text-sm text-danger">{m.lastError}</span>}
                    </span>
                    <span className="shrink-0 text-right text-[13px] text-muted">{dateTime(view === 'STUCK' ? m.createdAt : m.updatedAt)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {list.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => list.fetchNextPage()} loading={list.isFetchingNextPage}>Show more</Button>
            </div>
          )}
        </>
      )}

      {s && (
        <CappedTable label={`By tenant, last ${PERIOD_LABEL[period]}`} rows={s.tenants} cap={8}
          head={['Tenant', 'Sent', 'Failed', 'Waiting']}
          rowKey={(r) => `${r.tenantId ?? 'platform'}-${r.channel}`}
          cells={(r) => [
            <>{r.tenantName ?? 'Platform'} <span className="text-muted">· {CHANNEL[r.channel]}</span></>,
            r.counts.sent,
            <span className={r.counts.failed ? 'font-semibold text-danger' : ''}>{r.counts.failed}</span>,
            r.counts.queued + r.counts.sending,
          ]}
          onPick={(r) => r.tenantId && setTenant({ id: r.tenantId, name: r.tenantName ?? r.tenantCode ?? 'Tenant' })}
          empty="No messages in this period." />
      )}

      {selected && <NotificationSheet message={selected} onClose={() => setSelected(undefined)} />}
    </div>
  );
}

function NotificationSheet({ message: m, onClose }: { message: OpsNotification; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={`${m.template} ${CHANNEL[m.channel].toLowerCase()}`}>
      <div className="flex flex-col gap-5">
        <div><Badge tone={m.status === 'FAILED' ? 'danger' : m.status === 'SENT' ? 'success' : 'warn'}>{m.status}</Badge></div>
        <Facts rows={[
          ['Tenant', m.tenantName ? `${m.tenantName} (${m.tenantCode})` : 'Platform'],
          ['Channel', CHANNEL[m.channel]],
          ['Recipient', m.recipient],
          ['Attempts', m.attempts],
          ['Created', dateTime(m.createdAt)],
          ['Last change', dateTime(m.updatedAt)],
          ['Next attempt', m.nextAttemptAt ? dateTime(m.nextAttemptAt) : undefined],
          ['Sent', m.sentAt ? dateTime(m.sentAt) : undefined],
          ['Message ID', <span className="font-mono text-[13px]">{m.id}</span>],
        ]} />
        {m.lastError && (
          <div>
            <h3 className="mb-1 text-[13px] text-muted">Last error</h3>
            <pre className="whitespace-pre-wrap break-words rounded-lg bg-rail p-3 font-mono text-[13px]">{m.lastError}</pre>
          </div>
        )}
        <p className="text-[13px] text-muted">Recipients are masked and message bodies are never shown here.</p>
      </div>
    </Sheet>
  );
}
