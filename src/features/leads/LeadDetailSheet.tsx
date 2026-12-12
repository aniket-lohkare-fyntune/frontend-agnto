import { AlarmClock, CopyCheck, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { isClosed, LOB, LOB_INFO, TIMELINE } from '../../lib/enums';
import { dateTime, daysFrom, when } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { PriorityPill } from '../../ui/PriorityPill';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { StageTrack } from '../../ui/StageTrack';
import { useLead } from './api';
import { AssignForm } from './forms/AssignForm';
import { EditLeadForm } from './forms/EditLeadForm';
import { LogActivityForm } from './forms/LogActivityForm';
import { LoseLeadForm } from './forms/LoseLeadForm';
import { PriorityForm } from './forms/PriorityForm';
import { ReopenForm } from './forms/ReopenForm';
import { RescheduleForm } from './forms/RescheduleForm';
import { useLeadCases } from '../cases/api';
import { casePath, LeadCases } from '../cases/CaseCard';
import { StartProposalSheet } from '../cases/StartProposalSheet';
import { LeadActionsBar, type LeadAction, type ProposalOffer } from './LeadActionsBar';
import { LeadInfoTabs } from './LeadInfoTabs';
import type { LeadDetail } from './types';

/** Actions a list row can start straight away (`?do=`); the sheet opens with that form up. */
export const QUICK_LEAD_ACTIONS: LeadAction[] = ['edit', 'log', 'reschedule', 'priority', 'assign'];

export function LeadDetailSheet() {
  const { leadId } = useParams();
  const navigate = useNavigate();
  const { search, key } = useLocation();
  const { can } = useAuth();
  const { data: lead, isLoading, error } = useLead(leadId);
  const [params, setParams] = useSearchParams();
  const canUpdate = can(PERMS.leadUpdate);
  // Started from a list row: once that one form is done, go straight back to the list.
  const requested = params.get('do') as LeadAction | null;
  const requestedQuick = canUpdate && requested && QUICK_LEAD_ACTIONS.includes(requested) ? requested : null;
  const [quick, setQuick] = useState<LeadAction | null>(() => {
    return requestedQuick;
  });
  const [action, setAction] = useState<LeadAction | null>(() => requestedQuick);
  const canReadCases = can(PERMS.caseRead);
  const cases = useLeadCases(leadId, canReadCases);
  // Proposals start on an open lead whose LOB takes them (S5.1); the latest draft is the one to carry on with.
  const eligible = !!lead && !isClosed(lead.stage) && !!LOB_INFO[lead.lob]?.casesEnabled && can(PERMS.caseCreate);
  const draft = cases.data?.find((c) => c.stage === 'PROPOSAL_IN_PROGRESS');
  const proposal: ProposalOffer | null = eligible ? { resumeTo: draft ? casePath(draft) : undefined } : null;
  // Go back to wherever the lead was opened from (Today, list, search); direct links fall back to the list.
  const close = () => (key !== 'default' ? navigate(-1) : navigate({ pathname: '/leads', search }));

  useEffect(() => {
    if (!requestedQuick) return;
    setQuick(requestedQuick);
    setAction(requestedQuick);
  }, [leadId, requestedQuick]);

  // Drop `do` so a reload or a shared link opens the plain sheet.
  useEffect(() => {
    if (!params.has('do')) return;
    const next = new URLSearchParams(params);
    next.delete('do');
    setParams(next, { replace: true });
  }, [params, setParams]);

  const onAction = (a: LeadAction) => setAction(a);

  return (
    <>
      {action !== 'edit' && (
        <Sheet open onClose={close} title="Lead details" footer={lead && <LeadActionsBar lead={lead} canUpdate={canUpdate} onAction={onAction} proposal={proposal} />}>
          {isLoading ? (
            <PageSpinner />
          ) : error || !lead ? (
            <Alert>{problemMessage(error)}</Alert>
          ) : (
            <div className="flex flex-col gap-5">
              <LeadHeader lead={lead} />
              <Link to={`/customers/${lead.party.id}`} className="self-start text-sm font-medium text-brand hover:underline">Open Customer 360</Link>
              <StageTrack stage={lead.stage} stageBeforeClose={lead.stageBeforeClose} reached={lead.reachedStages} />
              {lead.openFollowUp && lead.openFollowUp.status === 'OPEN' && (
                <FollowUpBanner dueAt={lead.openFollowUp.dueAt} onReschedule={canUpdate ? () => setAction('reschedule') : undefined} />
              )}
              {canReadCases && <LeadCases leadId={lead.id} lob={lead.lob} wonRecordId={lead.wonInsuranceRecordId} onStart={eligible ? () => setAction('startProposal') : undefined} />}
              <LeadInfoTabs lead={lead} onLog={canUpdate && !isClosed(lead.stage) ? () => setAction('log') : undefined} />
            </div>
          )}
        </Sheet>
      )}

      {lead && action && <ActionForm action={action} lead={lead} canUpdate={canUpdate} onClose={action === quick ? close : () => setAction(null)} />}
    </>
  );
}

function ActionForm({ action, lead, canUpdate, onClose }: { action: LeadAction; lead: LeadDetail; canUpdate: boolean; onClose: () => void }) {
  switch (action) {
    case 'log':
      return <LogActivityForm lead={lead} onClose={onClose} />;
    case 'assign':
      return <AssignForm lead={lead} onClose={onClose} />;
    case 'priority':
      return <PriorityForm lead={lead} onClose={onClose} />;
    case 'edit':
      return canUpdate && !isClosed(lead.stage) ? <EditLeadForm lead={lead} onClose={onClose} /> : null;
    case 'lose':
      return <LoseLeadForm lead={lead} onClose={onClose} />;
    case 'reopen':
      return <ReopenForm lead={lead} onClose={onClose} />;
    case 'startProposal':
      return <StartProposalSheet lead={lead} onClose={onClose} />;
    case 'reschedule':
      return lead.openFollowUp ? <RescheduleForm lead={lead} followUp={lead.openFollowUp} onClose={onClose} /> : null;
    default:
      return null;
  }
}

function LeadHeader({ lead }: { lead: LeadDetail }) {
  return (
    <section className="rounded-xl border border-line">
      <div className="flex items-center gap-4 p-4">
        <Avatar name={lead.party.displayName} size="lg" />
        <div className="min-w-0">
          <p className="truncate text-xl font-semibold">{lead.party.displayName}</p>
          {lead.party.mobile && (
            <a href={`tel:${lead.party.mobile}`} className="mt-0.5 inline-flex items-center gap-1.5 text-muted hover:text-brand">
              <Phone className="size-4" /> <span className="tabular-nums">{lead.party.mobile}</span>
            </a>
          )}
          {lead.party.possibleDuplicate && (
            <Badge tone="warn" className="mt-1.5">
              <CopyCheck className="size-3.5" /> Possible duplicate customer
            </Badge>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-2 border-t border-line md:grid-cols-4 [&>div]:border-line [&>div]:p-3.5 max-md:[&>div:nth-child(odd)]:border-r md:[&>div:not(:last-child)]:border-r max-md:[&>div:nth-child(-n+2)]:border-b">
        <div>
          <dt className="text-[13px] text-muted">Line of business</dt>
          <dd className="font-semibold">{LOB[lead.lob]}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">Priority</dt>
          <dd className="mt-0.5"><PriorityPill band={lead.priority} /></dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">Assigned to</dt>
          <dd className="truncate font-semibold">{lead.assigneeName ?? 'Unassigned'}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">Wants to buy</dt>
          <dd className="font-semibold">{lead.purchaseTimeline ? TIMELINE[lead.purchaseTimeline] : '—'}</dd>
        </div>
      </dl>
      <dl className="flex items-center justify-between gap-4 border-t border-line px-3.5 py-3">
        <div className="min-w-0">
          <dt className="text-[13px] text-muted">Created by</dt>
          <dd className="truncate font-semibold">{lead.createdByName ?? '—'}</dd>
        </div>
        <div className="shrink-0 text-right">
          <dt className="text-[13px] text-muted">Created on</dt>
          <dd className="font-semibold tabular-nums">{dateTime(lead.createdAt)}</dd>
        </div>
      </dl>
    </section>
  );
}

function FollowUpBanner({ dueAt, onReschedule }: { dueAt: string; onReschedule?: () => void }) {
  const overdue = daysFrom(dueAt) < 0;
  return (
    <div className={`flex items-center gap-3 rounded-xl px-4 py-3 ${overdue ? 'bg-danger-soft text-danger' : 'bg-brand-soft text-brand-strong'}`}>
      <AlarmClock className="size-5 shrink-0" />
      <p className="flex-1 text-sm">
        <span className="font-semibold">Follow-up {overdue ? 'overdue' : 'due'}</span>
        <span className="block">{when(dueAt)}</span>
      </p>
      {onReschedule && (
        <Button variant="ghost" onClick={onReschedule}>
          Reschedule
        </Button>
      )}
    </div>
  );
}
