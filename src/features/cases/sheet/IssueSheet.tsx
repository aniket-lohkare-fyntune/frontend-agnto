import { cleanUin } from '../../policies/uin';
import { ChevronDown, ChevronUp, ExternalLink, FileText } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch, type Path } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { ApiProblem, problemMessage } from '../../../lib/api';
import { PERMS, useAuth } from '../../../lib/auth';
import { Alert } from '../../../ui/Alert';
import { Button } from '../../../ui/Button';
import { Field } from '../../../ui/Field';
import { FormSheet } from '../../../ui/FormSheet';
import { PdfPreview } from '../../../ui/PdfPreview';
import { Select } from '../../../ui/SelectField';
import { TextInput } from '../../../ui/TextInput';
import { PageSpinner, Spinner } from '../../../ui/Spinner';
import { useToast } from '../../../ui/Toast';
import { applyFormProblem, useFormDefinition } from '../../forms/api';
import { RegistryForm } from '../../forms/RegistryForm';
import type { FileValue, FormDefinition, FormValues } from '../../forms/types';
import { fieldPath, toSectionPayload } from '../../forms/values';
import { BUSINESS_TYPE, LOB, LOB_INFO, oneTimePaymentOnly } from '../../../lib/enums';
import { policyKeys } from '../../policies/api';
import { useDues } from '../../payments/api';
import { PremiumPaymentSection, applyPaymentProblem, frequencyOf, frequencySection, paymentDefaults, termOf, paymentInput, scheduleInput, withScheduleFrequency, withoutFrequencyField, type PaymentFormValues } from '../../payments/PaymentDetailsFields';
import { isStale, openDocument, useCaseCommand, useDocumentUrl, useWithdrawOpen } from '../api';
import { ConfirmDialog } from '../../../ui/ConfirmDialog';
import { DuplicateWarning, duplicateOverride, possibleDuplicate, type PossibleDuplicate } from '../DuplicateCandidates';
import { caseFormValues } from '../progress';
import type { CaseDetail } from '../types';

/** Sections always shown on the issue form; the rest were filled in the proposal and open on demand. */
const CORE = ['POLICY', 'PREMIUM', 'DOCUMENTS'];

/**
 * The ISSUE form for this case: the certificate number only (and then required) for a product sold as certificates
 * under a master policy, since the server refuses it otherwise.
 */
function issueDefinition(def: FormDefinition, context: Record<string, string>): FormDefinition {
  const certificate = context.certificate_under_master === 'true';
  // The frequency is chosen once, in the premium payment block below (starting from the proposal's).
  def = withoutFrequencyField(def);
  return {
    ...def,
    sections: def.sections.map((s) => ({
      ...s,
      fields: s.fields
        .filter((f) => f.key !== 'certificate_number' || certificate)
        .map((f) => {
          if (f.key === 'certificate_number') return { ...f, requiredOn: ['ISSUE' as const] };
          if (f.key === 'financier' && !f.requiredOn.includes('ISSUE')) return { ...f, requiredOn: [...f.requiredOn, 'ISSUE'] };
          return f;
        }),
    })),
  };
}

const sectionOf = (field: string) => /^[A-Z0-9_]+/.exec(field)?.[0] ?? '';

/** S6.5: issue with policy number, dates and final premium. */
export function IssueSheet({ detail, onClose }: { detail: CaseDetail; onClose: () => void }) {
  const raw = useFormDefinition(detail.lob, 'ISSUE');
  if (raw.isLoading)
    return (
      <FormSheet title="Issue policy" submitLabel="Issue policy" wide="workspace" onClose={onClose} onSubmit={() => {}} submitting={false} submitDisabled>
        <PageSpinner />
      </FormSheet>
    );
  if (!raw.data)
    return (
      <FormSheet title="Issue policy" submitLabel="Issue policy" wide="workspace" onClose={onClose} onSubmit={() => {}} submitting={false} submitDisabled banner={problemMessage(raw.error)}>
        {null}
      </FormSheet>
    );
  return <IssueForm detail={detail} def={issueDefinition(raw.data, detail.context)} rawDef={raw.data} frequencyIn={frequencySection(raw.data)} onClose={onClose} />;
}

