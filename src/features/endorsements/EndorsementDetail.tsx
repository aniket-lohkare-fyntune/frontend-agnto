import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { ArrowLeft, ChevronDown, RotateCcw, Undo2, UserRoundPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { LOB } from '../../lib/enums';
import { date, dateTime, moneyText } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Facts } from '../../ui/Facts';
import { Timeline } from '../../ui/Timeline';
import { useToast } from '../../ui/Toast';
import { problemMessage } from '../../lib/api';
import { displayValue } from '../policies/correctionValues';
import { AssignEndorsementSheet, RefundSheet, WithdrawEndorsementSheet } from './ActionSheets';
import { useRaiseAgain } from './api';
import { FollowUpBanner } from './FollowUpBanner';
import { PolicyVersionSheet } from '../policies/PolicyVersionSheet';
import { StatusBadge } from './EndorsementBits';
import { isOpen, numberText, PREMIUM_CHANGE_LABEL, reasonsText } from './model';
import type { EndorsementEvent, EndorsementLine, EndorsementView } from './types';
import { LIVES, livesText } from './lobCards';

const EVENT: Record<EndorsementEvent['type'], string> = {
  RAISED: 'Raised', SAVED: 'Saved', SENT: 'Sent to the insurer', APPROVED: 'Approved', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn',
  ASSIGNED: 'Assigned', UNASSIGNED: 'Unassigned', REFUND_UPDATED: 'Refund received', CORRECTED: 'Corrected', FOLLOW_UP: 'Follow-up',
};
const pretty = (k: string) => k.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
const rupees = (v?: number | null) => (v == null ? undefined : moneyText(String(v)));

interface LegacyChange { field: string; old?: string | null; new?: string | null; file?: boolean }

/** Changes a migrated endorsement made in the old system that are not policy fields here (name, age, address ...): kept on its RAISED event. */
function legacyChanges(view: EndorsementView): LegacyChange[] {
  const legacy = view.events.find((ev) => ev.type === 'RAISED')?.payload?.legacy;
  const changes = legacy && typeof legacy === 'object' ? (legacy as { changes?: unknown }).changes : undefined;
  return Array.isArray(changes) ? changes.filter((c): c is LegacyChange => !!c && typeof c === 'object' && typeof (c as LegacyChange).field === 'string') : [];
}

