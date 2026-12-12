import { CircleCheck, MessageSquareWarning } from 'lucide-react';
import { useState } from 'react';
import { plainDate } from '../../../lib/format';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/EmptyState';
import { documentTitle } from '../documentModel';
import { askedLine, daysOpenText, orderQueries, QUERIES_SHOWN } from '../insurerModel';
import { RaiseQuerySheet, ResolveQuerySheet } from '../sheets/QuerySheets';
import type { Claim, ClaimQuery } from '../types';

/** One query as a card: what was asked, when, how long it has been open, and how it was answered. */
export function QueryCard({ q, letters, onResolve }: { q: ClaimQuery; letters?: string[]; onResolve?: () => void }) {
  const open = q.status === 'OPEN';
  return (
    <li className="flex flex-col gap-2 px-4 py-3" data-testid="query-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex flex-wrap items-center gap-2">
          <Badge tone={open ? 'warn' : 'success'}>{open ? 'Open' : 'Resolved'}</Badge>
          <span className="text-sm text-muted">
            Raised {plainDate(q.raisedOn)}{q.insurerRef ? ` · ref ${q.insurerRef}` : ''}{open && q.daysOpen != null ? ` · ${daysOpenText(q.daysOpen)}` : ''}
            {open && q.expectedBy ? ` · expected by ${plainDate(q.expectedBy)}` : ''}
          </span>
        </p>
        {open && onResolve && <Button variant="secondary" onClick={onResolve}><CircleCheck className="size-4" /> Resolve</Button>}
      </div>
      <p className="break-words text-sm">{askedLine(q) || 'No details recorded'}</p>
      {q.note && <p className="break-words text-sm text-muted">{q.note}</p>}
      {!open && (
        <div className="rounded-lg bg-rail px-3 py-2 text-sm">
          <p className="font-medium">Resolved {q.resolvedOn ? plainDate(q.resolvedOn) : ''}</p>
          {q.resolutionNote && <p className="break-words text-muted">{q.resolutionNote}</p>}
          {!!letters?.length && <p className="text-muted">Letters: {letters.join(', ')}</p>}
        </div>
      )}
    </li>
  );
}

/** The claim's insurer queries: open ones first, with raise and resolve sheets. */
export function QueriesTab({ claim }: { claim: Claim }) {
  const [sheet, setSheet] = useState<{ name: 'raise' } | { name: 'resolve'; queryId: string }>();
  const [all, setAll] = useState(false);
  const can = (a: Claim['allowedActions'][number]) => claim.allowedActions.includes(a);
  const close = () => setSheet(undefined);
  // The claim carries its queries and documents; every write replaces the claim, so they are always current.
  const queries = claim.queries ?? [];
  const ordered = orderQueries(queries);
  const shown = all ? ordered : ordered.slice(0, QUERIES_SHOWN);
  const lettersOf = (q: ClaimQuery) =>
    (q.resolutionDocumentIds ?? []).map((id) => (claim.documents ?? []).find((d) => d.documentId === id)).filter((d) => !!d).map((d) => documentTitle(d));
  const resolving = sheet?.name === 'resolve' ? queries.find((q) => q.id === sheet.queryId) : undefined;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">What the insurer asked for, and how it was answered. A claim may have several.</p>
        {can('RAISE_QUERY') && <Button variant="secondary" onClick={() => setSheet({ name: 'raise' })}><MessageSquareWarning className="size-4" /> Raise query</Button>}
      </div>
      {ordered.length === 0 ? (
        <EmptyState icon={MessageSquareWarning} title="No queries">When the insurer raises a query, record it here.</EmptyState>
      ) : (
        <>
          <ul className="divide-y divide-line rounded-xl border border-line" aria-label="Insurer queries">
            {shown.map((q) => <QueryCard key={q.id} q={q} letters={lettersOf(q)} onResolve={can('RESOLVE_QUERY') ? () => setSheet({ name: 'resolve', queryId: q.id }) : undefined} />)}
          </ul>
          {ordered.length > shown.length && (
            <button type="button" className="self-start text-sm font-medium text-brand hover:underline" onClick={() => setAll(true)}>Show all ({ordered.length})</button>
          )}
        </>
      )}
      {sheet?.name === 'raise' && <RaiseQuerySheet claim={claim} onClose={close} onDone={close} />}
      {resolving && <ResolveQuerySheet claim={claim} query={resolving} onClose={close} onDone={close} />}
    </div>
  );
}
