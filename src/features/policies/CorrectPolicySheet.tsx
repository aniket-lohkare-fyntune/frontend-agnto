import { UIN_RULE } from './uin';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FormProvider, useForm, useWatch, type Path } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { LOB_INFO, planContext } from '../../lib/enums';
import { uploadWithProgress } from '../../lib/upload';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { FileDrop, type UploadedFile } from '../../ui/FileDrop';
import { FormSheet } from '../../ui/FormSheet';
import { SelectField } from '../../ui/SelectField';
import { ProductCombo } from '../cases/ProductCombo';
import { PageSpinner } from '../../ui/Spinner';
import { TextArea, TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { isStale, useCaseOptions, useFormDefinition, useOfferedProducts } from '../cases/api';
import { CHOICE_FIELD_OF } from '../cases/ProductChoiceFields';
import { caseFormValues } from '../cases/progress';
import { applyFormProblem, fetchOptions, uploadDocument } from '../forms/api';
import { RegistryContext, type RegistryState } from '../forms/context';
import { RegistryField } from '../forms/RegistryField';
import type { FieldValue, FormDefinition, FormField, FormSection, FormValues, SectionValues } from '../forms/types';
import { fieldPath, fieldVisible, itemTitle } from '../forms/values';
import { useCorrectPolicy } from './api';
import { displayValue, sameValue, wireValue } from './correctionValues';
import type { CorrectPolicyInput, PolicyDetail } from './types';

interface Meta {
  productUin: string;
  productId: string;
  /** Typed product text; sent only while no catalogue product is chosen. */
  productName: string;
  variantId: string;
  planTypeCode: string;
  reasonCode: string;
  note: string;
}

/** One value the user changed, for the summary and the request. */
interface Change {
  section: FormSection;
  field: FormField;
  index?: number;
  itemId?: string;
  itemTitle?: string;
  before: FieldValue | undefined;
  after: FieldValue | undefined;
}

/**
 * Correct details (S9.1): the policy's correctable fields with what is on record beside each one (stacked above it on a
 * phone), the premium, the product, variant and plan type within the insurer, and a CORRECT reason. Nothing is sent
 * until the user has confirmed a summary of the changes; any refusal leaves the policy as it was.
 */
export function CorrectPolicySheet({ policy, onClose }: { policy: PolicyDetail; onClose: () => void }) {
  const def = useFormDefinition(policy.lob, 'CORRECTION');
  return def.data ? (
    <CorrectForm policy={policy} def={def.data} onClose={onClose} />
  ) : (
    <FormSheet title="Correct details" submitLabel="Review changes" onClose={onClose} onSubmit={() => {}} submitting={false} submitDisabled banner={def.error ? problemMessage(def.error) : undefined}>
      {def.isLoading && <PageSpinner />}
    </FormSheet>
  );
}

function CorrectForm({ policy, def, onClose }: { policy: PolicyDetail; def: FormDefinition; onClose: () => void }) {
  const toast = useToast();
  const correct = useCorrectPolicy(policy.id);
  const original = useMemo(() => caseFormValues(def, policy.sections), [def, policy.sections]);
  const form = useForm<FormValues>({ defaultValues: original, mode: 'onBlur' });
  // The text on record: the printed name kept as evidence, else the policy's own text when it is not a catalogue name.
  const originalName = policy.printedProductName ?? (policy.productNameInCatalogue === false ? (policy.productName ?? '') : '');
  const meta = useForm<Meta>({
    defaultValues: { productUin: policy.productUin ?? '', productId: policy.productId ?? '', productName: originalName, variantId: policy.variantId ?? '', planTypeCode: policy.planTypeCode ?? '', reasonCode: '', note: '' },
  });
  const reasons = useCaseOptions('CORRECT_REASON');
  const offered = useOfferedProducts(policy.lob);
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [banner, setBanner] = useState<string>();
  const [document, setDocument] = useState<UploadedFile[]>([]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const [productId, productName, variantId, planTypeCode, reasonCode] = useWatch({ control: meta.control, name: ['productId', 'productName', 'variantId', 'planTypeCode', 'reasonCode'] });
  // Products of the same insurer and LOB offering the plan type; the policy's own stays listed even when it is no
  // longer on sale. The product is optional.
  const products = useMemo(() => {
    const list = (offered.data ?? []).filter((p) => p.insurerId === policy.insurerId
      && (!planTypeCode || p.planTypes.some((t) => t.code === planTypeCode)));
    return !policy.productId || list.some((p) => p.id === policy.productId) ? list
      : [{ id: policy.productId, name: policy.productName ?? 'Current product', variants: [], planTypes: [] }, ...list];
  }, [offered.data, policy, planTypeCode]);
  const product = products.find((p) => p.id === productId);
  const variantOptions = (product?.variants ?? []).map((v) => ({ value: v.id, label: v.name }));
  if (policy.variantId && productId === policy.productId && !variantOptions.some((v) => v.value === policy.variantId))
    variantOptions.unshift({ value: policy.variantId, label: policy.variantName ?? 'Current variant' });
  const planOptions = (LOB_INFO[policy.lob]?.planTypes ?? []).map((p) => ({ value: p.code, label: p.label }));
  if (policy.planTypeCode && !planOptions.some((p) => p.value === policy.planTypeCode))
    planOptions.unshift({ value: policy.planTypeCode, label: policy.planTypeLabel ?? policy.planTypeCode });
  const productUin = useWatch({ control: meta.control, name: 'productUin' });
  // The UIN is plain data, corrected on its own: sent as the top-level productUin, which never touches the product.
  const uinChanged = productUin.trim().toUpperCase() !== (policy.productUin ?? '');
  // Typed text on its own (no catalogue product): restated as the top-level productName, never touching the product.
  const typedName = productId ? '' : productName.trim();
  const nameChanged = !productId && !policy.productId && typedName !== originalName.trim();
  const productChanged = (productId || '') !== (policy.productId ?? '') || (variantId || '') !== (policy.variantId ?? '') || (planTypeCode || '') !== (policy.planTypeCode ?? '');

  // visibleWhen reads the plan type: the one being chosen counts.
  const context = useMemo(
    () => ({ ...policy.context, plan_type: planTypeCode || undefined, ...planContext(policy.lob, planTypeCode), product_id: productId || undefined }),
    [policy.context, policy.lob, planTypeCode, productId],
  );
  const latest = useMemo(() => ({ current: { action: 'CORRECT' as const, context } }), [context]);
  const registry = useMemo<RegistryState>(
    () => ({ def, action: 'CORRECT', latest, context, fetchOptions, uploadFile: uploadDocument, readOnly: false }),
    [def, latest, context],
  );

  /** Every correctable value that differs from the record, in form order. */
  const collect = (): Change[] => {
    const values = form.getValues();
    const out: Change[] = [];
    for (const s of def.sections) {
      const scopes = s.repeatable ? (values[s.code]?.items ?? []).map((it, i) => ({ index: i, id: it.id, now: it.values })) : [{ index: undefined, id: undefined, now: values[s.code]?.values }];
      for (const scope of scopes) {
        const was = scope.index === undefined ? original[s.code]?.values : original[s.code]?.items?.[scope.index]?.values;
        for (const f of s.fields) {
          if (!f.editable || sameValue(f, was?.[f.key], scope.now?.[f.key])) continue;
          out.push({
            section: s,
            field: f,
            index: scope.index,
            itemId: scope.id,
            itemTitle: scope.index === undefined ? undefined : itemTitle(s, original[s.code]?.items?.[scope.index], scope.index),
            before: was?.[f.key],
            after: scope.now?.[f.key],
          });
        }
      }
    }
    return out;
  };

  const review = async () => {
    setBanner(undefined);
    const ok = (await form.trigger()) && (await meta.trigger());
    if (!ok) {
      setBanner('Fix the highlighted fields first.');
      return;
    }
    const found = collect();
    if (!found.length && !productChanged && !nameChanged && !uinChanged) {
      setBanner('Nothing has changed yet. Change a value that doesn’t match the insurer’s document.');
      return;
    }
    setChanges(found);
    setStep('confirm');
  };

  const save = async () => {
    setBanner(undefined);
    const v = meta.getValues();
    const sections: Record<string, SectionValues> = {};
    for (const c of changes) {
      const sv = (sections[c.section.code] ??= c.section.repeatable ? { values: {}, items: [] } : { values: {} });
      if (c.section.repeatable) {
        let item = sv.items!.find((i) => i.id === c.itemId);
        if (!item) sv.items!.push((item = { id: c.itemId, values: {} }));
        item.values[c.field.key] = wireValue(c.field, c.after);
      } else sv.values[c.field.key] = wireValue(c.field, c.after);
    }
    const body: CorrectPolicyInput = {
      version: policy.version,
      reasonCode: v.reasonCode,
      ...(v.note.trim() ? { note: v.note.trim() } : {}),
      ...(document[0] ? { documentId: document[0].id } : {}),
      sections,
      ...(uinChanged ? { productUin: v.productUin.trim() } : {}),
      ...(!productChanged && nameChanged ? { productName: typedName } : {}),
      ...(productChanged ? { product: { ...(v.productId ? { productId: v.productId } : { productName: typedName }), ...(v.variantId ? { variantId: v.variantId } : {}), ...(v.planTypeCode ? { planTypeCode: v.planTypeCode } : {}) } } : {}),
    };
    try {
      await correct.mutateAsync(body);
      toast('Correction saved');
      onClose();
    } catch (e) {
      setStep('edit');
      if (isStale(e)) {
        onClose();
        toast('This policy changed — reopen Correct details on the latest copy', 'error');
        return;
      }
      if (!(e instanceof ApiProblem)) {
        setBanner(problemMessage(e));
        return;
      }
      if (e.code === 'NOTE_REQUIRED') meta.setError('note', { type: 'server', message: problemMessage(e) });
      else if (e.code === 'INVALID_REASON') meta.setError('reasonCode', { type: 'server', message: problemMessage(e) });
      else if (e.code === 'DUPLICATE_POLICY_NUMBER') {
        form.setError(fieldPath('POLICY', 'policy_number') as Path<FormValues>, { type: 'server', message: problemMessage(e) });
        setOpen((o) => new Set(o).add('POLICY'));
        setBanner(problemMessage(e));
      } else if (e.code && CHOICE_FIELD_OF[e.code] && CHOICE_FIELD_OF[e.code] !== 'businessType' && CHOICE_FIELD_OF[e.code] !== 'businessEntityId') {
        meta.setError(CHOICE_FIELD_OF[e.code] as keyof Meta, { type: 'server', message: problemMessage(e) });
      } else {
        // Field errors (FORM_INVALID, FIELD_NOT_CORRECTABLE, PREMIUM_BELOW_PAID) go on their fields; their sections open.
        setBanner(applyFormProblem(e, form.setError));
        setOpen((o) => new Set([...o, ...e.errors.map((x) => x.field.replace(/[.[].*$/, ''))]));
      }
    }
  };

  const toggle = (code: string) => setOpen((o) => {
    const next = new Set(o);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    return next;
  });

  const confirming = step === 'confirm';
  return (
    <FormSheet
      title="Correct details"
      wide
      submitLabel={confirming ? 'Save correction' : 'Review changes'}
      onClose={onClose}
      onSubmit={confirming ? save : review}
      submitting={correct.isPending}
      banner={banner}
      footerNote={confirming ? (
        <Button variant="ghost" size="lg" onClick={() => setStep('edit')}>
          Back to editing
        </Button>
      ) : undefined}
    >
      <p className="text-sm text-muted">
        Make policy {policy.policy?.policyNumber} match what the insurer issued. Only details the insurer printed can be corrected here; adding or removing a member is an endorsement. The customer record is not changed.
      </p>

      {confirming ? (
        <Summary changes={changes} policy={policy} productName={product?.name ?? (typedName || undefined)} uin={uinChanged ? productUin.trim().toUpperCase() : undefined} variantName={variantOptions.find((o) => o.value === variantId)?.label} planLabel={planOptions.find((o) => o.value === planTypeCode)?.label} productChanged={productChanged || nameChanged} reason={reasons.data?.find((r) => r.value === reasonCode)?.label} note={meta.getValues('note')} document={document[0]?.name} />
      ) : (
        <>
          <section aria-labelledby="correct-product" className="flex flex-col gap-4 rounded-xl border border-line p-4">
            <h3 id="correct-product" className="font-semibold">
              What the policy is sold as
            </h3>
            <p className="-mt-2 text-[13px] text-muted">
              Insurer stays {policy.insurerName}. On record: {[policy.productName, policy.variantName, policy.planTypeLabel].filter(Boolean).join(' · ')}
            </p>
            <div className="grid gap-4 md:grid-cols-3">
              {planOptions.length > 0 && <SelectField control={meta.control} name="planTypeCode" label="Plan type" placeholder="Choose the plan type" options={planOptions} rules={{ required: 'Choose the plan type' }} />}
              <Field label="Product (optional)" htmlFor="correct-product-name" error={meta.formState.errors.productId?.message} >
                <ProductCombo
                  id="correct-product-name"
                  productId={productId}
                  productName={productName}
                  invalid={!!meta.formState.errors.productId}
                  options={products.map((p) => ({ value: p.id, label: p.name }))}
                  onChange={(next) => {
                    meta.setValue('productId', next.productId, { shouldDirty: true });
                    meta.setValue('productName', next.productName, { shouldDirty: true });
                  }}
                />
              </Field>
              {product && variantOptions.length > 0 && <SelectField control={meta.control} name="variantId" label="Variant" options={variantOptions} placeholder="Choose the variant" />}
            </div>
            <Field label="UIN (optional)" htmlFor="correct-uin" hint="As printed on the policy. Clear it if the policy shows none.">
              <TextInput id="correct-uin" autoCapitalize="characters" maxLength={40} {...meta.register('productUin', UIN_RULE)} />
            </Field>
          </section>

          <FormProvider {...form}>
            <RegistryContext.Provider value={registry}>
              <div className="flex flex-col gap-3">
                {def.sections.map((s) => (
                  <CorrectSection key={s.code} section={s} def={def} original={original} context={context} open={open.has(s.code)} onToggle={() => toggle(s.code)} />
                ))}
              </div>
            </RegistryContext.Provider>
          </FormProvider>
        </>
      )}

      <section aria-labelledby="correct-reason" className="flex flex-col gap-4">
        <h3 id="correct-reason" className="font-semibold">
          Why
        </h3>
        <SelectField
          control={meta.control}
          name="reasonCode"
          label="Reason"
          options={reasons.data ?? []}
          placeholder={reasons.isLoading ? 'Loading…' : 'Choose a reason'}
          rules={{ required: 'Choose a reason' }}
          disabled={confirming}
        />
        <Field label={reasonCode === 'OTHER' ? 'Note' : 'Note (optional)'} htmlFor="correct-note" required={reasonCode === 'OTHER'} error={meta.formState.errors.note?.message}>
          <TextArea
            id="correct-note"
            placeholder="Explain the policy correction"
            maxLength={1000}
            disabled={confirming}
            invalid={!!meta.formState.errors.note}
            {...meta.register('note', { validate: (v, all) => all.reasonCode !== 'OTHER' || !!v.trim() || 'Add a note for “Other”' })}
          />
        </Field>
        {!confirming && (
          <Field label="Supporting document (optional)" htmlFor="correct-document" hint="For example the insurer’s reissued schedule. It is also added to the policy’s documents.">
            <FileDrop
              id="correct-document"
              value={document}
              onChange={setDocument}
              upload={(file, onProgress, signal) => uploadWithProgress<UploadedFile>('/documents', file, onProgress, { signal })}
              accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
              capture="environment"
              multiple={false}
              maxBytes={20 * 1024 * 1024}
            />
          </Field>
        )}
      </section>
    </FormSheet>
  );
}

/** One section as a disclosure: closed by default; the count of changed values on its button. */
function CorrectSection({ section, def, original, context, open, onToggle }: {
  section: FormSection;
  def: FormDefinition;
  original: FormValues;
  context: Record<string, string | boolean | null | undefined>;
  open: boolean;
  onToggle: () => void;
}) {
  const values = useWatch({ name: section.code }) as SectionValues | undefined;
  const editable = section.fields.filter((f) => f.editable);
  if (!editable.length) return null;
  const scopes = section.repeatable ? (original[section.code]?.items ?? []).map((_, i) => i) : [undefined];
  if (!scopes.length) return null;
  let changed = 0;
  for (const i of scopes) {
    const was = i === undefined ? original[section.code]?.values : original[section.code]?.items?.[i]?.values;
    const now = i === undefined ? values?.values : values?.items?.[i]?.values;
    for (const f of editable) if (!sameValue(f, was?.[f.key], now?.[f.key])) changed++;
  }
  return (
    <Disclosure as="section" className="group rounded-xl border border-line" defaultOpen={open} key={String(open)}>
      <DisclosureButton onClick={onToggle} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left font-semibold outline-none data-focus:bg-rail">
        <span className="flex items-center gap-2">
          {section.label}
          {changed > 0 && <Badge tone="brand">{changed} changed</Badge>}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-data-open:rotate-180" aria-hidden />
      </DisclosureButton>
      <DisclosurePanel className="flex flex-col gap-5 border-t border-line px-4 py-4">
        {scopes.map((i) => (
          <div key={i ?? 'one'} className="flex flex-col gap-4">
            {i !== undefined && <h4 className="text-sm font-semibold text-muted">{itemTitle(section, original[section.code]?.items?.[i], i)}</h4>}
            <ScopeRows section={section} def={def} original={original} context={context} index={i} />
          </div>
        ))}
      </DisclosurePanel>
    </Disclosure>
  );
}

/** Each correctable field with the value on record beside it (above it at 390px); hidden fields are left out. */
function ScopeRows({ section, def, original, context, index }: { section: FormSection; def: FormDefinition; original: FormValues; context: Record<string, string | boolean | null | undefined>; index?: number }) {
  const all = useWatch() as FormValues;
  const was = index === undefined ? original[section.code]?.values : original[section.code]?.items?.[index]?.values;
  const shown = section.fields.filter((f) => f.editable && fieldVisible(def, all, section, f, index, context));
  if (!shown.length) return <p className="text-sm text-muted">Nothing to correct here.</p>;
  return (
    <div className="flex flex-col divide-y divide-line">
      {shown.map((f) => (
        <div key={f.key} className="grid gap-1.5 py-3 first:pt-0 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-4">
          <div className="min-w-0 md:pt-7">
            <p className="text-[13px] text-muted">On record</p>
            <p className="break-words text-[15px]">{displayValue(was?.[f.key])}</p>
          </div>
          <div className="grid">
            <RegistryField section={section} field={f} index={index} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Summary({ changes, policy, productName, uin, variantName, planLabel, productChanged, reason, note, document }: {
  changes: Change[];
  policy: PolicyDetail;
  productName?: string;
  /** The corrected UIN, when it changed. */
  uin?: string;
  variantName?: string;
  planLabel?: string;
  productChanged: boolean;
  reason?: string;
  note?: string;
  document?: string;
}) {
  const rows: { label: string; before: string; after: string }[] = [];
  if (productChanged) {
    if (productName !== policy.productName) rows.push({ label: 'Product', before: policy.productName ?? '—', after: productName ?? '—' });
    if ((variantName ?? '') !== (policy.variantName ?? '')) rows.push({ label: 'Variant', before: policy.variantName ?? '—', after: variantName ?? '—' });
    if ((planLabel ?? '') !== (policy.planTypeLabel ?? '')) rows.push({ label: 'Plan type', before: policy.planTypeLabel ?? '—', after: planLabel ?? '—' });
  }
  if (uin !== undefined) rows.push({ label: 'UIN', before: policy.productUin ?? '—', after: uin || '—' });
  for (const c of changes)
    rows.push({ label: `${c.field.label}${c.itemTitle ? ` · ${c.itemTitle}` : ` · ${c.section.label}`}`, before: displayValue(c.before), after: displayValue(c.after) });
  return (
    <section aria-labelledby="correct-summary" className="flex flex-col gap-3">
      <h3 id="correct-summary" className="font-semibold">
        Check {rows.length === 1 ? 'this change' : `these ${rows.length} changes`}
      </h3>
      <ul className="divide-y divide-line rounded-xl border border-line px-4">
        {rows.map((r, i) => (
          <li key={i} className="py-3">
            <p className="text-[13px] text-muted">{r.label}</p>
            <p className="flex flex-wrap items-center gap-x-2 text-[15px]">
              <span className="text-muted line-through decoration-muted/60">{r.before}</span>
              <ArrowRight className="size-4 shrink-0 text-muted" aria-label="becomes" />
              <span className="font-semibold">{r.after}</span>
            </p>
          </li>
        ))}
      </ul>
      {reason && (
        <p className="text-sm">
          Reason: <span className="font-semibold">{reason}</span>
          {note?.trim() ? ` — “${note.trim()}”` : ''}
          {document ? ` · with ${document}` : ''}
        </p>
      )}
      <Alert tone="info">The correction applies from the start of the policy and is kept in its history. Unpaid premium dues follow a premium change.</Alert>
    </section>
  );
}
