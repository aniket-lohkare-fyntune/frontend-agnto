import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, ExternalLink, FilePlus2, NotebookPen, RotateCcw, ShieldCheck, UserRoundPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, ApiProblem, problemMessage, type Page } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { CASE_STAGE, LOB, planTypeInfo, type CaseStage } from '../../lib/enums';
import { date, dateTime, daysFrom, plainDate } from '../../lib/format';
import { applyProblem } from '../../lib/problem';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Facts } from '../../ui/Facts';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { SearchSelectField } from '../../ui/SearchSelect';
import { SelectField } from '../../ui/SelectField';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { TextArea } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { Timeline } from '../../ui/Timeline';
import { isStale, useCaseOptions } from '../cases/api';
import type { PolicySummary } from '../policies/types';
import { fetchRenewalPrefill, renewalAssignees, useAssignRenewal, useCloseRenewal, usePlanRenewal, useReopenRenewal, useRenewalItem, useStartRenewalProposal } from './api';
import { ExpiryBadge, expiryText } from './RenewalsPage';
import { COMPONENT, LOST, OUTCOME, cancelledSuccessorNote, WORK_STATE, type RenewalEvent, type RenewalItem, type RenewalOutcome } from './types';

const STALE = 'This renewal changed while you were here. The latest version is loaded — check it and try again.';
const bannerOf = (e: unknown, apply: () => string | undefined) => (isStale(e) ? STALE : apply());

/** Proposal stages that no longer count as work in progress on the renewal. */
const DONE_STAGES: CaseStage[] = ['ISSUED', 'CANCELLED', 'REJECTED', 'WITHDRAWN'];

/** One renewal item over the queue: its policy, next step, history and outcome. */
export function RenewalItemSheet() {
  const { itemId } = useParams();
  const navigate = useNavigate();
  const { search } = useLocation();
  const { can } = useAuth();
  const item = useRenewalItem(itemId);
  const [params, setParams] = useSearchParams();
  // Started from a list row (`?do=`): the sheet opens with that form up and closes with it.
  const [quick] = useState(() => {
    const requested = params.get('do') as Action | null;
    return requested && QUICK_RENEWAL_ACTIONS.includes(requested) ? requested : undefined;
  });
  const [action, setAction] = useState<Action | undefined>(quick);
  useEffect(() => {
    if (!params.has('do')) return;
    const next = new URLSearchParams(params);
    next.delete('do');
    setParams(next, { replace: true });
  }, [params, setParams]);
  const close = () => navigate({ pathname: '/renewals', search });
  const r = item.data;
  const notFound = item.error instanceof ApiProblem && item.error.status === 404;
  const activeAction = r && action && (
    (action === 'close' || action === 'reopen')
      || (r.workState !== 'CLOSED' && (action !== 'assign' || can(PERMS.renewalAssign)))
  ) ? action : undefined;

  if (r && activeAction) {
    const done = () => (activeAction === quick ? close() : setAction(undefined));
    if (activeAction === 'assign') return <AssignSheet r={r} onClose={done} />;
    if (activeAction === 'remark') return <RemarkSheet r={r} onClose={done} />;
    if (activeAction === 'close') return <CloseRenewalSheet r={r} onClose={done} />;
    return <ReopenSheet r={r} onClose={done} />;
  }

  return (
    <Sheet open onClose={close} wide title={r ? `Renewal · ${r.customerName}` : 'Renewal'}>
      {item.isLoading ? (
        <PageSpinner />
      ) : !r ? (
        <div className="flex flex-col items-start gap-3">
          <Alert>{notFound ? 'This renewal doesn’t exist or isn’t one you can see.' : problemMessage(item.error)}</Alert>
          {!notFound && <Button variant="secondary" onClick={() => item.refetch()}>Try again</Button>}
        </div>
      ) : (
        <RenewalBody r={r} onActionChange={setAction} />
      )}
    </Sheet>
  );
}

export type Action = 'assign' | 'remark' | 'close' | 'reopen';

