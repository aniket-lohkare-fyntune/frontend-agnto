import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CircleCheck, FileText, Pencil, Send, Wallet } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFormState, useWatch, type UseFormReturn } from 'react-hook-form';
import { ApiProblem, problemMessage, type FieldProblem } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { CASE_STAGE } from '../../lib/enums';
import { date, dateTime } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Button, ButtonLink } from '../../ui/Button';
import { Facts } from '../../ui/Facts';
import { formatBytes } from '../../ui/fileChecks';
import { Spinner } from '../../ui/Spinner';
import { useToast } from '../../ui/Toast';
import { applyFormProblem } from '../forms/api';
import { SectionErrors } from '../forms/SectionErrors';
import type { FormContext, FormDefinition, FormSection, FormValues, SectionValues } from '../forms/types';
import { fieldVisible, isBlank, itemTitle, serverFieldToPath, toSectionPayload } from '../forms/values';
import { isBlankDeep } from '../../ui/RepeatableCards';
import { RecordPaymentSheet } from '../payments/RecordPaymentSheet';
import { caseKeys, openDocument, useSubmitCase, validateForm } from './api';
import type { CaseAutosave } from './autosave';
import { describeErrorField, displayValue, remapItemErrors, visibleSections } from './progress';
import type { CaseDetail } from './types';
import { ProductName } from './ProductName';

interface Props {
  detail: CaseDetail;
  def: FormDefinition;
  form: UseFormReturn<FormValues>;
  engine: CaseAutosave | null;
  context: FormContext;
  editable: boolean;
  /** Opens a section of the form, focusing a field when `focus` (a form path) is given. */
  onJump: (section: string, focus?: string) => void;
  /** Opens the product chooser (insurer, product, variant, plan type); absent when the product can't change. */
  onChangeProduct?: () => void;
}

/**
 * The whole form as the server will check it: every editable and read-only value, hidden fields as null, and
 * unsaved blank cards left out (as the autosave leaves them out). `indexMap[code][i]` is the form index of the
 * i-th item sent, to put server errors such as `INSURED_MEMBER[1]` on the right card.
 */
function wholeForm(def: FormDefinition, values: FormValues, context: FormContext) {
  const sections: Record<string, SectionValues> = {};
  const indexMap: Record<string, number[]> = {};
  for (const s of def.sections) {
    const p = toSectionPayload(def, values, s.code, context);
    const readOnly = (target: Record<string, unknown>, src: Record<string, unknown> | undefined, index?: number) => {
      for (const f of s.fields)
        if (!f.editable) target[f.key] = fieldVisible(def, values, s, f, index, context) && !isBlank(src?.[f.key]) ? src?.[f.key] : null;
    };
    if (!s.repeatable) readOnly(p.values, values[s.code]?.values);
    else {
      const src = values[s.code]?.items ?? [];
      const kept: number[] = [];
      p.items = (p.items ?? []).filter((it, i) => {
        if (!it.id && isBlankDeep(src[i]?.values)) return false;
        readOnly(it.values, src[i]?.values, i);
        kept.push(i);
        return true;
      });
      indexMap[s.code] = kept;
    }
    sections[s.code] = p;
  }
  return { sections, indexMap };
}

/** Why a flush didn't get everything onto the server. */
function unsavedMessage(engine: CaseAutosave | null) {
  if (engine?.snapshot().notEditable) return 'This proposal can’t be edited any more.';
  if (Object.keys(engine?.snapshot().conflicts ?? {}).length) return 'Someone else changed this proposal. Choose whose changes to keep above.';
  if (engine?.failureKind() === 'invalid') return 'Some fields have values that can’t be saved. Fix the highlighted fields.';
  return 'Some changes aren’t saved yet. They are kept on this device; check your connection and try again.';
}

const sectionOf = (field: string) => /^[A-Z0-9_]+/.exec(field)?.[0] ?? '';

/** The form path of a section's first field-level problem, so the jump lands on (and focuses) that field. */
function firstProblemPath(problems: FieldProblem[], code: string): string | undefined {
  const path = problems.filter((p) => sectionOf(p.field) === code).map((p) => serverFieldToPath(p.field)).find((p) => !p.endsWith('.root'));
  return path;
}

