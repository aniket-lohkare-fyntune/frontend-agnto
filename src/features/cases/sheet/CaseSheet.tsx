import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import { ArrowRight, Ban, BadgeCheck, Pencil, Undo2, UserCheck, UserMinus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { problemMessage } from '../../../lib/api';
import { useMe } from '../../../lib/auth';
import { BUSINESS_TYPE, CASE_STAGE, LOB } from '../../../lib/enums';
import { date, dateTime } from '../../../lib/format';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button, ButtonLink } from '../../../ui/Button';
import { Facts } from '../../../ui/Facts';
import { Sheet } from '../../../ui/Sheet';
import { PageSpinner, Spinner } from '../../../ui/Spinner';
import { Stepper, type StepItem } from '../../../ui/Stepper';
import { useToast } from '../../../ui/Toast';
import { useFormDefinition } from '../../forms/api';
import { isStale, useCase, useCaseCommand } from '../api';
import { caseStatusLine, detailSummary, isExit, isOutstanding, PHASES } from '../outcome';
import { caseFormValues, visibleSections } from '../progress';
import { AgeChip, StageChip } from '../queue/QueueBits';
import { ReturnBanner } from '../ReturnBanner';
import { LeadWonBanner } from '../LeadWonBanner';
import { Documents, SectionSummary } from '../ReviewSubmit';
import type { CaseDetail, Requirement } from '../types';
import { CaseActionBar, type SheetDialog } from './CaseActionBar';
import { ChangeVariantSheet } from './ChangeVariantSheet';
import { IssueSheet } from './IssueSheet';
import { ReasonSheet } from './ReasonSheet';
import { RequirementSheet } from './RequirementSheet';
import { RequirementsPanel } from './RequirementsPanel';
import { PaymentsPanel } from '../../payments/PaymentsPanel';
import { ProductName, productText } from '../ProductName';

type Dialog = SheetDialog | { edit: Requirement } | 'variant';