/** What a renewals list row can start straight away. */
export const QUICK_RENEWAL_ACTIONS: Action[] = ['assign', 'remark'];

function RenewalBody({ r, onActionChange }: { r: RenewalItem; onActionChange: (action?: Action) => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [busy, setBusy] = useState<'proposal' | 'booking'>();
  const [existingPromptOpen, setExistingPromptOpen] = useState(false);
  const startProposal = useStartRenewalProposal(r.id);

  const activeProposals = (r.proposals ?? [])
    .filter((c) => !DONE_STAGES.includes(c.stage))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const latestProposal = activeProposals[0];

  // Same insurer by default, the suggested plan, and the product while it offers that plan; the draft can change them.
  const createNewProposal = async () => {
    setBusy('proposal');
    try {
      const prefill = await fetchRenewalPrefill(r.id);
      if (!prefill.insurerId) throw new Error('Choose the insurer to renew with');
      const started = await startProposal.mutateAsync({ key: crypto.randomUUID(), insurerId: prefill.insurerId, productId: prefill.productId, variantId: prefill.variantId, planTypeCode: prefill.planTypeCode });
      toast(`Renewal proposal ${started.caseReference} started`);
      (started as { warnings?: string[] }).warnings?.forEach((w) => toast(w));
      navigate(`/cases/${started.id}`);
    } catch (e) {
      toast(problemMessage(e), 'error');
    } finally {
      setBusy(undefined);
    }
  };

  const propose = () => {
    if (latestProposal) {
      setExistingPromptOpen(true);
      return;
    }
    void createNewProposal();
  };

  const book = async () => {
    setBusy('booking');
    try {
      navigate('/policies', { state: { renewal: await fetchRenewalPrefill(r.id), back: { pathname: '/renewals', search } } });
    } catch (e) {
      toast(problemMessage(e), 'error');
      setBusy(undefined);
    }
  };
  const open = r.workState !== 'CLOSED';
  const motorDates = r.ownDamageEndsOn || r.thirdPartyEndsOn;
  // What the renewal is suggested as: a bundled policy's own damage renews as standalone OD linked to its running TP.
  const suggestion = useQuery({ queryKey: ['renewal-prefill', r.id], queryFn: () => fetchRenewalPrefill(r.id), enabled: open });
  const suggestedPlan = planTypeInfo(r.lob, suggestion.data?.planTypeCode)?.label;
  const previousPlan = (suggestion.data?.sections?.PREVIOUS_POLICY?.values?.previous_plan_type as
    | { text?: string }
    | undefined)?.text;
  const linkedTp = suggestion.data?.activeTpRecordId
    ? suggestion.data.sections?.ACTIVE_TP_POLICY?.values
    : undefined;
  const latestRemark = [...(r.events ?? [])].reverse().find((e) => e.kind === 'UPDATED' && e.note?.trim())?.note?.trim();
  const graceNote = graceNoteFor(r.expiresOn, suggestion.data?.graceState, suggestion.data?.businessType);
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-xl font-semibold">{r.customerName}</span>
          {r.component !== 'POLICY' && <Badge tone="brand">{COMPONENT[r.component]}</Badge>}
          {previousPlan && <Badge tone="brand">{previousPlan}</Badge>}
          <ExpiryBadge item={r} />
          {r.outcome && <Badge tone={r.outcome === 'RENEWED_WITH_US' ? 'success' : 'neutral'}>{OUTCOME[r.outcome]}</Badge>}
        </p>
        <p className="text-sm text-muted">{[r.policyNumber, r.insurerName, LOB[r.lob] ?? r.lob, r.productName].filter(Boolean).join(' · ')}</p>
      </header>

      {open && (can(PERMS.caseCreate) || can(PERMS.caseBook)) && (
        <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
          <p className="text-sm text-muted">Renewing copies the customer, insured members, nominees and the expiring policy as the previous policy. Premium, dates and declarations are entered fresh.</p>
          {previousPlan && (
            <p className="text-sm">
              <span className="text-muted">Previous plan </span>
              <span className="font-medium">{previousPlan}</span>
            </p>
          )}
          {suggestedPlan && (
            <p className="text-sm">
              <span className="text-muted">Renews as </span>
              <span className="font-medium">{suggestedPlan}</span>
              {linkedTp && (
                <span className="text-muted">
                  {`, linked to third-party policy ${String(linkedTp.active_tp_policy_number ?? '')}`}
                  {linkedTp.active_tp_cover_ends_on ? ` (ends ${date(String(linkedTp.active_tp_cover_ends_on))})` : ''}
                </span>
              )}
              <span className="text-muted">. You can change the plan on the next screen.</span>
            </p>
          )}
          {graceNote && <p className="text-sm text-muted">{graceNote}</p>}
          {[...new Set([...(r.warnings ?? []), ...(suggestion.data?.warnings ?? [])])].map((w) => (
            <p key={w} role="status" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{w}</p>
          ))}
          <div className="flex flex-wrap gap-3">
            {can(PERMS.caseCreate) && (
              <Button loading={busy === 'proposal'} disabled={!!busy} onClick={propose}>
                <FilePlus2 className="size-4" /> {r.cancelledSuccessor ? 'Renew again' : 'Start renewal proposal'}
              </Button>
            )}
            {can(PERMS.caseBook) && (
              <Button variant="secondary" loading={busy === 'booking'} disabled={!!busy} onClick={() => void book()}>
                <ShieldCheck className="size-4" /> {r.cancelledSuccessor ? 'Renew again (book policy)' : 'Book renewed policy'}
              </Button>
            )}
          </div>
          {r.cancelledSuccessor && (
            <p className="text-sm text-muted">
              {cancelledSuccessorNote(r)}. Other option: open{' '}
              <Link to={`/policies/${r.cancelledSuccessor.policyId}`} className="font-semibold text-brand hover:underline">{r.cancelledSuccessor.policyNumber ?? 'the policy'}</Link>
              {' '}and use Reinstate policy.
            </p>
          )}
        </div>
      )}
      {open && (
        <div className="flex flex-wrap gap-3">
          {can(PERMS.renewalAssign) && (
            <Button variant="secondary" onClick={() => onActionChange('assign')}>
              <UserRoundPlus className="size-4" /> Assign
            </Button>
          )}
          <Button variant="secondary" onClick={() => onActionChange('remark')}>
            <NotebookPen className="size-4" /> Add Remark
          </Button>
          <Button variant="secondary" onClick={() => onActionChange('close')}>
            <CheckCircle2 className="size-4" /> Record outcome
          </Button>
        </div>
      )}
      {!open && r.outcome !== 'RENEWED_WITH_US' && (
        <div>
          <Button variant="secondary" onClick={() => onActionChange('reopen')}>
            <RotateCcw className="size-4" /> Reopen
          </Button>
        </div>
      )}

      <Facts
        rows={[
          [r.component === 'POLICY' ? 'Policy expires' : `${COMPONENT[r.component]} expires`, `${date(r.expiresOn)} (${expiryText(r.expiresOn).toLowerCase()})`],
          ['Status', WORK_STATE[r.workState]],
          ['Assigned to', r.assigneeName ?? 'Unassigned'],
          ['Next step', r.nextAction],
          ['Follow up by', r.followUpOn && date(r.followUpOn)],
          ['Remark', latestRemark ?? 'None'],
          ['Customer mobile', r.customerMobile && <a href={`tel:${r.customerMobile}`} className="text-brand hover:underline">{r.customerMobile}</a>],
          ...(motorDates
            ? ([
                ['Own damage ends', r.ownDamageEndsOn && date(r.ownDamageEndsOn)],
                ['Third party ends', r.thirdPartyEndsOn && date(r.thirdPartyEndsOn)],
              ] as [string, string | undefined][])
            : []),
          ...(r.outcomeNote ? ([['Outcome note', r.outcomeNote]] as [string, string][]) : []),
        ]}
      />

      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <Link to={`/policies/${r.policyId}`} className="inline-flex min-h-10 items-center gap-1 font-medium text-brand hover:underline">
          Open expiring policy <ExternalLink className="size-3.5" />
        </Link>
        {r.successorPolicyId && (
          <Link to={`/policies/${r.successorPolicyId}`} className="inline-flex min-h-10 items-center gap-1 font-medium text-brand hover:underline">
            Renewal policy {r.successorPolicyNumber} <ArrowRight className="size-3.5" />
          </Link>
        )}
      </div>

      {r.otherOpenItems && r.otherOpenItems.length > 0 && (
        <section aria-labelledby="renewal-other" className="rounded-xl border border-line p-4">
          <h3 id="renewal-other" className="font-medium">Other open renewals of this customer</h3>
          <p className="text-sm text-muted">One new policy can replace several, for example own damage and third party together. Record their outcome too.</p>
          <ul className="mt-2 flex flex-col gap-1">
            {r.otherOpenItems.map((o) => (
              <li key={o.id}>
                <Link to={`/renewals/${o.id}`} className="text-sm text-brand hover:underline">
                  {o.policyNumber} · {COMPONENT[o.component]} · {date(o.expiresOn)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.proposals && r.proposals.length > 0 && (
        <section aria-labelledby="renewal-proposals" className="flex flex-col gap-2">
          <h3 id="renewal-proposals" className="text-lg font-medium">Renewal proposals</h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {r.proposals.map((c) => (
              <li key={c.caseId} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <Link to={c.stage === 'ISSUED' || c.stage === 'CANCELLED' ? `/policies/${c.caseId}` : `/cases/${c.caseId}`} className="font-medium text-brand hover:underline">
                  {c.caseReference}
                </Link>
                <span className="text-sm text-muted">{[c.insurerName, CASE_STAGE[c.stage] ?? c.stage].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="renewal-history" className="flex flex-col gap-2">
        <h3 id="renewal-history" className="text-lg font-medium">History</h3>
        <Timeline
          items={[...(r.events ?? [])].reverse().map((e, i) => ({
            key: i,
            title: eventTitle(e),
            body: e.note,
            meta: [e.actorName ?? 'System', dateTime(e.occurredAt)].join(' · '),
          }))}
        />
      </section>

      {latestProposal && (
        <ConfirmDialog
          open={existingPromptOpen}
          title="Existing renewal proposal found"
          onClose={() => setExistingPromptOpen(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setExistingPromptOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setExistingPromptOpen(false);
                  void createNewProposal();
                }}
              >
                Create New
              </Button>
              <Button
                onClick={() => {
                  setExistingPromptOpen(false);
                  navigate(`/cases/${latestProposal.caseId}`);
                }}
              >
                Continue Existing
              </Button>
            </>
          }
        >
          <p>
            A renewal proposal (<span className="font-medium text-ink">{latestProposal.caseReference}</span>
            {latestProposal.insurerName ? ` · ${latestProposal.insurerName}` : ''}, started {dateTime(latestProposal.createdAt)}) already exists for this policy.
          </p>
          <p className="mt-2">Do you want to continue working on the existing proposal or create a new one?</p>
        </ConfirmDialog>
      )}

    </div>
  );
}

/** The line under the renewal actions when the expiring policy is being renewed in or after its grace. */
function graceNoteFor(expiresOn: string, graceState?: string, businessType?: string) {
  if (graceState === 'GRACE_OVER') {
    return businessType === 'NEW' ? 'Grace over — this will be booked as a new policy.' : 'Grace over: it can no longer be renewed with continuity, and this plan does not allow New. Choose another plan.';
  }
  if (graceState !== 'IN_GRACE') return undefined;
  const plus = (days: number) => plainDate(new Date(Date.parse(expiresOn) + days * 86_400_000).toISOString());
  const expiredDays = -daysFrom(expiresOn);
  const gap = expiredDays >= 3 ? ` ${plus(1)} to ${plus(expiredDays - 1)} is not covered.` : expiredDays === 2 ? ` ${plus(1)} is not covered.` : '';
  return `Renewing in grace: cover starts on the renewal day.${gap}`;
}

function eventTitle(e: RenewalEvent) {
  switch (e.kind) {
    case 'CREATED': return 'Renewal opened';
    case 'UPDATED': return 'Next step updated';
    case 'ASSIGNED': return 'Assigned';
    case 'PROPOSAL_STARTED': return 'Renewal proposal started';
    case 'EXPIRY_CHANGED': return 'Expiry corrected';
    case 'CLOSED': return e.outcome ? `Closed: ${OUTCOME[e.outcome]}` : 'Closed';
    case 'REOPENED': return 'Reopened';
  }
}

function AssignSheet({ r, onClose }: { r: RenewalItem; onClose: () => void }) {
  const toast = useToast();
  const assign = useAssignRenewal(r.id);
  const people = useQuery({ queryKey: ['renewals', 'assignees', r.id], queryFn: () => renewalAssignees(r.id, '') });
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError } = useForm({ defaultValues: { assigneeUserId: r.assigneeUserId ?? '', note: '' } });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await assign.mutateAsync({ version: r.version, assigneeUserId: v.assigneeUserId || undefined, note: v.note.trim() || undefined });
      toast(v.assigneeUserId ? 'Renewal assigned' : 'Renewal unassigned');
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'INVALID_RENEWAL_ASSIGNEE') setError('assigneeUserId', { type: 'server', message: problemMessage(e) });
      else setBanner(bannerOf(e, () => applyProblem(e, setError)));
    }
  });
  return (
    <FormSheet title="Assign renewal" submitLabel="Save" onClose={onClose} onSubmit={submit} submitting={assign.isPending} banner={banner ?? (people.error ? problemMessage(people.error) : undefined)}>
      <SearchSelectField
        control={control}
        name="assigneeUserId"
        label="Assign to"
        placeholder={people.isLoading ? 'Loading…' : 'Type a name; clear to unassign'}
        options={(people.data ?? []).map((u) => ({ value: u.id, label: u.fullName }))}
        hint="Only people who work renewals and can see this policy are listed."
      />
      <Field label="Note" htmlFor="assign-note">
        <TextArea id="assign-note" maxLength={1000} {...register('note')} />
      </Field>
    </FormSheet>
  );
}

function RemarkSheet({ r, onClose }: { r: RenewalItem; onClose: () => void }) {
  const toast = useToast();
  const plan = usePlanRenewal(r.id);
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm({ defaultValues: { remark: '' } });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await plan.mutateAsync({
        version: r.version,
        workState: r.workState,
        nextAction: r.nextAction,
        followUpOn: r.followUpOn,
        note: v.remark.trim(),
      });
      toast('Remark added');
      onClose();
    } catch (e) {
      setBanner(bannerOf(e, () => applyProblem(e, setError)));
    }
  });

  return (
    <FormSheet title="Add Remark" submitLabel="Add Remark" onClose={onClose} onSubmit={submit} submitting={plan.isPending} banner={banner}>
      <Field label="Remark" htmlFor="renewal-remark" required error={formState.errors.remark?.message}>
        <TextArea
          id="renewal-remark"
          maxLength={1000}
          invalid={!!formState.errors.remark}
          placeholder="Add a note for the renewal history"
          {...register('remark', {
            validate: (v) => !!v.trim() || 'Write a remark',
          })}
        />
      </Field>
    </FormSheet>
  );
}

const MANUAL: RenewalOutcome[] = ['RENEWED_WITH_US', 'RENEWED_ELSEWHERE', 'CUSTOMER_DECLINED', 'INSURER_DECLINED', 'NOT_APPLICABLE'];

export function CloseRenewalSheet({ r, onClose }: { r: RenewalItem; onClose: () => void }) {
  const toast = useToast();
  const close = useCloseRenewal(r.id);
  const reasons = useCaseOptions('RENEWAL_LOST_REASON');
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, formState } = useForm({
    defaultValues: { outcome: '' as RenewalOutcome | '', lostReasonCode: '', successorPolicyId: '', note: '' },
  });
  const outcome = useWatch({ control, name: 'outcome' });
  const reason = useWatch({ control, name: 'lostReasonCode' });
  const lost = !!outcome && LOST.includes(outcome);
  // The customer's other issued policies of this LOB: the renewal booked or issued with us.
  const candidates = useQuery({
    queryKey: ['renewals', 'successors', r.id],
    queryFn: () => api<Page<PolicySummary>>('/policies', { query: { q: r.customerName, lob: r.lob, size: 50 } }),
    enabled: outcome === 'RENEWED_WITH_US',
  });
  const successors = (candidates.data?.content ?? []).filter((p) => p.id !== r.policyId && p.stage === 'ISSUED');
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await close.mutateAsync({
        version: r.version,
        outcome: v.outcome as RenewalOutcome,
        lostReasonCode: lost ? v.lostReasonCode || undefined : undefined,
        successorPolicyId: v.outcome === 'RENEWED_WITH_US' ? v.successorPolicyId || undefined : undefined,
        note: v.note.trim() || undefined,
      });
      toast('Outcome recorded');
      onClose();
    } catch (e) {
      setBanner(bannerOf(e, () => applyProblem(e, setError)));
    }
  });
  return (
    <FormSheet title="Record outcome" submitLabel="Close renewal" onClose={onClose} onSubmit={submit} submitting={close.isPending} banner={banner}>
      <p className="text-sm text-muted">Renewals started from this item close by themselves once the insurer issues the new policy.</p>
      <SelectField control={control} name="outcome" label="Outcome" rules={{ required: 'Choose an outcome' }} options={MANUAL.map((o) => ({ value: o, label: OUTCOME[o] }))} />
      {outcome === 'RENEWED_WITH_US' && (
        <SelectField
          control={control}
          name="successorPolicyId"
          label="Renewal policy"
          rules={{ required: 'Choose the renewal policy' }}
          placeholder={candidates.isLoading ? 'Loading…' : successors.length ? 'Choose the new policy' : 'No other issued policy of this customer'}
          options={successors.map((p) => ({ value: p.id, label: `${p.policyNumber ?? p.caseReference} · ${p.insurerName} · from ${date(p.coverStartsOn)}` }))}
        />
      )}
      {lost && (
        <SelectField
          control={control}
          name="lostReasonCode"
          label="Why it was lost"
          rules={{ required: 'Choose a reason' }}
          placeholder={reasons.isLoading ? 'Loading…' : 'Choose a reason'}
          options={reasons.data ?? []}
        />
      )}
      <Field
        label="Note"
        htmlFor="close-note"
        required={outcome === 'NOT_APPLICABLE' || (lost && reason === 'OTHER')}
        error={formState.errors.note?.message}
      >
        <TextArea
          id="close-note"
          maxLength={1000}
          invalid={!!formState.errors.note}
          {...register('note', {
            validate: (n) => (outcome === 'NOT_APPLICABLE' || (lost && reason === 'OTHER')) && !n.trim() ? 'Add a note' : true,
          })}
        />
      </Field>
    </FormSheet>
  );
}

function ReopenSheet({ r, onClose }: { r: RenewalItem; onClose: () => void }) {
  const toast = useToast();
  const reopen = useReopenRenewal(r.id);
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError } = useForm({ defaultValues: { note: '' } });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await reopen.mutateAsync({ version: r.version, note: v.note.trim() || undefined });
      toast('Renewal reopened');
      onClose();
    } catch (e) {
      setBanner(bannerOf(e, () => applyProblem(e, setError)));
    }
  });
  return (
    <FormSheet title="Reopen renewal" submitLabel="Reopen" onClose={onClose} onSubmit={submit} submitting={reopen.isPending} banner={banner}>
      <p className="text-sm text-muted">The recorded outcome ({r.outcome && OUTCOME[r.outcome]}) is cleared; the history keeps it.</p>
      <Field label="Why" htmlFor="reopen-note">
        <TextArea id="reopen-note" maxLength={1000} {...register('note')} />
      </Field>
    </FormSheet>
  );
}
