import { History } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../../lib/api';
import { optionsOf, type Lob } from '../../../lib/enums';
import { plainDate } from '../../../lib/format';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/EmptyState';
import { Select } from '../../../ui/SelectField';
import { PageSpinner } from '../../../ui/Spinner';
import { Timeline } from '../../../ui/Timeline';
import { useClaimEvents, useClaimForm } from '../api';
import { previousStatement, sincePrevious, statementLines, statementOf } from '../insurerModel';
import { claimStatusName, eventChip, EVENT_KIND, istDateTime } from '../labels';
import type { ClaimEvent, ClaimEventKind, ClaimRoute } from '../types';

/** One statement as short lines: what the source reported then. */
function Statement({ lines }: { lines: string[] }) {
  return <ul className="mt-1 flex flex-col gap-0.5 text-sm text-muted">{lines.map((l, i) => <li key={i} className="break-words">{l}</li>)}</ul>;
}

/**
 * The claim's Track: every step newest first with the status it recorded (insurer updates and queries), who did it,
 * when, and how long after the step before. An insurer update expands to show the statement it replaced.
 */
export function ActivityTab({ claimId, route, benefitCode, lob, currency }: { claimId: string; route?: ClaimRoute; benefitCode?: string; lob?: Lob; currency?: string }) {
  const outcomeDef = useClaimForm(benefitCode, lob, 'OUTCOME').data;
  const [kind, setKind] = useState<ClaimEventKind | null>(null);
  const events = useClaimEvents(claimId, kind ?? undefined);
  const items = events.data?.pages.flatMap((p) => p.content) ?? [];
  const row = (e: ClaimEvent, i: number) => {
    const chip = eventChip(e, route);
    const now = statementOf(e);
    const before = previousStatement(e);
    const since = kind ? undefined : sincePrevious(e.occurredAt, items[i + 1]?.occurredAt);
    return {
      key: e.id,
      title: (
        <span className="flex flex-wrap items-center gap-2">
          <span>{EVENT_KIND[e.kind] ?? e.kind}</span>
          {chip && <Badge tone={chip.tone}>{chip.label}</Badge>}
        </span>
      ),
      body: (
        <>
          {e.note && <span className="block">{e.note}</span>}
          {now && <Statement lines={statementLines(now, plainDate, outcomeDef, currency)} />}
          {before && (
            <details className="mt-1">
              <summary className="min-h-9 cursor-pointer py-1.5 text-[13px] font-medium text-brand">Previous statement</summary>
              <Statement lines={[`Status: ${claimStatusName(before.status, route)}`, ...statementLines(before, plainDate, outcomeDef, currency)]} />
            </details>
          )}
        </>
      ),
      meta: [e.actorName ?? 'System', istDateTime(e.occurredAt), since].filter(Boolean).join(' · '),
    };
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="max-w-xs">
        <label htmlFor="activity-kind" className="mb-1.5 block text-sm font-medium">Show</label>
        <Select<ClaimEventKind> id="activity-kind" value={kind} onChange={setKind} options={optionsOf(EVENT_KIND)} placeholder="Everything" clearable />
      </div>
      {events.isLoading ? (
        <PageSpinner />
      ) : events.error ? (
        <div className="flex flex-col items-start gap-3">
          <Alert>{problemMessage(events.error)}</Alert>
          <Button variant="secondary" onClick={() => void events.refetch()}>Try again</Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={History} title="Nothing recorded yet" />
      ) : (
        <>
          <Timeline items={items.map(row)} />
          {events.hasNextPage && (
            <Button variant="secondary" className="self-start" loading={events.isFetchingNextPage} onClick={() => void events.fetchNextPage()}>Load older</Button>
          )}
        </>
      )}
    </div>
  );
}
