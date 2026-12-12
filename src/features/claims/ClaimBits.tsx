import { Link, useLocation } from 'react-router';
import { LOB } from '../../lib/enums';
import { date, plainDate } from '../../lib/format';
import { Badge } from '../../ui/Badge';
import { benefitName, COVER_CONCERN, dueState, isEnded, istDateTime, ROUTE, statusLabel, statusTone } from './labels';
import type { ClaimCoverConcern, ClaimRow } from './types';

type Badged = Pick<ClaimRow, 'intakeState' | 'status' | 'coverConcerns' | 'entryMode' | 'route'> & { urgency?: string };

/** The status badge and, only when they apply, the urgent, past-record and cover-concern badges. */
export function ClaimBadges({ c, concernNames = false }: { c: Badged; concernNames?: boolean }) {
  const concerns: ClaimCoverConcern[] = c.coverConcerns ?? [];
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge tone={statusTone(c)}>{statusLabel(c)}</Badge>
      {c.urgency === 'URGENT' && <Badge tone="danger">Urgent</Badge>}
      {c.entryMode === 'HISTORICAL' && <Badge>Past record</Badge>}
      {concernNames
        ? concerns.map((k) => <Badge key={k} tone="warn">{COVER_CONCERN[k].label}</Badge>)
        : concerns.length > 0 && (
            <Badge tone="warn" className="cursor-help">
              <span title={concerns.map((k) => COVER_CONCERN[k].label).join(', ')}>
                {concerns.length === 1 ? COVER_CONCERN[concerns[0]].label : `${concerns.length} cover concerns`}
              </span>
            </Badge>
          )}
    </span>
  );
}

/** "Private car · Own damage · Cashless". */
export function coverText(r: { lob?: keyof typeof LOB; benefitCode?: string; benefitLabel?: string; route?: keyof typeof ROUTE }) {
  return [r.lob && (LOB[r.lob] ?? r.lob), benefitName(r.benefitCode, r.benefitLabel), r.route && ROUTE[r.route]].filter(Boolean).join(' · ');
}

/** The next action with its due time (red once overdue). */
export function NextAction({ c }: { c: Pick<ClaimRow, 'nextAction' | 'nextActionDueAt' | 'intakeState' | 'createdAt' | 'status' | 'entryMode'> }) {
  if (c.intakeState === 'DRAFT') return <span className="text-muted">Draft{c.createdAt ? ` · started ${date(c.createdAt)}` : ''}</span>;
  if (isEnded(c.status) || c.entryMode === 'HISTORICAL') return <span className="text-muted">—</span>;
  const state = dueState(c.nextActionDueAt);
  return (
    <span className="flex flex-col">
      <span className={c.nextAction ? '' : 'text-warn'}>{c.nextAction ?? 'No next action'}</span>
      {c.nextActionDueAt && (
        <span className={`text-sm ${state === 'overdue' ? 'font-medium text-danger' : 'text-muted'}`}>
          {state === 'overdue' ? 'Overdue · ' : 'Due '}
          {istDateTime(c.nextActionDueAt)}
        </span>
      )}
    </span>
  );
}

/** A short list of claims (a policy's or a customer's), each opening the claim. */
export function ClaimMiniList({ rows, empty }: { rows: ClaimRow[]; empty: string }) {
  const { pathname, search } = useLocation();
  if (!rows.length) return <p className="py-6 text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
          <div className="min-w-0">
            <Link to={r.intakeState === 'DRAFT' ? `/claims/${r.id}/intake` : `/claims/${r.id}`} state={{ from: pathname + search }} className="font-semibold text-brand hover:underline">
              {r.reference}
            </Link>
            <p className="text-sm text-muted">
              {coverText(r)}
              {r.eventOn ? ` · event ${plainDate(r.eventOn)}` : ''}
            </p>
            {r.customerName && <p className="text-sm text-muted">{[r.customerName, r.policyNumber].filter(Boolean).join(' · ')}</p>}
          </div>
          <ClaimBadges c={r} />
        </li>
      ))}
    </ul>
  );
}