/** `/proposals/:caseId`: one case for operations (and its agent) — where it stands, what it waits on, what to do next. */
export function CaseSheet() {
  const { caseId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { search } = location;
  const detail = useCase(caseId);
  const [action, setAction] = useState<{ caseId: string; dialog: Dialog } | null>(null);
  const close = () => navigate({ pathname: '/proposals', search }, { replace: true });
  const d = detail.data;
  const issuedPolicy = d?.stage === 'ISSUED' ? d.policy : undefined;
  const title = issuedPolicy ? `Policy #${issuedPolicy.policyNumber}` : d ? `Proposal ${d.caseReference}` : 'Proposal';

  const dialog = d && action?.caseId === d.id ? action.dialog : null;
  const openAction = (dialog: Dialog) => {
    if (d) setAction({ caseId: d.id, dialog });
  };

  return (
    <>
      <Sheet
        open={!dialog}
        keepMounted
        onClose={close}
        wide
        title={title}
        footer={d && <CaseActionBar detail={d} onAction={openAction} returnTo={`${location.pathname}${search}`} />}
      >
        {detail.isLoading ? (
          <PageSpinner />
        ) : !d ? (
          <div className="flex flex-col items-start gap-3">
            <Alert>{problemMessage(detail.error)}</Alert>
            <Button variant="secondary" onClick={() => detail.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <CaseBody
            detail={d}
            refreshing={detail.isFetching}
            onEditRequirement={(r) => openAction({ edit: r })}
            onAddRequirement={() => openAction('addRequirement')}
            onChangeVariant={() => openAction('variant')}
          />
        )}
      </Sheet>
      {d && dialog && <CaseDialog key={d.id} detail={d} dialog={dialog} onClose={() => setAction(null)} />}
    </>
  );
}

function CaseDialog({ detail, dialog, onClose }: { detail: CaseDetail; dialog: Dialog; onClose: () => void }) {
  const toast = useToast();
  const command = useCaseCommand(detail.id);
  const reason = (path: string, done: string) => async (reasonCode: string, note?: string) => {
    await command.mutateAsync({ path, body: { reasonCode, note } });
    toast(done);
    onClose();
  };
  if (typeof dialog === 'object') return <RequirementSheet detail={detail} mode={{ kind: 'edit', requirement: dialog.edit }} onClose={onClose} />;
  switch (dialog) {
    case 'issue':
      return <IssueSheet detail={detail} onClose={onClose} />;
    case 'nstp':
      return <RequirementSheet detail={detail} mode={{ kind: 'nstp' }} onClose={onClose} />;
    case 'addRequirement':
      return <RequirementSheet detail={detail} mode={{ kind: 'add' }} onClose={onClose} />;
    case 'variant':
      return <ChangeVariantSheet detail={detail} onClose={onClose} />;
    case 'return':
      return (
        <ReasonSheet
          title="Return for correction"
          source="RETURN_REASON"
          submitLabel="Return to agent"
          intro={<>{detail.caseReference} goes back to {detail.ownerName ?? 'its agent'} as a draft to fix and resubmit.</>}
          noteHint="The agent sees this note — say exactly what to fix."
          onClose={onClose}
          onSubmit={reason('return', `${detail.caseReference} returned to ${detail.ownerName ?? 'the agent'}`)}
        />
      );
    case 'reject':
      return (
        <ReasonSheet
          title="Reject proposal"
          source="REJECT_REASON"
          submitLabel="Reject"
          danger
          exclude={['COUNTER_OFFER_DECLINED']}
          intro={<>The insurer declined {detail.caseReference}. It closes for good; a fresh attempt is a new proposal.</>}
          onClose={onClose}
          onSubmit={reason('reject', `${detail.caseReference} rejected`)}
        />
      );
    case 'withdraw':
      return (
        <ReasonSheet
          title="Withdraw proposal"
          source="WITHDRAW_REASON"
          submitLabel="Withdraw"
          danger
          intro={<>{detail.caseReference} with {detail.insurerName} closes and can’t be reopened. The lead keeps its other proposals.</>}
          onClose={onClose}
          onSubmit={reason('withdraw', `${detail.caseReference} withdrawn`)}
        />
      );
    default:
      return null;
  }
}

function CaseBody({
  detail,
  refreshing,
  onEditRequirement,
  onAddRequirement,
  onChangeVariant,
}: {
  detail: CaseDetail;
  refreshing: boolean;
  onEditRequirement: (r: Requirement) => void;
  onAddRequirement: () => void;
  onChangeVariant: () => void;
}) {
  const outstanding = (detail.requirements ?? []).filter(isOutstanding).length;
  const tabs = ['Details', `Requirements${outstanding ? ` (${outstanding})` : ''}`, 'Premium & Payment', `Documents (${detail.documents.length})`, 'History'];
  const preferred = detail.stage === 'UNDER_REVIEW' ? 1 : 0;
  const [tab, setTab] = useState(preferred);
  // A case that moves under review (NSTP) opens on its requirements.
  useEffect(() => setTab(preferred), [detail.stage, preferred]);

  return (
    <div className="flex flex-col gap-5">
      <p className="sr-only" aria-live="polite">
        Stage: {CASE_STAGE[detail.stage] ?? detail.stage}
      </p>
      <CaseHeader detail={detail} refreshing={refreshing} onChangeVariant={onChangeVariant} />
      <TabGroup selectedIndex={tab} onChange={setTab}>
        <TabList className="flex overflow-x-auto overflow-y-hidden border-b border-line">
          {tabs.map((t) => (
            <Tab key={t} className="-mb-px min-h-11 shrink-0 grow basis-0 whitespace-nowrap border-b-2 border-transparent px-3 py-3 text-[15px] font-medium text-muted outline-none data-focus:bg-rail data-selected:border-brand data-selected:text-brand">
              {t}
            </Tab>
          ))}
        </TabList>
        <TabPanels className="pt-4">
          <TabPanel>
            <DetailsTab detail={detail} />
          </TabPanel>
          <TabPanel>
            <RequirementsPanel detail={detail} onAdd={onAddRequirement} onEdit={onEditRequirement} />
          </TabPanel>
          <TabPanel>
            <PaymentsPanel caseId={detail.id} label={detail.caseReference} canRecord={!isExit(detail.stage)} />
          </TabPanel>
          <TabPanel>
            <Documents detail={detail} />
          </TabPanel>
          <TabPanel>
            <HistoryTab detail={detail} />
          </TabPanel>
        </TabPanels>
      </TabGroup>
    </div>
  );
}

function stepsFor(detail: CaseDetail): { steps: StepItem[]; current: number } {
  const idx = (stage: string) => PHASES.findIndex((p) => (p.stages as string[]).includes(stage));
  if (!isExit(detail.stage)) {
    const current = idx(detail.stage);
    return { steps: PHASES.map((p, i) => ({ key: p.key, label: p.label, status: i < current ? 'done' : i === current ? (detail.stage === 'ISSUED' ? 'done' : 'current') : 'todo' })), current };
  }
  // An exit: how far it got, then stopped there.
  const reached = Math.max(0, ...detail.history.map((h) => idx(h.fromStage ?? h.toStage)).filter((i) => i >= 0));
  return { steps: PHASES.map((p, i) => ({ key: p.key, label: p.label, status: i < reached ? 'done' : i === reached ? 'failed' : 'todo' })), current: reached };
}

function CaseHeader({ detail, refreshing, onChangeVariant }: { detail: CaseDetail; refreshing: boolean; onChangeVariant: () => void }) {
  const canChangeVariant = (detail.allowedActions ?? []).includes('CHANGE_VARIANT');
  const { steps, current } = stepsFor(detail);
  const status = caseStatusLine(detailSummary(detail));
  const last = detail.history[detail.history.length - 1];
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="truncate text-xl font-semibold">{detail.proposerName ?? detail.caseReference}</span>
            <StageChip stage={detail.stage} />
            {!isExit(detail.stage) && detail.stage !== 'ISSUED' && <AgeChip days={detail.daysInStage ?? 0} stage={detail.stage} />}
          </p>
          <p className="mt-0.5 truncate text-sm text-muted">
            {[detail.insurerName, LOB[detail.lob], [productText(detail.productName, detail.productNameInCatalogue), detail.variantName].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}
          </p>
        </div>
        {refreshing && <Spinner className="mt-1 size-4 shrink-0 text-muted" aria-label="Refreshing" />}
      </div>

      <Stepper steps={steps} current={current} label="Proposal stage" />

      {isExit(detail.stage) && (
        <div role="status" className="flex items-start gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <span className="font-semibold">
              {CASE_STAGE[detail.stage]} {date(detail.stageChangedAt)}
            </span>
            {last?.reasonLabel ? `: ${last.reasonLabel}` : ''}
            {last?.note ? ` — ${last.note}` : ''}
          </p>
        </div>
      )}
      {detail.stage === 'PROPOSAL_IN_PROGRESS' && detail.lastReturn && <ReturnBanner lastReturn={detail.lastReturn} />}
      <LeadWonBanner detail={detail} />
      {status && detail.stage === 'UNDER_REVIEW' && (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm font-medium ${status.tone === 'warn' ? 'bg-warn-soft text-warn' : 'bg-brand-soft text-brand-strong'}`}>
          {status.text}
        </p>
      )}
      {detail.stage === 'ISSUED' && detail.policy && (
        <div role="status" className="flex items-start gap-2 rounded-xl bg-stage-done-soft px-4 py-3 text-sm text-stage-done">
          <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>issued {date(detail.policy.issuedOn)}</p>
        </div>
      )}

      <Facts
        rows={[
          ['Proposal', <span className="tabular-nums">{detail.caseReference}</span>],
          ['Product', <ProductName name={detail.productName} inCatalogue={detail.productNameInCatalogue} />],
          [
            'Variant',
            detail.variantName || detail.variantRequired || canChangeVariant ? (
              <span className="flex flex-wrap items-center gap-x-2">
                {detail.variantName ?? <span className={detail.variantRequired ? 'text-danger' : 'text-muted'}>{detail.variantRequired ? 'Not chosen — needed to issue' : 'None'}</span>}
                {canChangeVariant && (
                  <button type="button" onClick={onChangeVariant} className="-my-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-1.5 text-sm font-semibold text-brand hover:bg-brand-soft">
                    <Pencil className="size-4" aria-hidden /> Change
                  </button>
                )}
              </span>
            ) : undefined,
          ],
          ['UIN', detail.productUin],
          ['Plan', detail.planTypeLabel],
          ['Business', BUSINESS_TYPE[detail.businessType]],
          ['Submitted', detail.submittedAt ? dateTime(detail.submittedAt) : undefined],
          ['Owner', detail.ownerName],
          ['Operations', <OpsAssignee detail={detail} />],
          ...(detail.coverStartsOn ? ([['Cover', `${date(detail.coverStartsOn)}${detail.coverEndsOn ? ` – ${date(detail.coverEndsOn)}` : ''}`]] as [string, string][]) : []),
        ]}
      />
    </section>
  );
}

/** The ops assignee with Assign to me or Take over, and Unassign beside it (when allowed). */
function OpsAssignee({ detail }: { detail: CaseDetail }) {
  const me = useMe();
  const toast = useToast();
  const command = useCaseCommand(detail.id);
  const can = new Set(detail.allowedActions ?? []);
  const run = (path: 'take-over' | 'unassign') =>
    command.mutate(
      { path },
      {
        onSuccess: () => toast(path === 'take-over' ? `${detail.caseReference} is yours` : `${detail.caseReference} unassigned`),
        onError: (e) => !isStale(e) && toast(problemMessage(e), 'error'),
      },
    );
  const mine = detail.opsUserId === me.user.id;
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <span>{mine ? 'You' : (detail.opsUserName ?? <span className="text-muted">Unassigned</span>)}</span>
      {can.has('TAKE_OVER') && (
        <button type="button" onClick={() => run('take-over')} disabled={command.isPending} className="-my-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-1.5 text-sm font-semibold text-brand hover:bg-brand-soft disabled:opacity-50">
          <UserCheck className="size-4" aria-hidden /> {detail.opsUserId ? 'Take over' : 'Assign to me'}
        </button>
      )}
      {can.has('UNASSIGN') && (
        <button type="button" onClick={() => run('unassign')} disabled={command.isPending} className="-my-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-1.5 text-sm font-semibold text-muted hover:bg-rail disabled:opacity-50">
          <UserMinus className="size-4" aria-hidden /> Unassign
        </button>
      )}
    </span>
  );
}

function DetailsTab({ detail }: { detail: CaseDetail }) {
  const location = useLocation();
  const def = useFormDefinition(detail.lob, 'PROPOSAL');
  const values = useMemo(() => (def.data ? caseFormValues(def.data, detail.sections) : undefined), [def.data, detail.sections]);
  const canEdit = (detail.allowedActions ?? []).includes('EDIT');
  if (def.isLoading) return <PageSpinner />;
  if (!def.data || !values) return <Alert>{problemMessage(def.error)}</Alert>;
  const sections = visibleSections(def.data, values, detail.context);
  return (
    <div className="flex flex-col gap-4">
      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rail px-4 py-3">
          <p className="text-sm text-muted">
            {detail.stage === 'PROPOSAL_IN_PROGRESS' ? 'This proposal is a draft with its agent.' : 'Correct details from the insurer before issue — changes save as you type.'}
          </p>
          <ButtonLink to={`/cases/${detail.id}`} replace state={{ returnTo: `${location.pathname}${location.search}` }} variant="secondary" className="h-11">
            <Pencil className="size-4" /> {detail.stage === 'PROPOSAL_IN_PROGRESS' ? 'Open form' : 'Edit details'}
          </ButtonLink>
        </div>
      )}
      {sections.map((s) => (
        <SectionSummary key={s.code} def={def.data!} section={s} values={values} context={detail.context} problems={[]} editable={false} onJump={() => {}} />
      ))}
    </div>
  );
}

const EVENT_ICON = { PROPOSAL_IN_PROGRESS: Undo2, REJECTED: Ban, WITHDRAWN: Ban, ISSUED: BadgeCheck } as Record<string, typeof Undo2>;

function HistoryTab({ detail }: { detail: CaseDetail }) {
  const me = useMe();
  const events = [...detail.history].reverse();
  if (!events.length) return <p className="text-sm text-muted">No changes yet.</p>;
  return (
    <ol className="flex flex-col gap-4" aria-label="Stage history, newest first">
      {events.map((e) => {
        const Icon = (e.fromStage && EVENT_ICON[e.toStage]) || ArrowRight;
        const returned = e.toStage === 'PROPOSAL_IN_PROGRESS' && e.fromStage;
        return (
          <li key={e.id} className="flex gap-3">
            <span className={`grid size-9 shrink-0 place-items-center rounded-full ${e.toStage === 'REJECTED' || e.toStage === 'WITHDRAWN' || returned ? 'bg-danger-soft text-danger' : e.toStage === 'ISSUED' ? 'bg-stage-done-soft text-stage-done' : 'bg-brand-soft text-brand'}`} aria-hidden>
              <Icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {e.fromStage ? (
                  returned ? (
                    'Returned for correction'
                  ) : (
                    <>
                      {CASE_STAGE[e.fromStage]} → {CASE_STAGE[e.toStage]}
                    </>
                  )
                ) : (
                  'Proposal started'
                )}
              </p>
              {e.reasonLabel && (
                <p className="text-sm">
                  <Badge tone={returned ? 'warn' : 'neutral'}>{e.reasonLabel}</Badge>
                </p>
              )}
              {e.note && <p className="mt-1 whitespace-pre-line text-[15px]">“{e.note}”</p>}
              <p className="mt-0.5 text-[13px] text-muted">
                {dateTime(e.occurredAt)}
                {e.actorUserId === me.user.id ? ' · by you' : e.actorName ? ` · by ${e.actorName}` : ''}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
