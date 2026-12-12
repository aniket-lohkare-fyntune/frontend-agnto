import { useState } from 'react';
import { Link } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth, useMe } from '../../lib/auth';
import { date, dateTime, moneyText } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Facts } from '../../ui/Facts';
import { Spinner } from '../../ui/Spinner';
import { usePolicyServicing } from './api';
import { DecideServicingSheet, RefundSheet, SubmitServicingSheet, WithdrawServicingSheet } from './ServicingSheets';
import { CHANNEL, KIND, REFUND_STATUS, REQUESTER, STATUS, type ServicingRequest } from './types';

const money = (v?: number) => (v == null ? undefined : moneyText(String(v)));

export function RequestStatusBadge({ r }: { r: ServicingRequest }) {
  if (r.scheduled) return <Badge tone="warn">Cancels on {date(r.effectiveOn)}</Badge>;
  const tone = r.status === 'ACCEPTED' ? 'danger' : r.status === 'REJECTED' || r.status === 'WITHDRAWN' ? 'neutral' : 'brand';
  return <Badge tone={tone}>{STATUS[r.status]}</Badge>;
}

/** The policy's servicing requests, newest first, with what operations can do next on each. */
export function ServicingPanel({ policyId }: { policyId: string }) {
  const requests = usePolicyServicing(policyId);
  if (requests.isLoading) return <Spinner className="size-5 text-muted" aria-label="Loading requests" />;
  if (requests.error) return <Alert>{problemMessage(requests.error)}</Alert>;
  if (!requests.data?.length) return <p className="text-sm text-muted">No cancellation or exit requests.</p>;
  return (
    <ul className="flex flex-col gap-4">
      {requests.data.map((r) => (
        <li key={r.id}>
          <RequestCard r={r} />
        </li>
      ))}
    </ul>
  );
}

type Action = 'submit' | 'decide' | 'withdraw' | 'refund';

export function RequestCard({ r, showPolicy }: { r: ServicingRequest; showPolicy?: boolean }) {
  const { can } = useAuth();
  const me = useMe();
  const [action, setAction] = useState<Action>();
  const decide = can(PERMS.servicingDecide);
  const pending = r.status === 'REQUESTED' || r.status === 'SUBMITTED';
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line p-4" aria-label={`${KIND[r.kind]} request`}>
      <header className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{KIND[r.kind]}</span>
        <RequestStatusBadge r={r} />
        {r.receiptUnverified && <Badge tone="warn">Receipt unverified</Badge>}
        {showPolicy && (
          <Link to={`/policies/${r.policyId}`} className="text-sm text-brand hover:underline">
            {r.customerName} · {r.policyNumber}
          </Link>
        )}
      </header>
      <Facts
        cols={2}
        rows={[
          ['Reason', r.reasonLabel ?? r.reasonCode],
          ['Asked by', [REQUESTER[r.requesterKind], r.requesterName].filter(Boolean).join(' · ')],
          ['Received', `${dateTime(r.receivedAt)} · ${CHANNEL[r.channel]}`],
          ['Asked to end from', r.requestedEffectiveOn && date(r.requestedEffectiveOn)],
          ...(r.kind === 'FREE_LOOK' ? ([['Free look until', r.freeLookEndsOn ? date(r.freeLookEndsOn) : 'Receipt not known']] as [string, string][]) : []),
          ['Insurer reference', r.insurerReference],
          ['Cover ends from', r.effectiveOn && date(r.effectiveOn)],
          ...(r.appliedAt ? ([['Unpaid dues dropped', money(r.unpaidDuesAmount ?? 0)]] as [string, string | undefined][]) : []),
          ...(r.note ? ([['Note', r.note]] as [string, string][]) : []),
          ...(r.decisionNote ? ([["Insurer's note", r.decisionNote]] as [string, string][]) : []),
        ]}
      />
      {r.refund && (
        <div className="rounded-lg bg-rail px-3 py-2 text-sm">
          <p className="font-medium">{REFUND_STATUS[r.refund.status]}</p>
          <p className="text-muted">
            {[
              r.refund.estimatedAmount != null && `Estimate ${money(r.refund.estimatedAmount)}`,
              r.refund.confirmedAmount != null && `Confirmed ${money(r.refund.confirmedAmount)}`,
              r.refund.paidAmount != null && `Paid ${money(r.refund.paidAmount)} on ${date(r.refund.paidOn)}`,
              r.refund.outstandingAmount != null && r.refund.outstandingAmount > 0 && `Outstanding ${money(r.refund.outstandingAmount)}`,
            ]
              .filter(Boolean)
              .join(' · ') || (r.refund.status === 'NOT_DUE' ? 'Nothing to pay back' : 'Amount not known yet')}
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {decide && r.status === 'REQUESTED' && <Button variant="secondary" onClick={() => setAction('submit')}>Sent to insurer</Button>}
        {decide && pending && <Button variant="secondary" onClick={() => setAction('decide')}>Insurer's decision</Button>}
        {pending && (decide || r.takenByUserId === me.user.id) && (
          <Button variant="ghost" onClick={() => setAction('withdraw')}>Withdraw</Button>
        )}
        {decide && r.refund && <Button variant="secondary" onClick={() => setAction('refund')}>Update refund</Button>}
      </div>
      {action === 'submit' && <SubmitServicingSheet r={r} onClose={() => setAction(undefined)} />}
      {action === 'decide' && <DecideServicingSheet r={r} onClose={() => setAction(undefined)} />}
      {action === 'withdraw' && <WithdrawServicingSheet r={r} onClose={() => setAction(undefined)} />}
      {action === 'refund' && <RefundSheet r={r} onClose={() => setAction(undefined)} />}
    </section>
  );
}