/** Review and submit (story S5.5): a summary per section, the documents, and what still blocks the submit. */
export function ReviewSubmit({ detail, def, form, engine, context, editable, onJump, onChangeProduct }: Props) {
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const submit = useSubmitCase(detail.id);
  const values = useWatch({ control: form.control }) as FormValues;
  const { errors } = useFormState({ control: form.control });
  const [checking, setChecking] = useState(editable);
  const [problems, setProblems] = useState<FieldProblem[]>([]);
  const [banner, setBanner] = useState<string>();
  const [done, setDone] = useState(false);
  /** PAYMENT_REQUIRED: the insurer wants the first premium before submission (S8.4). */
  const [paymentNeeded, setPaymentNeeded] = useState<string>();
  const [recording, setRecording] = useState(false);
  const sections = useMemo(() => visibleSections(def, values, context), [def, values, context]);
  const checked = useRef(false);

  /** Saves what is pending, then asks the server what would block a submit. */
  const check = async () => {
    setChecking(true);
    setBanner(undefined);
    form.clearErrors();
    const saved = (await engine?.flush()) ?? true;
    if (!saved) setBanner(unsavedMessage(engine));
    // Pick up documents attached by the saves.
    void qc.invalidateQueries({ queryKey: caseKeys.detail(detail.id) });
    const { sections: body, indexMap } = wholeForm(def, form.getValues(), context);
    try {
      await validateForm(def.lob, 'SUBMIT', { context, sections: body });
      setProblems([]);
    } catch (raw) {
      const e = remapItemErrors(raw, indexMap);
      if (e instanceof ApiProblem && e.status === 422) {
        applyFormProblem(e, form.setError);
        setProblems(e.errors);
      } else setBanner(problemMessage(e));
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (editable && !checked.current) {
      checked.current = true;
      void check();
    }
    // Runs once per visit to the review.
  }, [editable]);

  const send = async () => {
    setBanner(undefined);
    setPaymentNeeded(undefined);
    form.clearErrors();
    const saved = (await engine?.flush()) ?? true;
    if (!saved) {
      setBanner(`${unsavedMessage(engine)} The proposal can be submitted once everything is saved.`);
      return;
    }
    const { indexMap } = wholeForm(def, form.getValues(), context);
    try {
      await submit.mutateAsync(engine?.currentVersion() ?? detail.version);
      engine?.stop();
      setProblems([]);
      setDone(true);
      toast(`Proposal ${detail.caseReference} submitted`);
    } catch (raw) {
      const e = remapItemErrors(raw, indexMap);
      if (e instanceof ApiProblem && e.status === 422 && e.errors.length) {
        applyFormProblem(e, form.setError);
        setProblems(e.errors);
        setBanner('The proposal can’t be submitted yet. Fix what is listed below.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') await engine?.refresh();
        if (e instanceof ApiProblem && e.code === 'VARIANT_REQUIRED') void qc.invalidateQueries({ queryKey: caseKeys.detail(detail.id) });
        if (e instanceof ApiProblem && e.code === 'PAYMENT_REQUIRED') setPaymentNeeded(e.message);
        else setBanner(problemMessage(e));
      }
    }
  };

  if (done) return <Submitted detail={detail} />;

  const bySection = new Map<string, FieldProblem[]>();
  for (const p of problems) bySection.set(sectionOf(p.field), [...(bySection.get(sectionOf(p.field)) ?? []), p]);
  const last = detail.history[detail.history.length - 1];
  const canSubmit = editable && can(PERMS.caseSubmit);

  return (
    <div className="flex flex-col gap-5">
      {!editable && <StageNote detail={detail} last={last} />}
      {banner && <Alert>{banner}</Alert>}
      {paymentNeeded && <PaymentNeeded message={paymentNeeded} canRecord={can(PERMS.paymentRecord)} onRecord={() => setRecording(true)} />}
      {recording && (
        <RecordPaymentSheet
          caseId={detail.id}
          label={detail.caseReference}
          onClose={() => setRecording(false)}
          onRecorded={() => {
            setPaymentNeeded(undefined);
            toast('Payment recorded — you can submit now if the first installment is paid');
          }}
        />
      )}

      {editable &&
        (checking ? (
          <p className="flex items-center gap-2 text-sm text-muted" role="status">
            <Spinner className="size-4" /> Checking your proposal…
          </p>
        ) : problems.length === 0 && !banner && !detail.variantRequired ? (
          <div role="status" className="flex items-start gap-2 rounded-xl bg-stage-done-soft px-4 py-3 text-stage-done">
            <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p className="text-sm">
              <span className="font-semibold">Ready to submit.</span> Check the details below, then submit to {detail.insurerName ?? 'the insurer'}.
            </p>
          </div>
        ) : problems.length === 0 && !banner ? (
          <Alert>Choose the {detail.productName ?? 'product'} variant before you submit. It’s listed under Product below.</Alert>
        ) : (
          <SectionErrors sections={def.sections} errors={errors} onJump={(code) => onJump(code, firstProblemPath(problems, code))} message={problems.length ? `${problems.length} ${problems.length === 1 ? 'thing needs' : 'things need'} fixing before you can submit` : undefined} />
        ))}

      <ProductSummary detail={detail} editable={editable} onChange={onChangeProduct} />

      {sections.map((s) => (
        <SectionSummary
          key={s.code}
          def={def}
          section={s}
          values={values}
          context={context}
          problems={bySection.get(s.code) ?? []}
          editable={editable}
          onJump={onJump}
        />
      ))}

      <Documents detail={detail} />

      {canSubmit && (
        <div className="sticky bottom-16 z-10 -mx-4 flex items-center gap-3 border-t border-line bg-canvas/95 px-4 py-3 backdrop-blur md:bottom-0 md:mx-0 md:px-0">
          <Button variant="secondary" size="lg" onClick={() => onJump(sections[0]?.code ?? '')} className="shrink-0" aria-label="Back to the form">
            <ArrowLeft className="size-4" />
            <span className="hidden sm:inline">Back to form</span>
          </Button>
          <Button size="lg" className="flex-1 md:ml-auto md:flex-none" onClick={send} loading={submit.isPending} disabled={checking}>
            <Send className="size-4" /> Submit proposal
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * The submit was refused because the insurer wants payment first (PAYMENT_REQUIRED). Whoever can record payments
 * records it from here; an agent is told that operations must record it.
 */
function PaymentNeeded({ message, canRecord, onRecord }: { message: string; canRecord: boolean; onRecord: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-danger sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2 text-sm">
        <Wallet className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          <span className="font-semibold">Payment needed before submit. </span>
          {canRecord ? message : `${message.replace(/; record the payment first$/, '')}. Operations must record the payment — ask them, then submit again.`}
        </span>
      </p>
      {canRecord && (
        <Button className="h-11 shrink-0" onClick={onRecord}>
          <Wallet className="size-4" /> Record payment
        </Button>
      )}
    </div>
  );
}

/**
 * What the case is sold as: insurer, product, variant, plan type and UIN. A missing variant blocks the submit
 * (VARIANT_REQUIRED) and is listed here, linked to the product chooser.
 */
function ProductSummary({ detail, editable, onChange }: { detail: CaseDetail; editable: boolean; onChange?: () => void }) {
  const blocked = editable && detail.variantRequired;
  return (
    <section aria-labelledby="review-product" className={`rounded-xl border p-4 ${blocked ? 'border-danger/50' : 'border-line'}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="review-product" className="text-lg font-medium">
          Product
        </h2>
        {editable && onChange && (
          <Button variant="ghost" className="-mr-2 h-11 shrink-0" onClick={onChange} aria-label="Change product">
            <Pencil className="size-4" /> Change
          </Button>
        )}
      </div>
      {blocked && (
        <ul className="mb-4 flex flex-col gap-1 rounded-lg bg-danger-soft px-3 py-2" aria-label="Problems in Product">
          <li>
            {onChange ? (
              <button type="button" onClick={onChange} className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm text-danger">
                <span>
                  <span className="font-semibold">Variant: </span>Choose the variant the customer is buying
                </span>
                <span className="shrink-0 font-semibold underline">Fix</span>
              </button>
            ) : (
              <p className="py-2 text-sm text-danger">Choose the variant the customer is buying</p>
            )}
          </li>
        </ul>
      )}
      <Facts
        cols={2}
        rows={[
          ['Insurer', detail.insurerName],
          ['Product', <ProductName name={detail.productName} inCatalogue={detail.productNameInCatalogue} />],
          ['Variant', detail.variantName ?? (detail.variantRequired ? 'Not chosen' : undefined)],
          ['Plan type', detail.planTypeLabel],
          ['UIN', detail.productUin],
        ]}
      />
    </section>
  );
}

export function SectionSummary({
  def,
  section: s,
  values,
  context,
  problems,
  editable,
  onJump,
}: {
  def: FormDefinition;
  section: FormSection;
  values: FormValues;
  context: FormContext;
  problems: FieldProblem[];
  editable: boolean;
  onJump: (section: string, focus?: string) => void;
}) {
  const rows = (index?: number) =>
    s.fields
      .filter((f) => fieldVisible(def, values, s, f, index, context))
      .map((f) => {
        const scope = index === undefined ? values[s.code]?.values : values[s.code]?.items?.[index]?.values;
        return [f.label, displayValue(f, scope?.[f.key])] as [string, string | undefined];
      });
  const items = values[s.code]?.items ?? [];

  return (
    <section aria-labelledby={`review-${s.code}`} className={`rounded-xl border p-4 ${problems.length ? 'border-danger/50' : 'border-line'}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={`review-${s.code}`} className="text-lg font-medium">
          {s.label}
        </h2>
        {editable && (
          <Button variant="ghost" className="-mr-2 h-11 shrink-0" onClick={() => onJump(s.code)} aria-label={`Edit ${s.label}`}>
            <Pencil className="size-4" /> Edit
          </Button>
        )}
      </div>
      {problems.length > 0 && (
        <ul className="mb-4 flex flex-col gap-1 rounded-lg bg-danger-soft px-3 py-2" aria-label={`Problems in ${s.label}`}>
          {problems.map((p, i) => {
            const where = describeErrorField(def, values, p.field);
            const path = serverFieldToPath(p.field);
            return (
              <li key={`${p.field}-${i}`}>
                <button
                  type="button"
                  onClick={() => onJump(s.code, path.endsWith('.root') ? undefined : path)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm text-danger"
                >
                  <span>
                    {where.key || where.index !== undefined ? <span className="font-semibold">{where.label}: </span> : null}
                    {p.message}
                  </span>
                  <span className="shrink-0 font-semibold underline">Fix</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {s.repeatable ? (
        items.length ? (
          <div className="flex flex-col gap-4">
            {items.map((it, i) => (
              <div key={it.id ?? i} className="border-t border-line pt-3 first:border-0 first:pt-0">
                <h3 className="mb-2 font-semibold">{itemTitle(s, it, i)}</h3>
                <Facts rows={rows(i)} cols={2} />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">No {s.itemLabel ?? 'item'}s added.</p>
        )
      ) : (
        <Facts rows={rows()} cols={2} />
      )}
    </section>
  );
}

const typeLabel = (code?: string) => (code ? code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ') : undefined);

export function Documents({ detail }: { detail: CaseDetail }) {
  const toast = useToast();
  return (
    <section aria-labelledby="review-documents" className="rounded-xl border border-line p-4">
      <h2 id="review-documents" className="mb-3 text-lg font-medium">
        Documents
      </h2>
      {detail.documents.length === 0 ? (
        <p className="text-sm text-muted">No documents attached yet. Add them in the form’s document fields.</p>
      ) : (
        <ul className="divide-y divide-line">
          {detail.documents.map((d) => (
            <li key={d.id} className="flex min-h-14 items-center gap-3 py-2">
              <FileText className="size-5 shrink-0 text-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  className="block max-w-full truncate text-left font-medium text-brand hover:underline"
                  onClick={() => openDocument(d.documentId).catch((e) => toast(problemMessage(e), 'error'))}
                >
                  {d.name}
                </button>
                <p className="text-[13px] text-muted">{[typeLabel(d.documentType), formatBytes(d.size), date(d.uploadedAt)].filter(Boolean).join(' · ')}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StageNote({ detail, last }: { detail: CaseDetail; last?: CaseDetail['history'][number] }) {
  const text =
    detail.stage === 'PROPOSAL_SUBMITTED'
      ? `Submitted ${dateTime(detail.submittedAt ?? detail.stageChangedAt)}. Operations will take it to the insurer.`
      : detail.stage === 'WITHDRAWN' || detail.stage === 'REJECTED'
        ? `${CASE_STAGE[detail.stage]} ${date(detail.stageChangedAt)}${last?.reasonLabel ? `: ${last.reasonLabel}` : ''}${last?.note ? ` — ${last.note}` : ''}`
        : `${CASE_STAGE[detail.stage] ?? detail.stage} since ${date(detail.stageChangedAt)}. This proposal can’t be edited.`;
  return <Alert tone="info">{text}</Alert>;
}

function Submitted({ detail }: { detail: CaseDetail }) {
  return (
    <div className="flex flex-col items-center gap-4 px-4 py-12 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-stage-done-soft text-stage-done">
        <CircleCheck className="size-9" aria-hidden />
      </span>
      <h2 className="text-xl font-semibold" tabIndex={-1} ref={(el) => el?.focus()}>
        Proposal {detail.caseReference} submitted
      </h2>
      <p className="max-w-sm text-[15px] text-muted">
        It goes to {detail.insurerName ?? 'the insurer'} through operations. You’ll see each update on the lead.
      </p>
      <div className="mt-2 flex w-full max-w-sm flex-col gap-2 sm:flex-row sm:justify-center">
        <ButtonLink to={`/proposals/${detail.id}`} size="lg" replace>
          Back to proposal
        </ButtonLink>
        <ButtonLink to="/" variant="secondary" size="lg" replace>
          Go to Today
        </ButtonLink>
      </div>
    </div>
  );
}