function IssueForm({ detail, def, rawDef, frequencyIn, onClose }: { detail: CaseDetail; def: FormDefinition; rawDef: FormDefinition; frequencyIn?: string; onClose: () => void }) {
  const toast = useToast();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const command = useCaseCommand(detail.id);
  const [context] = useState(() => detail.context);
  const form = useForm<FormValues>({ defaultValues: caseFormValues(def, detail.sections), mode: 'onTouched', shouldFocusError: false });
  const payment = useForm<PaymentFormValues>({ defaultValues: paymentDefaults(), mode: 'onTouched' });
  // A product paid before submission already settled the first due: the schedule keeps it, nothing more is paid.
  const dues = useDues(detail.id);
  const first = dues.data?.[0];
  const paidDue = useMemo(() => (first?.status === 'SETTLED' ? { dueOn: first.dueOn, amount: first.amount } : undefined), [first]);
  const [grossPremium, coverStart, coverEnd] = useWatch({ control: form.control, name: ['PREMIUM.values.gross_premium', 'POLICY.values.cover_starts_on', 'POLICY.values.cover_ends_on'] as never }) as unknown as [unknown, unknown, unknown];
  const text = (v: unknown) => (v == null || v === '' ? undefined : String(v));
  const [banner, setBanner] = useState<string>();
  // A possible duplicate: the server's candidates, and the reason that lets the same issue go through.
  const [duplicate, setDuplicate] = useState<PossibleDuplicate>();
  const [duplicateReason, setDuplicateReason] = useState('');
  const [duplicateError, setDuplicateError] = useState<string>();
  // Other proposals still open on the lead, asked about once the policy is issued.
  const [openLeft, setOpenLeft] = useState<{ leadId: string; count: number }>();
  const withdrawOpen = useWithdrawOpen(detail.leadId ?? '');
  // A reason only goes with the candidates on screen: any edit after the 409 clears them.
  useEffect(() => {
    const clear = () => { setDuplicate(undefined); setDuplicateReason(''); setDuplicateError(undefined); };
    const a = form.watch(clear);
    const b = payment.watch(clear);
    return () => { a.unsubscribe(); b.unsubscribe(); };
  }, [form, payment]);
  const finish = () => navigate(`/policies/${detail.id}`, { replace: true });
  const formContent = useRef<HTMLDivElement>(null);
  const errorBanner = useRef<HTMLDivElement>(null);
  const [failedSubmissions, setFailedSubmissions] = useState(0);
  useEffect(() => {
    if (!failedSubmissions) return;
    const target = formContent.current?.querySelector<HTMLElement>('[aria-invalid="true"], p[role="alert"]')
      ?? errorBanner.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center' });
  }, [failedSubmissions]);
  const [showAll, setShowAll] = useState(false);
  const [withErrors, setWithErrors] = useState<Set<string>>(new Set());
  // The variant the policy was issued as: confirmed (or switched) here; required when the product has variants.
  // From the case itself, so a product no longer on sale (or a variant since withdrawn) can still be issued.
  const variants = detail.variantOptions ?? [];
  const [variantId, setVariantId] = useState(detail.variantId ?? '');
  const [variantError, setVariantError] = useState<string>();
  // The UIN printed on the policy is plain data: prefilled from the case, optional, never checked against the catalogue.
  const [uin, setUin] = useState(detail.productUin ?? '');
  const [uinError, setUinError] = useState<string>();
  const uinTouched = cleanUin(uin) !== (detail.productUin ?? '');
  const variantNeeded = variants.length > 0 || detail.variantRequired;

  const core = useMemo(() => new Set(def.sections.filter((s) => CORE.includes(s.code) || s.fields.some((f) => f.captureStage === 'ISSUE')).map((s) => s.code)), [def]);
  const shownDef = useMemo<FormDefinition>(
    () => (showAll ? def : { ...def, sections: def.sections.filter((s) => core.has(s.code) || withErrors.has(s.code)) }),
    [def, core, withErrors, showAll],
  );
  const hiddenCount = def.sections.length - shownDef.sections.length;

  const send = async () => {
    setBanner(undefined);
    setVariantError(undefined);
    setUinError(undefined);
    setDuplicateError(undefined);
    if (duplicate && !duplicateReason.trim()) {
      setDuplicateError('Say why this is not a duplicate');
      setFailedSubmissions((count) => count + 1);
      return;
    }
    if (uin.trim() && !cleanUin(uin)) {
      setUinError('Use letters, digits and / . _ - only (at most 40 characters)');
      return;
    }
    // A server error on a field no input registers would never be re-validated away and block every later submit.
    form.clearErrors(); payment.clearErrors();
    let values: FormValues | undefined;
    await form.handleSubmit((v) => { values = v; })();
    const paymentOk = await payment.trigger();
    if (variantNeeded && !variantId) {
      setVariantError('Choose the variant on the policy');
      setFailedSubmissions((count) => count + 1);
      return;
    }
    if (!values || !paymentOk) {
      setBanner('Some details need attention — they are marked below.');
      setFailedSubmissions((count) => count + 1);
      return;
    }
    const filled = values;
    const paid = payment.getValues();
    const sections = withScheduleFrequency(Object.fromEntries(shownDef.sections.map((s) => [s.code, toSectionPayload(def, filled, s.code, context)])),
      frequencyIn, scheduleInput(paid), rawDef);
    try {
      const issued = await command.mutateAsync({ path: 'issue', body: { sections, ...(variantId ? { variantId } : {}), ...(uinTouched ? { productUin: cleanUin(uin) } : {}),
        premiumSchedule: scheduleInput(paid), ...(paidDue ? {} : { initialPayment: paymentInput(paid) }),
        ...duplicateOverride(duplicate, duplicateReason) } });
      toast(`Policy issued for ${detail.caseReference}`);
      void queryClient.invalidateQueries({ queryKey: policyKeys.all });
      const left = issued.leadOpenProposals ?? 0;
      if (left > 0 && can(PERMS.caseSubmit) && (issued.leadId ?? detail.leadId)) setOpenLeft({ leadId: (issued.leadId ?? detail.leadId)!, count: left });
      else finish();
    } catch (e) {
      const dup = possibleDuplicate(e);
      if (dup) {
        setDuplicate({ ...dup, changed: !!duplicate });
        setBanner(undefined);
      } else if (e instanceof ApiProblem && e.code === 'DUPLICATE_POLICY_NUMBER') {
        // Certificates share their master's policy number: the clash is the certificate number then.
        const key = context.certificate_under_master === 'true' ? 'certificate_number' : 'policy_number';
        const section = def.sections.find((s) => !s.repeatable && s.fields.some((f) => f.key === key))?.code ?? 'POLICY';
        form.setError(fieldPath(section, key) as Path<FormValues>, { type: 'server', message: problemMessage(e) });
        setBanner(problemMessage(e));
      } else if (e instanceof ApiProblem && (e.code === 'VARIANT_REQUIRED' || e.code === 'VARIANT_NOT_AVAILABLE')) {
        setVariantError(problemMessage(e));
      } else if (applyPaymentProblem(e, payment)) {
        setBanner(problemMessage(e));
      } else if (e instanceof ApiProblem && e.status === 422 && e.errors.length) {
        // Errors in sections not on screen open those sections.
        setWithErrors(new Set(e.errors.map((x) => sectionOf(x.field)).filter(Boolean)));
        setBanner(applyFormProblem(e, form.setError));
      } else if (isStale(e)) {
        setBanner('This proposal changed while you were here. The latest version is loaded — close this form and open it again to issue with it.');
      } else setBanner(problemMessage(e));
      setFailedSubmissions((count) => count + 1);
    }
  };

  const keepOpen = () => { setOpenLeft(undefined); finish(); };
  const withdrawOthers = async () => {
    try {
      const r = await withdrawOpen.mutateAsync({ exceptCaseId: detail.id, reasonCode: 'ANOTHER_CASE_ISSUED' });
      toast(r.withdrawn === 1 ? '1 other proposal withdrawn' : `${r.withdrawn} other proposals withdrawn`);
      keepOpen();
    } catch (e) {
      toast(problemMessage(e), 'error');
    }
  };

  return (
    <>
    <ConfirmDialog
      open={!!openLeft}
      onClose={keepOpen}
      title="Other proposals are still open"
      actions={
        <>
          <Button variant="secondary" size="lg" onClick={keepOpen} disabled={withdrawOpen.isPending}>Keep open</Button>
          <Button size="lg" onClick={() => void withdrawOthers()} loading={withdrawOpen.isPending}>Withdraw them</Button>
        </>
      }
    >
      {openLeft?.count === 1 ? '1 other proposal on this lead is still open.' : `${openLeft?.count} other proposals on this lead are still open.`}
    </ConfirmDialog>
    <FormSheet
      title={`Issue policy · ${detail.caseReference}`}
      submitLabel={duplicate ? 'Issue anyway' : 'Issue policy'}
      wide="workspace"
      onClose={onClose}
      onSubmit={() => void send()}
      submitting={command.isPending}
      footerNote={
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {(hiddenCount > 0 || showAll) && (
            <Button variant="ghost" size="md" className="-ml-2 shrink-0" onClick={() => setShowAll((value) => !value)} aria-expanded={showAll}>
              {showAll ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              {showAll ? 'Show only the issue details' : `Show the other ${hiddenCount} ${hiddenCount === 1 ? 'section' : 'sections'}`}
            </Button>
          )}
          <span className="hidden min-w-0 truncate md:inline">
            {detail.proposerName} · {detail.insurerName}{detail.productName ? ` · ${[detail.productName, detail.variantName].filter(Boolean).join(' ')}` : ''}
          </span>
        </div>
      }
    >
      <div ref={formContent} className="flex min-w-0 flex-col gap-4">
        {banner && <div ref={errorBanner} tabIndex={-1}><Alert>{banner}</Alert></div>}
        {duplicate && <DuplicateWarning duplicate={duplicate} reason={duplicateReason} onReason={(v) => { setDuplicateReason(v); setDuplicateError(undefined); }} error={duplicateError} anyway="Issue anyway" />}
        <p className="text-sm font-medium text-ink">{[LOB[detail.lob], detail.planTypeLabel, BUSINESS_TYPE[detail.businessType]].filter(Boolean).join(' · ')}</p>
        <p className="text-sm text-muted">
          Copy the details from the insurer’s policy document. Everything else was filled in on the proposal and can be reviewed below.
        </p>
        <Field label="UIN (optional)" htmlFor="issue-uin" hint="As printed on the policy. Clear it if the policy shows none." error={uinError}>
          <TextInput id="issue-uin" autoCapitalize="characters" maxLength={40} value={uin} invalid={!!uinError} onChange={(e) => { setUin(e.target.value); setUinError(undefined); setDuplicate(undefined); setDuplicateReason(''); }} />
        </Field>
        {variantNeeded && (
          <Field label="Variant" htmlFor="issue-variant" required error={variantError} hint="As printed on the policy.">
            <Select
              id="issue-variant"
              value={variantId || null}
              onChange={(v) => {
                setVariantId(v ?? '');
                setDuplicate(undefined); setDuplicateReason('');
                setVariantError(undefined);
              }}
              // A variant since withdrawn stays selectable for the case that already carries it.
              options={variants.map((v) => ({ value: v.id, label: v.active ? v.name : `${v.name} (withdrawn)` }))}
              placeholder="Choose the variant"
              invalid={!!variantError}
            />
          </Field>
        )}
        <RegistryForm
          definition={shownDef}
          form={form}
          action="ISSUE"
          context={context}
          mode="long"
          sectionNav
          onOpenFile={(f) => openDocument(f.id).catch((e) => toast(problemMessage(e), 'error'))}
          afterSection={{
            PREMIUM: dues.isLoading ? <Spinner className="size-4" /> : (
              <PremiumPaymentSection form={payment} recurringAllowed={LOB_INFO[detail.lob]?.group !== 'MOTOR' && !oneTimePaymentOnly(detail.lob)} oneTimeOnly={oneTimePaymentOnly(detail.lob)} lob={detail.lob} paidDue={paidDue}
                frequency={frequencyIn ? frequencyOf(detail.sections[frequencyIn]?.values) : undefined}
                term={frequencyIn ? termOf(detail.sections[frequencyIn]?.values) : undefined}
                coverStart={text(coverStart)} coverEnd={text(coverEnd)} grossPremium={text(grossPremium)} />
            ),
          }}
        />
      </div>
    </FormSheet>
    </>
  );
}

export function PdfPane({ file,page,onPageChange,pageCount }: { file?: FileValue;page?:number;onPageChange?:(page:number)=>void;pageCount?:number }) {
  const doc = useDocumentUrl(file?.id);
  if (!file)
    return (
      <div className="grid h-[60vh] place-items-center rounded-xl border border-dashed border-line bg-rail p-6 text-center lg:h-[calc(100dvh-14rem)]">
        <div className="flex flex-col items-center gap-2 text-muted">
          <FileText className="size-8" aria-hidden />
          <p className="text-sm">Upload the policy PDF or a photo of it in the form — it shows here so you can copy from it.</p>
        </div>
      </div>
    );
  if (doc.loading)
    return (
      <p className="flex items-center gap-2 text-sm text-muted" role="status">
        <Spinner className="size-4" /> Loading {file.name}…
      </p>
    );
  if (doc.error || !doc.url) return <Alert>{problemMessage(doc.error)}</Alert>;
  return <PdfPreview url={doc.url} contentType={doc.type || file.contentType} name={file.name} page={page} onPageChange={onPageChange} pageCount={pageCount} className="h-[60vh] lg:h-[calc(100dvh-16rem)]" />;
}

/** Phones can't embed a PDF beside a form: open it full screen instead. */
export function MobilePdfLink({ file }: { file: FileValue }) {
  const toast = useToast();
  return (
    <Button variant="secondary" size="lg" className="w-full" onClick={() => openDocument(file.id).catch((e) => toast(problemMessage(e), 'error'))}>
      <ExternalLink className="size-4" /> View {file.name}
    </Button>
  );
}
