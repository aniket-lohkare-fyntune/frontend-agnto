import { Link } from 'react-router';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { PageSpinner } from '../../ui/Spinner';
import { Alert } from '../../ui/Alert';
import { problemMessage } from '../../lib/api';
import { date, moneyText, plainDate } from '../../lib/format';
import { useState } from 'react';
import { usePolicyEndorsements } from '../endorsements/api';
import { StatusBadge } from '../endorsements/EndorsementBits';
import { isOpen, numberText, PREMIUM_CHANGE_LABEL, reasonsText } from '../endorsements/model';
import { endorsementHistory } from './endorsed';
import { PolicyVersionSheet } from './PolicyVersionSheet';
import type { PolicyDetail } from './types';

/** Rows shown before "Show all". */
const CAP = 10;

/**
 * The policy's endorsements: the approved ones from the timeline (number, Latest tag, approved and effective dates, reasons, premium) and
 * the closed ones that were rejected or withdrawn. A row opens the endorsement; "View policy as of this endorsement" opens that version.
 */
export function EndorsementHistory({ p }: { p: PolicyDetail }) {
  const all = usePolicyEndorsements(p.id);
  const [showAll, setShowAll] = useState(false);
  const [viewing, setViewing] = useState<{ which: string; before?: boolean }>();
  const approved = endorsementHistory(p.timeline);
  const rows = all.data ?? [];
  const closedOther = rows.filter((r) => !isOpen(r.status) && r.status !== 'APPROVED');
  const total = approved.length + closedOther.length;
  const shownApproved = showAll ? approved : approved.slice(0, CAP);
  const shownOther = showAll ? closedOther : closedOther.slice(0, Math.max(0, CAP - shownApproved.length));
  if (all.isLoading && !approved.length) return <PageSpinner />;
  return (
    <div className="flex flex-col gap-4">
      {all.error && <Alert>{problemMessage(all.error)}</Alert>}
      {total === 0 && <p className="text-sm text-muted">No endorsement has been approved on this policy yet.</p>}
      {p.originalValues && (
        <Button variant="secondary" className="self-start" onClick={() => setViewing({ which: 'original' })}>View the policy as issued</Button>
      )}
      <ul className="flex flex-col gap-3">
        {shownApproved.map((e) => {
          const x = e.endorsement!;
          const migrated = rows.find((r) => r.id === x.endorsementId)?.entryMode === 'HISTORICAL';
          return (
            <li key={x.endorsementId} className="rounded-xl border border-line p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/endorsements/${x.endorsementId}`} className="font-semibold text-brand hover:underline">Endorsement {x.endorsementNumber ?? `#${e.ordinal}`}</Link>
                {e.latest && <Badge tone="success">Latest</Badge>}
                <Badge tone="success">Approved</Badge>
                {migrated && <Badge tone="neutral">Migrated</Badge>}
              </div>
              <p className="mt-1 text-sm">{reasonsText(x.reasons ?? []) || 'No reason recorded'}</p>
              <p className="mt-0.5 text-[13px] text-muted">
                {[`Approved ${date(e.occurredAt)}`, x.effectiveOn && `effective ${plainDate(x.effectiveOn)}`, x.premiumChange && x.premiumChange !== 'NONE' ? `${PREMIUM_CHANGE_LABEL[x.premiumChange].toLowerCase()}${x.grossPremium != null ? ` ${moneyText(String(x.grossPremium))}` : ''}` : undefined, x.actorName && `by ${x.actorName}`].filter(Boolean).join(' · ')}
              </p>
              <div className="mt-1 flex flex-wrap gap-x-4">
                {/* A migrated endorsement has no before-image, so there is no version to show. */}
                {!migrated && (
                  <button type="button" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline" onClick={() => setViewing({ which: x.endorsementId })}>
                    View policy as of this endorsement
                  </button>
                )}
                <Link to={`/endorsements/${x.endorsementId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline">Open endorsement</Link>
              </div>
            </li>
          );
        })}
        {shownOther.map((r) => (
          <li key={r.id} className="rounded-xl border border-line p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Link to={`/endorsements/${r.id}`} className="font-semibold text-brand hover:underline">Endorsement {numberText(r)}</Link>
              <StatusBadge status={r.status} entryMode={r.entryMode} />
            </div>
            <p className="mt-1 text-sm">{reasonsText(r.reasons)}</p>
            <p className="mt-0.5 text-[13px] text-muted">Raised {date(r.raisedAt)}{r.raisedByName ? ` by ${r.raisedByName}` : ''}</p>
          </li>
        ))}
      </ul>
      {total > CAP && <Button variant="ghost" className="self-start" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>{showAll ? 'Show fewer' : `Show all ${total}`}</Button>}
      {viewing && <PolicyVersionSheet policyId={p.id} which={viewing.which} before={viewing.before} onClose={() => setViewing(undefined)} />}
    </div>
  );
}
