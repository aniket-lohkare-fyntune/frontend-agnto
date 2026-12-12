import { CASE_STAGE } from '../../lib/enums';
import { plainDate } from '../../lib/format';
import { Badge } from '../../ui/Badge';
import type { PolicySummary } from './types';

/** In force, Expired, Lapsed or Cancelled: the server's list status, the same one the status chips filter on. */
export function PolicyStatusBadge({ p }: { p: PolicySummary }) {
  if (p.listStatus === 'IN_FORCE') return <Badge tone="success">In force</Badge>;
  if (p.listStatus === 'EXPIRED') return <Badge tone="warn">Expired</Badge>;
  if (p.listStatus === 'LAPSED') return <Badge tone="warn">Lapsed</Badge>;
  if (p.listStatus === 'CANCELLED' || p.stage === 'CANCELLED')
    return (
      <span className="inline-flex flex-col items-start gap-0.5">
        <Badge tone="danger">{p.supersededBy ? 'Cancelled: Superseded' : 'Cancelled'}</Badge>
        {!p.supersededBy && p.cancellationReasonLabel && <span className="text-[13px] text-muted">Reason: {p.cancellationReasonLabel}</span>}
        {p.reinstateUntil && <span className="text-[13px] text-muted">Reinstate until {plainDate(p.reinstateUntil)}</span>}
      </span>
    );
  return <Badge>{CASE_STAGE[p.stage] ?? p.stage}</Badge>;
}