/** A closed, or view-only, endorsement: what it was, what it changed (old and new), the premium, and the folded activity log. */
export function EndorsementDetail({ view }: { view: EndorsementView }) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const raiseAgain = useRaiseAgain(view.id);
  const [assigning, setAssigning] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const legacy = legacyChanges(view);
  const [version, setVersion] = useState<{ before: boolean }>();
  const a = view.actions;
  const back = () => (location.key !== 'default' ? navigate(-1) : navigate('/endorsements'));
  const p = view.premium;

  const again = () =>
    raiseAgain.mutate(undefined, {
      onSuccess: (v) => navigate(`/endorsements/${v.id}`),
      onError: (e) => toast(problemMessage(e), 'error'),
    });

  const lineText = (l: EndorsementLine) => {
    if (l.action === 'ADD_ITEM') {
      // The server labels the new item's values in form order; the raw map is the fallback.
      const shown = l.values ?? Object.entries((l.newValue ?? {}) as Record<string, unknown>).map(([key, value]) => ({ key, label: pretty(key), value }));
      return { label: `Added ${l.itemTitle ?? 'person'}`, before: '—', after: shown.map((v) => `${v.label}: ${displayValue(v.value)}`).join(', ') || '—' };
    }
    if (l.action === 'REMOVE_ITEM') return { label: `Removed ${l.itemTitle ?? 'person'}`, before: l.itemTitle ?? '—', after: 'Removed' };
    if (l.action === 'CHANGE_PROPOSER') return { label: 'Owner', before: view.transfer?.currentProposerName ?? '—', after: view.transfer?.newProposerName ?? '—' };
    // A group health lives count also says how many lives were added and deleted.
    const lives = livesText(l.details ?? undefined, l.fieldKey === LIVES.dependants ? 'dependants' : 'employees');
    return { label: `${l.fieldLabel ?? pretty(l.fieldKey ?? '')}${l.itemTitle ? ` · ${l.itemTitle}` : l.sectionLabel ? ` · ${l.sectionLabel}` : ''}`, before: displayValue(l.oldValue), after: `${displayValue(l.newValue)}${lives ? ` (${lives})` : ''}` };
  };

  return (
    <div className="flex flex-col gap-5 pb-10">
      <header className="flex flex-col gap-2">
        <button type="button" onClick={back} className="-ml-1 flex items-center gap-2 self-start rounded px-1 py-1 text-sm hover:text-brand"><ArrowLeft className="size-4" /> Back</button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">Endorsement{view.endorsementNumber ? ` · ${view.endorsementNumber}` : ''} <StatusBadge status={view.status} entryMode={view.entryMode} />{view.isLatestApproved && <Badge tone="success">Latest</Badge>}</h1>
            <p className="text-sm text-muted">
              <Link to={`/policies/${view.policy.id}`} className="font-medium text-brand hover:underline">{view.policy.policyNumber ?? view.policy.coverNoteNumber}</Link>
              {' · '}{[view.policy.customerName, LOB[view.policy.lob] ?? view.policy.lob, view.policy.insurerName].filter(Boolean).join(' · ')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {a.assign && <Button variant="secondary" onClick={() => setAssigning(true)}><UserRoundPlus className="size-4" aria-hidden /> Assign</Button>}
            {a.withdraw && <Button variant="secondary" onClick={() => setWithdrawing(true)}><Undo2 className="size-4" aria-hidden /> Withdraw</Button>}
            {a.raiseAgain && <Button loading={raiseAgain.isPending} onClick={again}><RotateCcw className="size-4" aria-hidden /> Raise again</Button>}
            {a.refund && <Button onClick={() => setRefunding(true)}>Refund received</Button>}
          </div>
        </div>
      </header>
      {view.laterApproved && (
        <Alert tone="info">
          <span className="flex flex-wrap items-center gap-x-2">
            This is not the latest endorsement on the policy. A later one{view.laterApproved.number ? ` (${view.laterApproved.number})` : ''} was approved{view.laterApproved.approvedAt ? ` on ${date(view.laterApproved.approvedAt)}` : ''}.
            <Link to={`/endorsements/${view.laterApproved.endorsementId}`} className="font-semibold underline">Open it</Link>
          </span>
        </Alert>
      )}
      {view.status === 'APPROVED' && <FollowUpBanner endorsementId={view.id} />}
      {/* A migrated endorsement has no before-image, so there is no policy version to show (as on the policy's endorsement history). */}
      {view.status === 'APPROVED' && view.entryMode !== 'HISTORICAL' && (
        <div role="group" aria-label="Policy before and after this endorsement" className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setVersion({ before: true })}>View policy before this endorsement</Button>
          <Button variant="secondary" onClick={() => setVersion({ before: false })}>View policy as of this endorsement</Button>
        </div>
      )}
      {isOpen(view.status) && !a.edit && <Alert tone="info">You can view this endorsement. It is with {view.assignee?.name ?? 'nobody'}, who can edit it.</Alert>}
      {view.warnings.map((w) => <Alert key={w.code} tone="info">{w.message}</Alert>)}
      <section className="rounded-2xl border border-line p-4 md:p-5">
        <Facts rows={[
          ['Reasons', reasonsText(view.reasons.map((r) => (r.otherText ? `Other: ${r.otherText}` : r.name)))],
          ['Premium change', view.premiumChange ? PREMIUM_CHANGE_LABEL[view.premiumChange] : undefined],
          ['Remark', view.remark],
          ['Raised', `${date(view.raisedAt)}${view.raisedBy?.name ? ` by ${view.raisedBy.name}` : ''}`],
          ['Assigned to', view.assignee?.name],
          ['With insurer since', view.withInsurerOn && date(view.withInsurerOn)],
          ['Effective from', view.effectiveOn && date(view.effectiveOn)],
          ['Issued on', view.issuedOn && date(view.issuedOn)],
          ['Decided', view.decidedAt && `${dateTime(view.decidedAt)}${view.decidedBy?.name ? ` by ${view.decidedBy.name}` : ''}`],
          ['Rejection reason', view.rejectionReason],
          ['Withdrawn because', view.withdrawNote],
          ['Letter', view.documents.letterName],
        ]} />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">What changed</h2>
        {!view.lines.length && !legacy.length && <p className="text-sm text-muted">No detail was changed on this endorsement.</p>}
        {!!view.lines.length && (
          <ul className="divide-y divide-line rounded-xl border border-line px-4">
            {view.lines.map((l) => {
              const t = lineText(l);
              return (
                <li key={l.id} className="py-3">
                  <p className="text-[13px] text-muted">{t.label}</p>
                  <p className="flex flex-wrap items-baseline gap-x-2 text-[15px]">
                    <span className="text-muted line-through decoration-muted/60">{t.before}</span>
                    <span aria-label="becomes">→</span>
                    <span className="font-semibold text-stage-done">{t.after}</span>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        {!!legacy.length && (
          <>
            {!!view.lines.length && <p className="text-[13px] text-muted">Also recorded in the old system</p>}
            <ul className="divide-y divide-line rounded-xl border border-line px-4">
              {legacy.map((c, i) => (
                <li key={i} className="py-3">
                  <p className="text-[13px] text-muted">{c.field}</p>
                  {c.file ? <p className="text-[15px]">File replaced</p> : (
                    <p className="flex flex-wrap items-baseline gap-x-2 text-[15px]">
                      <span className="text-muted line-through decoration-muted/60">{c.old || '—'}</span>
                      <span aria-label="becomes">→</span>
                      <span className="font-semibold text-stage-done">{c.new || '—'}</span>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {p && (p.grossPremium != null || p.newInstalmentAmount != null) && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{view.premiumChange === 'REFUND' ? 'Refund' : 'Extra premium'}</h2>
          <Facts rows={[
            ['Net', rupees(p.netPremium)], ['Tax', rupees(p.taxAmount)], ['Gross', rupees(p.grossPremium)],
            ['New installment', rupees(p.newInstalmentAmount)], ['From', p.newInstalmentFrom && date(p.newInstalmentFrom)],
            ['Paid now', p.paymentNow?.paid ? `${rupees(p.paidNowAmount) ?? 'Yes'}${p.paymentNow.paidOn ? ` on ${date(p.paymentNow.paidOn)}` : ''}` : undefined],
          ]} />
          {view.refund && (
            <p className="text-sm">
              Refund {view.refund.status === 'RECEIVED' ? 'received' : 'expected'}: <strong>{rupees(view.refund.status === 'RECEIVED' ? view.refund.receivedAmount : view.refund.amount)}</strong>
              {view.refund.receivedOn && ` on ${date(view.refund.receivedOn)}`}{view.refund.reference && ` · ${view.refund.reference}`}
            </p>
          )}
        </section>
      )}
      <Disclosure as="section" className="group rounded-2xl border border-line">
        <DisclosureButton className="flex min-h-12 w-full items-center justify-between px-4 text-left font-semibold outline-none data-focus:bg-rail">
          Activity ({view.events.length}) <ChevronDown className="size-4 text-muted transition-transform group-data-open:rotate-180" aria-hidden />
        </DisclosureButton>
        <DisclosurePanel className="border-t border-line px-4 py-4">
          <Timeline items={[...view.events].reverse().map((ev, i) => ({
            key: i,
            title: EVENT[ev.type] ?? ev.type,
            body: ev.note,
            meta: `${dateTime(ev.occurredAt)}${ev.actorName ? ` · ${ev.actorName}` : ''}`,
          }))} />
        </DisclosurePanel>
      </Disclosure>
      {assigning && <AssignEndorsementSheet target={{ id: view.id, version: view.version, label: numberText(view), assigneeUserId: view.assignee?.userId, assigneeName: view.assignee?.name }} onClose={() => setAssigning(false)} />}
      {withdrawing && <WithdrawEndorsementSheet target={{ id: view.id, version: view.version, label: numberText(view) }} onClose={() => setWithdrawing(false)} />}
      {version && <PolicyVersionSheet policyId={view.policy.id} which={view.id} before={version.before} onClose={() => setVersion(undefined)} />}
      {refunding && <RefundSheet endorsement={view} onClose={() => setRefunding(false)} />}
    </div>
  );
}
