import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useBlocker, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, ApiProblem, problemMessage } from '../../lib/api';
import { isStale } from '../cases/api';
import { PERMS, useAuth } from '../../lib/auth';
import { LOB, LOB_INFO, optionsOf, type Lob } from '../../lib/enums';
import { plainDate } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { DateField } from '../../ui/DateField';
import { DateTimeField } from '../../ui/DateTimeField';
import { Facts } from '../../ui/Facts';
import { Field } from '../../ui/Field';
import { FilterChips } from '../../ui/FilterChips';
import { PageHeader } from '../../ui/PageHeader';
import { RadioCards } from '../../ui/RadioCards';
import { Section } from '../../ui/Section';
import { SelectField } from '../../ui/SelectField';
import { PageSpinner } from '../../ui/Spinner';
import { Switch } from '../../ui/Switch';
import { TextArea, TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { newIdempotencyKey } from '../cases/api';
import { RegistryForm } from '../forms/RegistryForm';
import type { FormValues } from '../forms/types';
import { applyFormProblem } from '../forms/api';
import { emptyValues, toFormPayload } from '../forms/values';
import { usePolicy } from '../policies/api';
import type { PartyDetail } from '../leads/types';
import {
  anyClaimsLob, completeClaim, createClaimDraft, deleteClaimDraft, fetchClaimDuplicates, postClaimDismiss, postClaimLink, replaceClaimIntake, storeClaim,
  useClaim, useClaimAccess, useClaimBenefits, useClaimForm,
} from './api';
import { buildBody, chooseDetails, coverageFor, reporterProblem, supplementFromParams, supplementaryReason, factsFromPolicy, factsFromSnapshot, FIELD_MAP, valuesFromClaim, type IntakeValues, type PolicyFacts, type ReporterKind } from './intakeModel';
import { backTarget, benefitName, CHANNEL, claimNamesItem, COVER_CONCERN, ROUTE, statusLabel, subjectLabel } from './labels';
import { PolicyPicker } from './PolicyPicker';
import type { Claim, ClaimBenefit, ClaimDuplicate, ClaimIntakeBody, ClaimLinkKind } from './types';

const nowIso = () => new Date().toISOString();
const DEFAULTS = (): IntakeValues => ({
  lob: '', customer: null, policyHint: '', insuredItemId: '', benefitCode: '', route: '', eventOn: '', eventDateUnknown: false, eventAt: '', reportedAt: nowIso(),
  channel: '', urgent: false, description: '', reporterKind: 'OTHER', reporterName: '', reporterMobile: '', reporterRelation: '',
});
const REPORTERS: { value: ReporterKind; label: string }[] = [{ value: 'POLICYHOLDER', label: 'The policyholder' }, { value: 'OTHER', label: 'Someone else' }];

/** `/claims/new` and `/claims/:claimId/intake`: record a claim, save it as a draft, then record it. */
export function ClaimIntakePage() {
  const { claimId } = useParams();
  const query = useClaim(claimId);
  const access = useClaimAccess();
  if (!anyClaimsLob() && !claimId) {
    return <><PageHeader title="Record a claim" /><Alert tone="info">Claims are not switched on for any line of business yet. Ask your administrator.</Alert></>;
  }
  if (claimId && query.isLoading) return <PageSpinner />;
  if (claimId && !query.data) {
    const missing = query.error instanceof ApiProblem && query.error.status === 404;
    return <><Link to="/claims" className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-brand hover:underline"><ArrowLeft className="size-4" /> Claims</Link>
      <Alert>{missing ? 'This claim doesn’t exist or isn’t one you can see.' : problemMessage(query.error)}</Alert></>;
  }
  return <IntakeForm initial={query.data} canHandle={access.handle} />;
}

function IntakeForm({ initial, canHandle }: { initial?: Claim; canHandle: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { can } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const { claimId: routeId } = useParams();
  const from = ((location.state ?? {}) as { from?: string }).from;
  const { to: back, label: backLabel } = backTarget(from);

  const [current, setCurrent] = useState<Claim | undefined>(initial);
  // Keep the screen in step with the server's claim whenever it is reloaded elsewhere (same id only).
  const [policyId, setPolicyId] = useState<string | undefined>(initial?.policyId ?? params.get('policyId') ?? undefined);
  const linked = !!current?.policyId;
  const policyQuery = usePolicy(policyId && can(PERMS.policyRead) ? policyId : undefined);
  const policy: PolicyFacts | undefined = policyQuery.data ? factsFromPolicy(policyQuery.data as never) : current?.policySnapshot && current.policyId === policyId ? factsFromSnapshot(current) : undefined;

  // `?supplementOf=` (from "Record supplementary claim"): the benefit and insured start as on that claim, and once recorded the new claim is linked to it.
  const supplement = useMemo(() => (initial ? {} : supplementFromParams(params)), [initial, params]);
  const defaults = useMemo(() => valuesFromClaim(initial, { ...DEFAULTS(), insuredItemId: supplement.insuredItemId ?? '', benefitCode: supplement.benefitCode ?? '' }), [initial, supplement]);
  const form = useForm<IntakeValues>({ defaultValues: defaults });
  const { control, register, setValue, setError, getValues, reset, clearErrors, formState } = form;
  const detailsForm = useForm<FormValues>({ defaultValues: {} });
  const lobValue = useWatch({ control, name: 'lob' });
  const benefitCode = useWatch({ control, name: 'benefitCode' });
  const route = useWatch({ control, name: 'route' });
  const unknown = useWatch({ control, name: 'eventDateUnknown' });
  const urgent = useWatch({ control, name: 'urgent' });
  const reporterKind = useWatch({ control, name: 'reporterKind' });
  const customer = useWatch({ control, name: 'customer' });
  const lob = (policy?.lob ?? (lobValue || undefined)) as Lob | undefined;

  // ?customerId= prefills the customer (policy-less intake) and the policy search.
  const customerId = params.get('customerId');
  const prefill = useQuery({ queryKey: ['claims', 'prefill-customer', customerId], queryFn: () => api<PartyDetail>(`/parties/${customerId}`), enabled: !!customerId && !initial && can(PERMS.leadRead) });
  const prefilled = useRef(false);
  useEffect(() => {
    if (prefill.data && !prefilled.current) {
      prefilled.current = true;
      setValue('customer', { id: prefill.data.id, text: prefill.data.displayName });
    }
  }, [prefill.data, setValue]);

  const insuredItemId = useWatch({ control, name: 'insuredItemId' });
  const benefits = useClaimBenefits(lob, policy?.planTypeCode, policy ? coverageFor(policy, insuredItemId || undefined) : undefined,
    policy ? policy.coverageCodes.length > 0 : undefined);
  const benefit = benefits.data?.find((b) => b.code === benefitCode);
  /** Whether this claim names an insured item (the server's rule per benefit): a picker only then. */
  const namesItem = claimNamesItem(benefit, benefits.data);

  // Auto-pick the only insured item of a chosen policy; a claim that names none (marine, WC, a JB transit loss) has it cleared.
  useEffect(() => {
    if (!namesItem) {
      if (getValues('insuredItemId')) setValue('insuredItemId', '', { shouldDirty: true });
      return;
    }
    if (policy && policy.items.length === 1 && !getValues('insuredItemId')) setValue('insuredItemId', policy.items[0].id);
  }, [policy, namesItem, getValues, setValue]);
  const formQuery = useClaimForm(benefitCode || undefined, lob);
  const def = formQuery.data && formQuery.data.sections.length ? formQuery.data : undefined;
  const defKey = def ? `${benefitCode}:${def.version}` : '';
  useEffect(() => {
    if (!def) return;
    detailsForm.reset(emptyValues(def, current?.benefitCode === benefitCode ? (current.details as Partial<FormValues>) : {}, 'SAVE'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defKey]);

  // One route for the benefit: choose it. More than one: the user chooses.
  useEffect(() => {
    if (!benefit) return;
    if (benefit.routes.length === 1 && route !== benefit.routes[0]) setValue('route', benefit.routes[0]);
    else if (route && !benefit.routes.includes(route)) setValue('route', '');
  }, [benefit, route, setValue]);

  const [banner, setBanner] = useState<string>();
  const [suggest, setSuggest] = useState<string>();
  const [busy, setBusy] = useState<'save' | 'create' | 'delete'>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dupes, setDupes] = useState<ClaimDuplicate[]>();
  const [choices, setChoices] = useState<Record<string, { kind?: 'link' | 'dismiss'; reason: string }>>({});
  /** The benefit's details needed to complete the claim (a GMC claim's employee and patient), by label. */
  const requiredDetails = useMemo(() => (def ? def.sections.flatMap((sec) => sec.fields)
    .filter((f) => f.requiredOn.includes('SUBMIT')).map((f) => f.label) : []), [def]);
  const key = useRef(newIdempotencyKey());
  const clean = useRef(false);
  const dirty = (formState.isDirty || detailsForm.formState.isDirty || (!current && !!policyId && !params.get('policyId'))) && !clean.current;
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirtyRef.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirtyRef.current) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const body = () => {
    const payload = def ? toFormPayload(def, detailsForm.getValues(), { lob, route: route || undefined }) : undefined;
    return buildBody(getValues(), { policy, details: chooseDetails(payload, current?.details, { chosen: benefitCode || undefined, saved: current?.benefitCode }) });
  };
  // The benefit's form is needed to send its details; a form that is loading or failed blocks saving (not a benefit without one).
  const noForm = formQuery.error instanceof ApiProblem && formQuery.error.status === 404;
  const formBlocked = !!benefitCode && !def && !noForm && (formQuery.isLoading || formQuery.isError);
  // A create whose outcome is unknown (lost connection, 5xx) is kept with its key, so the next save recovers that claim.
  const pending = useRef<{ key: string; body: ClaimIntakeBody }>(undefined);

  const fail = (e: unknown) => {
    if (isStale(e) && current) {
      setBanner('This claim changed while you were here. Your changes were replaced by the latest version — check it and try again.');
      void api<Claim>(`/claims/${current.id}`).then((fresh) => {
        setCurrent(fresh);
        storeClaim(qc, fresh);
        setPolicyId(fresh.policyId);
        reset(valuesFromClaim(fresh, DEFAULTS()));
        const f = fresh.benefitCode ? formQuery.data : undefined;
        if (f && f.sections.length) detailsForm.reset(emptyValues(f, fresh.details as Partial<FormValues>, 'SAVE'));
      });
      return;
    }
    if (e instanceof ApiProblem && e.code === 'IDEMPOTENCY_KEY_REUSED') {
      setBanner('This report was already saved with different details. Reload the page to continue from the saved draft; if you leave, check Drafts in Claims.');
      return;
    }
    if (e instanceof ApiProblem && e.code === 'CLAIM_BENEFIT_NOT_COVERED' && typeof e.body.suggestedPolicyId === 'string') setSuggest(e.body.suggestedPolicyId);
    if (e instanceof ApiProblem && e.errors.length) {
      const own = e.errors.filter((f) => !f.field.startsWith('details.'));
      const detail = e.errors.filter((f) => f.field.startsWith('details.'));
      for (const { field, message } of own) setError((FIELD_MAP[field] ?? field) as keyof IntakeValues, { type: 'server', message });
      let text = own.length ? 'Fix the highlighted fields and try again.' : undefined;
      if (detail.length) {
        const sub = new ApiProblem(e.status, { ...e.body, errors: detail.map((f) => ({ field: f.field.slice('details.'.length), message: f.message })) });
        text = applyFormProblem(sub, detailsForm.setError);
      }
      setBanner(text);
      return;
    }
    setBanner(problemMessage(e));
  };

  /** Saves the intake as it stands: POST for a new draft (replaying an unfinished one first), PUT afterwards. */
  const save = async (): Promise<Claim | undefined> => {
    setBanner(undefined);
    setSuggest(undefined);
    clearErrors();
    detailsForm.clearErrors();
    const problem = reporterProblem(getValues(), !!policy);
    if (problem) {
      setError('reporterKind', { type: 'validate', message: problem });
      setBanner('Fix the highlighted fields and try again.');
      return undefined;
    }
    const sent = body();
    let saved = current;
    try {
      if (current) {
        saved = await replaceClaimIntake(current.id, { ...sent, version: current.version });
      } else {
        const attempt = pending.current ?? { key: key.current, body: sent };
        try {
          saved = await createClaimDraft(attempt.body, attempt.key);
          pending.current = undefined;
          key.current = newIdempotencyKey();
        } catch (e) {
          // No answer, or the server failed: the claim may exist, so keep this exact body and key for the next save.
          if (e instanceof TypeError || (e instanceof ApiProblem && e.status >= 500)) pending.current = attempt;
          else {
            pending.current = undefined;
            key.current = newIdempotencyKey();
          }
          throw e;
        }
        setCurrent(saved);
        storeClaim(qc, saved);
        // The recovered claim holds what was sent then; bring it up to what is on screen now.
        if (JSON.stringify(attempt.body) !== JSON.stringify(sent)) saved = await replaceClaimIntake(saved.id, { ...sent, version: saved.version });
      }
    } catch (e) {
      fail(e);
      return undefined;
    }
    // Only now is what is on screen saved (a recovered create may still have needed its follow-up PUT).
    setCurrent(saved);
    storeClaim(qc, saved);
    reset(getValues());
    detailsForm.reset(detailsForm.getValues());
    clean.current = true;
    dirtyRef.current = false;
    if (!routeId) navigate(`/claims/${saved.id}/intake`, { replace: true, state: location.state });
    return saved;
  };
  useEffect(() => { if (formState.isDirty || detailsForm.formState.isDirty) clean.current = false; }, [formState.isDirty, detailsForm.formState.isDirty]);

  const saveDraft = async () => {
    setBusy('save');
    const saved = await save();
    setBusy(undefined);
    if (saved) toast('Draft saved');
  };

  const finish = async (saved: Claim) => {
    setBusy('create');
    let done: Claim;
    try {
      done = await completeClaim(saved.id, saved.version);
    } catch (e) {
      setCurrent(saved);
      fail(e);
      setBusy(undefined);
      return;
    }
    // Link or dismiss the suggested duplicates the handler decided on. The case exists now, so a failure only says so.
    const failed: string[] = [];
    for (const d of dupes ?? []) {
      const c = choices[d.claimId];
      if (!c?.kind || !c.reason.trim()) continue;
      const apply = (on: Claim) => (c.kind === 'link'
        ? postClaimLink(on.id, { version: on.version, linkedClaimId: d.claimId, kind: 'DUPLICATE_OF' as ClaimLinkKind, reason: c.reason.trim() })
        : postClaimDismiss(on.id, d.claimId, { version: on.version, reason: c.reason.trim() }));
      try {
        try {
          done = await apply(done);
        } catch (e) {
          if (!isStale(e)) throw e;
          done = await apply(await api<Claim>(`/claims/${done.id}`));
        }
      } catch {
        failed.push(d.reference);
        try { done = await api<Claim>(`/claims/${done.id}`); } catch { /* keep the last one we have */ }
      }
    }
    if (supplement.of) {
      const link = (on: Claim) => postClaimLink(on.id, { version: on.version, linkedClaimId: supplement.of!.id, kind: 'SUPPLEMENTARY', reason: supplementaryReason(supplement.of!.reference) });
      try {
        try {
          done = await link(done);
        } catch (e) {
          if (!isStale(e)) throw e;
          done = await link(await api<Claim>(`/claims/${done.id}`));
        }
      } catch {
        failed.push(supplement.of.reference);
        try { done = await api<Claim>(`/claims/${done.id}`); } catch { /* keep the last one we have */ }
      }
    }
    storeClaim(qc, done);
    clean.current = true;
    dirtyRef.current = false;
    toast(`Claim ${done.reference} recorded`);
    if (failed.length) toast(`Claim recorded; link ${failed.join(', ')} from the claim`, 'error');
    navigate(`/claims/${done.id}`, { replace: true, state: { from: back } });
    setBusy(undefined);
  };

  const createCase = async () => {
    setBusy('create');
    const saved = await save();
    setBusy(undefined);
    if (!saved) return;
    if (saved.duplicateSuggestions > 0 && !dupes) {
      try {
        const found = await fetchClaimDuplicates(saved.id);
        if (found.length) {
          setDupes(found);
          return;
        }
      } catch (e) {
        setBanner(problemMessage(e));
        return;
      }
    }
    await finish(saved);
  };

  const saveChanges = async () => {
    setBusy('save');
    const saved = await save();
    setBusy(undefined);
    if (saved) {
      toast('Intake updated');
      navigate(`/claims/${saved.id}`, { replace: true, state: { from: back } });
    }
  };

  const remove = async () => {
    if (!current) return;
    setBusy('delete');
    try {
      await deleteClaimDraft(current.id, current.version);
      void qc.invalidateQueries({ queryKey: ['claims'] });
      clean.current = true;
      dirtyRef.current = false;
      toast('Draft deleted');
      navigate(back, { replace: true });
    } catch (e) {
      setConfirmDelete(false);
      fail(e);
    } finally {
      setBusy(undefined);
    }
  };

  const choosePolicy = (id: string) => {
    setPolicyId(id);
    setValue('insuredItemId', '');
    setValue('benefitCode', '');
    setValue('route', '');
    setSuggest(undefined);
  };
  const chooseReporter = (kind: ReporterKind) => {
    setValue('reporterKind', kind, { shouldDirty: true });
    clearErrors('reporterKind');
    // The policyholder is the customer record alone: anything typed for someone else is dropped.
    setValue('reporterName', '', { shouldDirty: true });
    setValue('reporterMobile', '', { shouldDirty: true });
    setValue('reporterRelation', '', { shouldDirty: true });
  };

  const isDraft = !current || current.intakeState === 'DRAFT';
  const editable = !current || current.allowedActions.includes('EDIT');
  const first = !policy;
  const title = current ? `${current.reference} · ${isDraft ? 'record claim' : 'edit claim'}` : 'Record a claim';

  return (
    <>
      <Link to={back} className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-brand hover:underline"><ArrowLeft className="size-4" /> {backLabel}</Link>
      <PageHeader title={title} subtitle={isDraft ? 'Record the facts you know; nothing is required. Add insurer updates and documents as they arrive.' : 'Changes are logged on the claim.'} />
      {!editable && current && (
        <div className="mb-4"><Alert tone="info">This claim can’t be edited by you now. <Link className="font-semibold underline" to={`/claims/${current.id}`}>Open the claim</Link></Alert></div>
      )}
      {banner && <div className="mb-4"><Alert>{banner}</Alert></div>}
      {suggest && (
        <div className="mb-4 flex flex-col items-start gap-2 rounded-lg bg-warn-soft px-3 py-2.5 text-sm text-warn" role="status">
          <p>This policy doesn’t cover third-party liability, but it has an active third-party policy.</p>
          {linked
            ? <Link className="font-semibold underline" to={`/claims/new?policyId=${suggest}`}>Start a claim on the third-party policy</Link>
            : <Button variant="secondary" onClick={() => { choosePolicy(suggest); setBanner(undefined); }}>Use the third-party policy</Button>}
        </div>
      )}

      <form noValidate onSubmit={(e) => e.preventDefault()}>
        <fieldset disabled={!editable} className="contents">
          <Section title="Policy" description="Select an issued policy to record a claim.">
            {first && (
              <PolicyPicker initialQuery={prefill.data?.displayName ?? ''} key={prefill.data?.id ?? 'none'} onPick={(p) => choosePolicy(p.id)} />
            )}
            {policy && <PolicyCard policy={policy} loading={policyQuery.isFetching} onChange={linked ? undefined : () => setPolicyId(undefined)} />}
            {!policy && policyId && policyQuery.isLoading && <PageSpinner />}
            {!policy && policyId && policyQuery.error && <Alert>{problemMessage(policyQuery.error)}</Alert>}
          </Section>

          {policy && (
            <>
              <Section title="What is claimed">
                {policy && policy.items.length > 0 && namesItem && (
                  <SelectField control={control} name="insuredItemId" label={subjectLabel(lob ? LOB_INFO[lob]?.group : undefined, 'picker', lob)} placeholder="Choose"
                    options={policy.items.map((i) => ({ value: i.id, label: i.label }))} />
                )}
                {!lob ? <p className="text-sm text-muted">Choose the line of business to see what can be claimed.</p> : (
                  <BenefitChoice benefits={benefits.data} loading={benefits.isLoading} error={benefits.error} value={benefitCode} policy={policy}
                    onPick={(b) => { setValue('benefitCode', b.code, { shouldDirty: true }); clearErrors('benefitCode'); }}
                    onUseTp={(id) => choosePolicy(id)} />
                )}
                {formState.errors.benefitCode && <p role="alert" className="text-[13px] text-danger">{formState.errors.benefitCode.message}</p>}
                {benefit && benefit.routes.length > 1 && (
                  <div className="flex flex-col gap-1.5">
                    <RadioCards control={control} name="route" label="How it is handled" cols={benefit.routes.length > 2 ? 3 : 2} options={benefit.routes.map((r) => ({ value: r, label: ROUTE[r] }))} />
                    {formState.errors.route && <p role="alert" className="text-[13px] text-danger">{formState.errors.route.message}</p>}
                  </div>
                )}
              </Section>

              <Section title="What happened">
                <DateField control={control} name="eventOn" label="Event date" max="today" disabled={unknown} />
                <Switch checked={unknown} onChange={(on) => { setValue('eventDateUnknown', on, { shouldDirty: true }); if (on) { setValue('eventOn', ''); setValue('eventAt', ''); } clearErrors('eventOn'); }} label="Date unknown" hint="Tick when the customer cannot say when it happened." />
                {formState.errors.eventDateUnknown && <p role="alert" className="text-[13px] text-danger">{formState.errors.eventDateUnknown.message}</p>}
                <DateTimeField control={control} name="eventAt" label="Event time (optional)" disabled={unknown} />
                <Field label="What happened" htmlFor="claim-description" required error={formState.errors.description?.message}>
                  <TextArea id="claim-description" rows={4} maxLength={2000} invalid={!!formState.errors.description} {...register('description')} />
                </Field>
                <Switch checked={urgent} onChange={(on) => setValue('urgent', on, { shouldDirty: true })} label="Urgent" hint="Urgent claims are listed first." />
              </Section>

              <details className="my-4">
                <summary className="min-h-11 cursor-pointer py-3 font-medium">Reporting details (optional)</summary>
              <Section title="How it was reported">
                <DateTimeField control={control} name="reportedAt" label="Reported to us at" />
                {formState.errors.reportedAt && <p role="alert" className="-mt-3 text-[13px] text-danger">{formState.errors.reportedAt.message}</p>}
                <SelectField control={control} name="channel" label="How it was reported" placeholder="Choose" options={optionsOf(CHANNEL)} rules={undefined} />
                {formState.errors.channel && <p role="alert" className="-mt-3 text-[13px] text-danger">{formState.errors.channel.message}</p>}
                <Field label="Reported by" error={formState.errors.reporterKind?.message}>
                  <FilterChips label="Reported by" value={reporterKind} onChange={(k) => k && chooseReporter(k)} options={REPORTERS} />
                </Field>
                {reporterKind === 'POLICYHOLDER' ? (
                  <p className="text-sm text-muted">Reported by {policy?.customerName ?? customer?.text ?? 'the policyholder'}. Their details come from the customer record.</p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Name" htmlFor="reporter-name" error={formState.errors.reporterName?.message}><TextInput id="reporter-name" maxLength={200} {...register('reporterName')} /></Field>
                    <Field label="Mobile" htmlFor="reporter-mobile"><TextInput id="reporter-mobile" inputMode="tel" maxLength={20} {...register('reporterMobile')} /></Field>
                    <Field label="Relation" htmlFor="reporter-relation"><TextInput id="reporter-relation" maxLength={50} {...register('reporterRelation')} /></Field>
                  </div>
                )}
              </Section>
              </details>

              {formBlocked && (
                <Section title="Details" description="Loading what the insurer asks for.">
                  {formQuery.isLoading ? <PageSpinner /> : (
                    <div className="flex flex-col items-start gap-3">
                      <Alert>{problemMessage(formQuery.error)} Saving is paused until the form loads, so nothing you saved is overwritten.</Alert>
                      <Button variant="secondary" onClick={() => void formQuery.refetch()}>Try again</Button>
                    </div>
                  )}
                </Section>
              )}
              {def && (
                <Section title={`${benefitName(benefitCode, benefit?.label)} details${requiredDetails.length ? '' : ' (optional)'}`}
                  description={requiredDetails.length
                    ? `${requiredDetails.join(', ')} ${requiredDetails.length === 1 ? 'is' : 'are'} needed to complete the claim. Add the other details you have.`
                    : 'Add the details you have. Missing details do not block recording the claim.'}>
                  <RegistryForm definition={def} form={detailsForm} action="SUBMIT" mode="long" sectionNav={false} context={{ lob, route: route || undefined }} />
                </Section>
              )}
            </>
          )}
        </fieldset>

        {dupes && (
          <section aria-labelledby="dupes-h" className="my-5 rounded-xl border border-warn p-4">
            <h2 id="dupes-h" className="font-semibold">These claims may be the same episode</h2>
            <p className="text-sm text-muted">Same policy, insured and benefit, with an event within three days.{canHandle ? ' Say what each one is, then record the claim.' : ' A claims handler can link them after the claim is recorded.'}</p>
            <ul className="mt-2 divide-y divide-line">
              {dupes.map((d) => {
                const c = choices[d.claimId];
                return (
                  <li key={d.claimId} className="flex flex-col gap-2 py-3">
                    <p><Link to={`/claims/${d.claimId}`} target="_blank" className="font-semibold text-brand hover:underline">{d.reference}</Link>
                      <span className="text-sm text-muted"> · {d.status ? statusLabel({ intakeState: 'COMPLETE', status: d.status }) : 'Draft'}{d.eventOn ? ` · event ${plainDate(d.eventOn)}` : ''}</span></p>
                    {canHandle && (
                      <>
                        <div className="flex flex-wrap gap-2">
                          <Button variant={c?.kind === 'link' ? 'primary' : 'secondary'} aria-pressed={c?.kind === 'link'} onClick={() => setChoices({ ...choices, [d.claimId]: { reason: c?.reason ?? '', kind: 'link' } })}>Duplicate → link</Button>
                          <Button variant={c?.kind === 'dismiss' ? 'primary' : 'secondary'} aria-pressed={c?.kind === 'dismiss'} onClick={() => setChoices({ ...choices, [d.claimId]: { reason: c?.reason ?? '', kind: 'dismiss' } })}>Different event → dismiss</Button>
                        </div>
                        {c?.kind && <TextInput aria-label={`Reason for ${d.reference}`} placeholder="Reason" maxLength={500} value={c.reason} onChange={(e) => setChoices({ ...choices, [d.claimId]: { ...c, reason: e.target.value } })} />}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {editable && (policy || (current && isDraft && current.allowedActions.includes('DELETE'))) && (
          <div className="sticky bottom-[4.75rem] z-20 -mx-4 mt-6 flex flex-wrap items-center gap-3 border-t border-line bg-canvas px-4 py-3 md:bottom-0 md:mx-0 md:px-0">
            {current && isDraft && current.allowedActions.includes('DELETE') && (
              <Button variant="ghost" className="text-danger" onClick={() => setConfirmDelete(true)}><Trash2 className="size-4" /> Delete draft</Button>
            )}
            {policy && (
              <div className="ml-auto flex flex-1 gap-3 md:flex-none">
                {isDraft ? (
                  <>
                    <Button variant="secondary" size="lg" className="flex-1 whitespace-nowrap md:flex-none" loading={busy === 'save'} disabled={!!busy || formBlocked} onClick={() => void saveDraft()}>Save draft</Button>
                    <Button size="lg" className="flex-[2] whitespace-nowrap md:flex-none" loading={busy === 'create'} disabled={!!busy || formBlocked} onClick={() => void createCase()}>Record claim</Button>
                  </>
                ) : (
                  <Button size="lg" className="flex-1 whitespace-nowrap md:flex-none" loading={busy === 'save'} disabled={!!busy || formBlocked} onClick={() => void saveChanges()}>Save changes</Button>
                )}
              </div>
            )}
          </div>
        )}
      </form>

      <ConfirmDialog open={confirmDelete} title="Delete this draft?" onClose={() => setConfirmDelete(false)}
        actions={<><Button variant="secondary" size="lg" onClick={() => setConfirmDelete(false)}>Keep draft</Button><Button variant="danger" size="lg" loading={busy === 'delete'} onClick={() => void remove()}>Delete draft</Button></>}>
        {current?.reference} will be removed. This can’t be undone.
      </ConfirmDialog>
      <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" onClose={() => blocker.reset?.()}
        actions={<><Button variant="secondary" size="lg" onClick={() => blocker.reset?.()}>Stay</Button><Button variant="danger" size="lg" onClick={() => blocker.proceed?.()}>Leave</Button></>}>
        What you entered has not been saved.
      </ConfirmDialog>
    </>
  );
}

function PolicyCard({ policy, loading, onChange }: { policy: PolicyFacts; loading: boolean; onChange?: () => void }) {
  return (
    <div className="rounded-xl border border-line p-4" aria-busy={loading}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <p className="font-semibold tabular-nums">Policy {policy.policyNumber}{policy.cancelled && <span className="ml-2 text-sm font-medium text-danger">Cancelled</span>}</p>
        {onChange && <Button variant="ghost" onClick={onChange}>Change</Button>}
      </div>
      <Facts cols={2} rows={[
        ['Customer', policy.customerName], ['Insurer', policy.insurerName], ['Line of business', LOB[policy.lob] ?? policy.lob], ['Plan', policy.planLabel ?? policy.productName],
        ['Cover', policy.coverStartsOn ? `${plainDate(policy.coverStartsOn)} – ${plainDate(policy.coverEndsOn)}` : undefined],
        ['Own damage ends', policy.odEndsOn && plainDate(policy.odEndsOn)], ['Third party ends', policy.tpEndsOn && plainDate(policy.tpEndsOn)],
      ]} />
    </div>
  );
}

/** What can be claimed: a benefit the policy does not record cover for stays selectable, with a note. */
function BenefitChoice({ benefits, loading, error, value, policy, onPick, onUseTp }: {
  benefits?: ClaimBenefit[]; loading: boolean; error: unknown; value: string; policy?: PolicyFacts; onPick: (b: ClaimBenefit) => void; onUseTp: (policyId: string) => void;
}) {
  if (loading) return <PageSpinner />;
  if (error) return <Alert>{problemMessage(error)}</Alert>;
  if (!benefits?.length) return <p className="text-sm text-muted">Nothing can be claimed under this line of business yet.</p>;
  return (
    <div role="radiogroup" aria-label="What is being claimed" className="grid gap-2 sm:grid-cols-2">
      {benefits.map((b) => {
        const on = value === b.code;
        const tp = b.code === 'MOTOR_THIRD_PARTY' && !b.available && policy?.activeTp;
        return (
          <div key={b.code} className={`rounded-xl border p-3 ${on ? 'border-brand bg-brand-soft' : 'border-line'}`}>
            <button type="button" role="radio" aria-checked={on} onClick={() => onPick(b)}
              className="flex min-h-11 w-full flex-col items-start text-left">
              <span className="font-semibold">{b.label}</span>
              <span className="text-sm text-muted">{b.routes.map((r) => ROUTE[r]).join(' · ')}</span>
            </button>
            {!b.available && <p className="mt-1 text-[13px] text-muted">{`Cover for this is not recorded on ${policy?.planLabel ? `a ${policy.planLabel}` : 'this'} policy. It can still be recorded; check the policy document.`}</p>}
            {tp && <button type="button" onClick={() => onUseTp(tp.id)} className="mt-1 min-h-9 text-sm font-medium text-brand hover:underline">Use the third-party policy{tp.policyNumber ? ` ${tp.policyNumber}` : ''}</button>}
            {b.available && b.coverConcern && <p className="mt-1 text-[13px] text-warn">{COVER_CONCERN[b.coverConcern].label}: verify it on the policy.</p>}
          </div>
        );
      })}
    </div>
  );
}
