import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FormProvider, useFormContext, useFormState, useWatch, type ArrayPath, type Path, type UseFormReturn } from 'react-hook-form';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { RepeatableCards } from '../../ui/RepeatableCards';
import { Section } from '../../ui/Section';
import { ProgressBar } from '../../ui/ProgressBar';
import { useIsDesktop } from '../../ui/useIsDesktop';
import { fetchOptions as fetchOptionsApi, uploadDocument } from './api';
import { RegistryContext, useRegistry, type FetchFieldOptions, type RegistryState, type UploadFieldFile } from './context';
import { RegistryField, isFullWidth } from './RegistryField';
import { ExtractionEvidence } from './ExtractionEvidence';
import { InsuredCustomerPicker } from './InsuredCustomerPicker';
import { useSelfMember } from './useSelfMember';
import { countErrors } from './SectionErrors';
import type { FileValue, FormAction, FormContext, FormDefinition, FormSection, FormValues, ItemValues } from './types';
import { canRemoveItem, compareValue, effectiveMaxItems, fieldPath, fieldVisible, isBlank, itemFloor, inferredBasePremium, itemTitle, newItem, premiumAmounts, premiumInputKeys, premiumTotalsAfterEdit, premiumTotalsMatch, referencedKeys, scopePath, sectionVisible, type PremiumTotals } from './values';

export type RegistryFormMode = 'wizard' | 'long';

export interface RegistryFormProps {
  proposerPartyId?: string;
  annotations?: import('./extraction').ExtractionAnnotation[];
  onEvidencePage?: (page:number)=>void;
  definition: FormDefinition;
  form: UseFormReturn<FormValues>;
  /** Whose requirements are marked with * and checked on Next/submit. Drafts autosave with SAVE rules on the server regardless. */
  action?: FormAction;
  /** wizard = one section per screen with Back/Next (phones); long = every section with a section nav (desktop). Default by screen width. */
  mode?: RegistryFormMode;
  /** Case header values `visibleWhen` may refer to, e.g. `{ business_type: 'RENEWAL' }`. */
  context?: FormContext;
  /** Option source; defaults to `GET /options/{source}`. */
  fetchOptions?: FetchFieldOptions;
  /** File uploader; defaults to `POST /documents`. Pass `null` to disable FILE fields. */
  uploadFile?: UploadFieldFile | null;
  onOpenFile?: (file: FileValue) => void;
  readOnly?: boolean;
  /** Existing proposal editing: start read-only and validate only the section being saved. */
  sectionEditMode?: boolean;
  /** Wizard: the section on screen, when the parent controls it. */
  step?: string;
  onStepChange?: (code: string) => void;
  /** Called when leaving a section; forward progression waits for a successful save. */
  onSectionLeave?: (code: string) => void | boolean | Promise<void | boolean>;
  /** Wizard: forward navigation checks every section up to the destination (default true). */
  validateOnNext?: boolean;
  /** Wizard: last step's button. */
  onFinish?: () => void;
  finishLabel?: string;
  finishing?: boolean;
  /** Extra content in the sticky footer (wizard) or above the sections (long), e.g. a SaveIndicator. */
  status?: ReactNode;
  /** Long form: the section list beside the form on wide screens (default true); off where space is tight. */
  sectionNav?: boolean;
  /** Positions the wizard's sticky footer; default clears the app's bottom tab bar on phones. */
  footerClassName?: string;
  /** Long form: content shown at the end of a section, by section code (e.g. the payment schedule under PREMIUM). */
  afterSection?: Partial<Record<string, ReactNode>>;
}

/** Focuses the first invalid control inside an element, else its heading. */
function focusFirstInvalid(root: HTMLElement | null) {
  if (!root) return;
  const target = root.querySelector<HTMLElement>('[aria-invalid="true"]') ?? root.querySelector<HTMLElement>('h2[tabindex]');
  target?.focus({ preventScroll: true });
}

function sectionFieldPaths(section: FormSection, values: FormValues): Path<FormValues>[] {
  const sectionValues = values[section.code];
  const indexes = section.repeatable ? (sectionValues?.items ?? []).map((_, index) => index) : [undefined];
  return indexes.flatMap((itemIndex) =>
    section.fields.map((field) => fieldPath(section.code, field.key, itemIndex) as Path<FormValues>),
  );
}

const sectionDomId = (code: string) => `form-section-${code}`;
function sectionScrollContainer(section: HTMLElement): HTMLElement | Window {
  for (let parent = section.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const overflowY = window.getComputedStyle(parent).overflowY;
    if (['auto', 'scroll', 'overlay'].includes(overflowY) && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return window;
}

const sectionHint = (section: FormSection) =>
  section.description ??
  (section.code === 'PROPOSER'
    ? 'The customer the case is for; the name comes from the customer record; contacts and other details entered here are saved on the customer.'
    : undefined);

/**
 * Renders a `/forms` definition with react-hook-form: sections in order, repeatable sections as cards, a control per
 * value type, `visibleWhen`, required markers for `action`, client checks and server errors per field and section.
 */
export function RegistryForm(props: RegistryFormProps) {
  const { definition: def, form, action = 'SUBMIT', context = {}, readOnly = false, fetchOptions = fetchOptionsApi, uploadFile, onOpenFile } = props;
  const isDesktop = useIsDesktop();
  const mode = props.mode ?? (isDesktop ? 'long' : 'wizard');
  const latest = useRef({ action, context });
  latest.current = { action, context };
  const premium = useMemo(() => def.sections.find((section) => section.code === 'PREMIUM'
    && !section.repeatable
    && section.fields.some((field) => field.key === 'net_premium')
    && section.fields.some((field) => field.key === 'gross_premium')), [def]);
  const premiumKeys = useMemo(() => premium ? premiumInputKeys(premium) : new Set<string>(), [premium]);
  const hasCalculatedPremium = useRef(false);
  const previousContext = useRef({ context, lob: def.lob });

  const writePremiumTotals = useCallback((totals: Partial<PremiumTotals>) => {
    hasCalculatedPremium.current = !!totals.net_premium;
    const current = form.getValues().PREMIUM?.values;
    for (const [key, total] of Object.entries(totals)) {
      const path = fieldPath('PREMIUM', key) as Path<FormValues>;
      if (current?.[key] !== total) {
        form.setValue(path, total as never, { shouldDirty: true, shouldValidate: form.getFieldState(path).invalid });
      }
    }
  }, [form]);

  const inferredBase = useRef<string | null>(null);
  const changeField = useCallback((key: string, change: () => void) => {
    if (!readOnly && premium && key === 'net_premium') {
      change();
      // A base we inferred keeps following net as it is typed; a base the user entered is never replaced.
      const values = form.getValues();
      const amounts = premiumAmounts(def, premium, values, context);
      const current = values.PREMIUM?.values.base_premium;
      const following = inferredBase.current !== null && current === inferredBase.current;
      if (amounts.base_premium != null && !following) return;
      const base = inferredBasePremium({ ...amounts, base_premium: null }, values) ?? '';
      if (amounts.base_premium == null && !base) return;
      inferredBase.current = base || null;
      form.setValue(fieldPath('PREMIUM', 'base_premium') as Path<FormValues>, base as never, { shouldDirty: true });
      return;
    }
    if (key === 'base_premium') inferredBase.current = null;
    // While base is the one inferred from a typed net, other components re-derive base; net stays as typed.
    if (!readOnly && premium && inferredBase.current !== null && key !== 'tax_amount' && premiumKeys.has(key)
      && form.getValues().PREMIUM?.values.base_premium === inferredBase.current) {
      change();
      const values = form.getValues();
      const base = inferredBasePremium({ ...premiumAmounts(def, premium, values, context), base_premium: null }, values) ?? '';
      inferredBase.current = base || null;
      form.setValue(fieldPath('PREMIUM', 'base_premium') as Path<FormValues>, base as never, { shouldDirty: true });
      return;
    }
    if (readOnly || !premium || !premiumKeys.has(key)) {
      change();
      return;
    }
    const before = premiumAmounts(def, premium, form.getValues(), context);
    change();
    const after = premiumAmounts(def, premium, form.getValues(), context);
    const totals = premiumTotalsAfterEdit(before, after);
    if (totals) writePremiumTotals(totals);
  }, [readOnly, premium, premiumKeys, def, form, context, writePremiumTotals]);

  // Header choices can change component visibility, including changing a motor plan's cover kind.
  useEffect(() => {
    const previous = previousContext.current;
    previousContext.current = { context, lob: def.lob };
    if (readOnly || !premium || !hasCalculatedPremium.current || previous.context === context) return;
    if (previous.lob !== def.lob) {
      hasCalculatedPremium.current = false;
      return;
    }
    const values = form.getValues();
    const before = premiumAmounts(def, premium, values, previous.context);
    if (!premiumTotalsMatch(before, values, 'net_premium')) return;
    const totals = premiumTotalsAfterEdit(before, premiumAmounts(def, premium, values, context));
    if (totals) writePremiumTotals(totals);
  }, [context, def, form, premium, readOnly, writePremiumTotals]);

  const state = useMemo<RegistryState>(
    () => ({ def, action, latest, context, fetchOptions: (source, q, parent) => fetchOptions(source, q, parent, def.lob), uploadFile: uploadFile === null ? undefined : (uploadFile ?? uploadDocument), onOpenFile, readOnly, changeField, inferredBase, annotations:props.annotations,onEvidencePage:props.onEvidencePage, proposerPartyId: props.proposerPartyId }),
    [def, action, context, fetchOptions, uploadFile, onOpenFile, readOnly, changeField,props.annotations,props.onEvidencePage,props.proposerPartyId],
  );

  return (
    <FormProvider {...form}>
      <RegistryContext.Provider value={state}>
        {mode === 'wizard' ? <Wizard {...props} /> : <LongForm {...props} />}
      </RegistryContext.Provider>
    </FormProvider>
  );
}

/** Sections visible now; re-evaluated when any field some `visibleWhen` points at changes. */
function useVisibleSections(): FormSection[] {
  const { def, context } = useRegistry();
  const { control, getValues } = useFormContext<FormValues>();
  const watched = useMemo(() => {
    const keys = referencedKeys(def);
    const paths: string[] = [];
    for (const s of def.sections) if (!s.repeatable) for (const f of s.fields) if (keys.has(f.key)) paths.push(fieldPath(s.code, f.key));
    return paths.length ? paths : ['__none'];
  }, [def]);
  useWatch({ control, name: watched as Path<FormValues>[] });
  const values = getValues();
  return def.sections.filter((s) => sectionVisible(def, values, s, context));
}

function SectionBody({ section, columns = 2 }: { section: FormSection; columns?: 2 | 3 }) {
  const { readOnly, action, context } = useRegistry();
  const { control, formState } = useFormContext<FormValues>();
  const fieldColumns = section.code === 'DOCUMENTS' ? 2 : columns;
  if (!section.repeatable) return <><UnplacedErrors section={section} /><ScopeFields section={section} columns={fieldColumns} /></>;
  const listError = (formState.errors[section.code] as { root?: { message?: string } } | undefined)?.root?.message;
  const noun = section.itemLabel ?? 'item';
  return (
    <>
      {section.code === 'NOMINEE' && section.fields.some((field) => field.key === 'nominee_share_percent') && <RepeatableRuleFeedback section={section} />}
      <RepeatableCards
        control={control}
        name={`${section.code}.items` as ArrayPath<FormValues>}
        newItem={() => newItem(section) as never}
        renderItem={(i) => <>{section.code === 'INSURED_MEMBER' && !readOnly && <InsuredCustomerPicker section={section} index={i} />}<ScopeFields section={section} index={i} columns={fieldColumns} /></>}
        title={(item, i) => itemTitle(section, item as ItemValues | undefined, i)}
        itemNoun={noun}
        min={itemFloor(section, action)}
        max={effectiveMaxItems(section, context)}
        canRemoveItem={(i, count) => canRemoveItem(section, action, count, i)}
        disabled={readOnly}
        error={listError}
      />
    </>
  );
}

function nomineeShareProblem(section: FormSection, items: ItemValues[], def: FormDefinition, values: FormValues, action: FormAction, context: FormContext): string | undefined {
  if (!['SUBMIT', 'ISSUE', 'CORRECT'].includes(action)) return undefined;
  const field = section.fields.find((item) => item.key === 'nominee_share_percent' && item.valueType === 'PERCENT');
  if (!field) return undefined;
  const visibleItems = items.filter((_, index) => fieldVisible(def, values, section, field, index, context));
  if (!visibleItems.length) return undefined;
  const groupKey = section.fields.some((item) => item.key === 'nominee_insured_member') ? 'nominee_insured_member' : undefined;
  const sums = new Map<string, number>();
  for (const item of visibleItems) {
    const share = item.values[field.key];
    if (isBlank(share) || !Number.isFinite(Number(share))) return undefined;
    const group = groupKey ? compareValue(item.values[groupKey]) : '';
    sums.set(group, (sums.get(group) ?? 0) + Number(share));
  }
  return [...sums.values()].some((sum) => Math.abs(sum - 100) > 1e-8)
    ? `Nominee shares must total 100%${sums.size > 1 ? ' for each insured member' : ''}`
    : undefined;
}

function syncNomineeShareError(
  section: FormSection,
  registry: RegistryState,
  values: FormValues,
  form: Pick<UseFormReturn<FormValues>, 'getFieldState' | 'setError' | 'clearErrors'>,
) {
  if (section.code !== 'NOMINEE') return;
  const path = `${section.code}.root` as Path<FormValues>;
  const error = form.getFieldState(path).error;
  const message = nomineeShareProblem(section, values[section.code]?.items ?? [], registry.def, values, registry.action, registry.context);
  if (message) {
    if (error?.type !== 'registry_rule' || error.message !== message) {
      form.setError(path, { type: 'registry_rule', message });
    }
  } else if (
    error?.type === 'registry_rule' ||
    (error?.type === 'server' && String(error.message).startsWith('Nominee shares must total '))
  ) {
    form.clearErrors(path);
  }
}

function RepeatableRuleFeedback({ section }: { section: FormSection }) {
  const registry = useRegistry();
  const { control, getFieldState, setError, clearErrors } = useFormContext<FormValues>();
  const values = useWatch({ control }) as FormValues;

  useEffect(() => {
    syncNomineeShareError(section, registry, values, { getFieldState, setError, clearErrors });
  }, [getFieldState, registry, section, setError, clearErrors, values]);

  return null;
}

/**
 * Errors on a single section that no input shows: the section's own (`PROPOSER`, a rule over several fields) and
 * those on fields hidden or left out of this form. Without this the badge counts an error nobody can find.
 */
function UnplacedErrors({ section }: { section: FormSection }) {
  const { def, context } = useRegistry();
  const { control, getValues } = useFormContext<FormValues>();
  const { errors } = useFormState({ control, name: section.code as Path<FormValues> });
  const node = errors[section.code] as { root?: { message?: string }; values?: Record<string, { message?: string } | undefined> } | undefined;
  if (!node) return null;
  const values = getValues();
  const shown = new Set(section.fields.filter((f) => fieldVisible(def, values, section, f, undefined, context)).map((f) => f.key));
  const label = (key: string) => section.fields.find((f) => f.key === key)?.label;
  const messages = [
    node.root?.message,
    ...Object.entries(node.values ?? {}).filter(([key, e]) => !shown.has(key) && e?.message)
      .map(([key, e]) => (label(key) ? `${label(key)}: ${e!.message}` : e!.message)),
  ].filter((m): m is string => !!m);
  if (!messages.length) return null;
  return (
    <div className="mb-4"><Alert>{messages.map((m) => <p key={m}>{m}</p>)}</Alert></div>
  );
}

/** The fields of one section or one item, re-rendered as its values change so `visibleWhen` stays current. */
function ScopeFields({ section, index, columns = 2 }: { section: FormSection; index?: number; columns?: 2 | 3 }) {
  const { def, context } = useRegistry();
  const { control, getValues } = useFormContext<FormValues>();
  useWatch({ control, name: scopePath(section.code, index) as Path<FormValues> });
  const locked = useSelfMember(section, index);
  const values = getValues();
  const shown = section.fields.filter((f) => fieldVisible(def, values, section, f, index, context));
  if (!shown.length) return <p className="text-sm text-muted">Nothing to fill in here.</p>;
  return (
    <div className={`grid gap-4 ${columns === 3 ? 'md:grid-cols-2 lg:grid-cols-3' : 'md:grid-cols-2'}`}>
      {shown.map((f) => (
        <AnnotatedField key={f.key} section={section} field={f} index={index} columns={columns} locked={locked.has(f.key)} />
      ))}
    </div>
  );
}

function AnnotatedField({section,field,index,columns=2,locked}: {section:FormSection;field:FormSection['fields'][number];index?:number;columns?:2|3;locked?:boolean}) {
  const {annotations,onEvidencePage}=useRegistry();
  const {control,getValues,getFieldState}=useFormContext<FormValues>();
  const value=useWatch({control,name:fieldPath(section.code,field.key,index) as Path<FormValues>});
  const itemKey=index===undefined?'':getValues(`${section.code}.items.${index}.id` as Path<FormValues>);
  const annotation=annotations?.find(a=>a.section===section.code&&a.key===field.key&&a.itemKey===itemKey);
  const span = isFullWidth(field) ? (columns === 3 ? 'md:col-span-2 lg:col-span-3' : 'md:col-span-2') : '';
  return <div className={`min-w-0 ${span}`}><RegistryField section={section} field={field} index={index} locked={locked}/>
    {annotation&&<ExtractionEvidence annotation={annotation} value={value} edited={getFieldState(fieldPath(section.code,field.key,index) as Path<FormValues>).isDirty} onPage={onEvidencePage}/>}</div>;
}

function ErrorBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <Badge tone="danger">
      {count} {count === 1 ? 'error' : 'errors'}
    </Badge>
  );
}

function LongForm(props: RegistryFormProps) {
  const {
    status,
    sectionNav = true,
    afterSection,
    validateOnNext = true,
    onFinish,
    finishLabel = 'Finish',
    finishing,
    onSectionLeave,
    sectionEditMode = false,
  } = props;
  const sections = useVisibleSections();
  const { control, getFieldState, getValues, setError, clearErrors, trigger } = useFormContext<FormValues>();
  useWatch({ control });
  const values = getValues();
  const registry = useRegistry();
  const { readOnly } = registry;
  const canEditSections = sectionEditMode && !readOnly;
  const { errors } = useFormState({ control });
  const [active, setActive] = useState(sections[0]?.code);
  const [completed, setCompleted] = useState<Record<string, string>>({});
  const [moving, setMoving] = useState(false);
  const [editingSection, setEditingSection] = useState<string | null>(null);
  const [savingSection, setSavingSection] = useState<string | null>(null);
  const navigationTarget = useRef<string | null>(null);
  const sectionKey = sections.map((section) => section.code).join('|');

  useEffect(() => {
    const visibleCodes = new Set(sectionKey ? sectionKey.split('|') : []);
    setEditingSection((editing) => (editing && !visibleCodes.has(editing) ? null : editing));
  }, [sectionKey]);

  const validateSection = async (section: FormSection) => {
    const fields = sectionFieldPaths(section, getValues());
    const valid = fields.length ? await trigger(fields) : true;
    syncNomineeShareError(section, registry, getValues(), { getFieldState, setError, clearErrors });
    return valid;
  };

  useEffect(() => {
    const codes = sectionKey ? sectionKey.split('|') : [];
    const firstSection = codes[0] ? document.getElementById(sectionDomId(codes[0])) : null;
    const scrollContainer = firstSection ? sectionScrollContainer(firstSection) : window;
    const updateActive = () => {
      if (navigationTarget.current && codes.includes(navigationTarget.current)) {
        setActive(navigationTarget.current);
        return;
      }
      navigationTarget.current = null;
      let viewportTop = 0;
      let viewportHeight = window.innerHeight;
      let atBottom = window.scrollY + window.innerHeight >= Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - 1;
      if (scrollContainer instanceof HTMLElement) {
        viewportTop = scrollContainer.getBoundingClientRect().top;
        viewportHeight = scrollContainer.clientHeight;
        atBottom = scrollContainer.scrollTop + scrollContainer.clientHeight >= scrollContainer.scrollHeight - 1;
      }
      const marker = viewportTop + viewportHeight * 0.25;
      let current = codes[0];
      if (codes.length && atBottom) {
        current = codes[codes.length - 1];
      } else {
        for (const code of codes) {
          const section = document.getElementById(sectionDomId(code));
          if (section && section.getBoundingClientRect().top <= marker) current = code;
          else break;
        }
      }
      if (current) setActive(current);
    };
    const releaseNavigation = () => {
      navigationTarget.current = null;
      updateActive();
    };
    const releaseNavigationOnKey = (event: KeyboardEvent) => {
      if (['ArrowDown', 'ArrowUp', 'End', 'Home', 'PageDown', 'PageUp', ' '].includes(event.key)) {
        releaseNavigation();
      }
    };
    updateActive();
    scrollContainer.addEventListener('scroll', updateActive, { passive: true });
    window.addEventListener('resize', updateActive);
    window.addEventListener('pointerdown', releaseNavigation, { passive: true });
    window.addEventListener('wheel', releaseNavigation, { passive: true });
    window.addEventListener('touchstart', releaseNavigation, { passive: true });
    window.addEventListener('keydown', releaseNavigationOnKey);
    return () => {
      scrollContainer.removeEventListener('scroll', updateActive);
      window.removeEventListener('resize', updateActive);
      window.removeEventListener('pointerdown', releaseNavigation);
      window.removeEventListener('wheel', releaseNavigation);
      window.removeEventListener('touchstart', releaseNavigation);
      window.removeEventListener('keydown', releaseNavigationOnKey);
    };
  }, [sectionKey]);

  useEffect(() => {
    if (props.step && sectionKey.split('|').includes(props.step)) setActive(props.step);
  }, [props.step, sectionKey]);

  const jump = (code: string) => {
    if (moving || savingSection || (canEditSections && editingSection && editingSection !== code)) return;
    if (!sections.some((section) => section.code === code)) return;
    if (active && active !== code) void onSectionLeave?.(active);
    navigationTarget.current = code;
    const el = document.getElementById(sectionDomId(code));
    el?.scrollIntoView({ behavior: 'auto', block: 'start' });
    focusFirstInvalid(el);
    setActive(code);
    props.onStepChange?.(code);
  };

  const saveSection = async (section: FormSection) => {
    if (!canEditSections || moving || savingSection) return;
    setSavingSection(section.code);
    try {
      if (validateOnNext) {
        const valid = await validateSection(section);
        const sectionError = getFieldState(`${section.code}.root` as Path<FormValues>).error;
        if (!valid || sectionError) {
          const el = document.getElementById(sectionDomId(section.code));
          setActive(section.code);
          el?.scrollIntoView({ behavior: 'auto', block: 'center' });
          focusFirstInvalid(el);
          return;
        }
      }

      if ((await onSectionLeave?.(section.code)) === false) return;
      setCompleted((previous) => ({ ...previous, [section.code]: JSON.stringify(getValues()[section.code]) }));
      setEditingSection(null);
    } finally {
      setSavingSection(null);
    }
  };

  const finish = async () => {
    if (!onFinish || moving || savingSection || editingSection) return;
    setMoving(true);
    try {
      if (!sectionEditMode && validateOnNext && !readOnly) {
        let firstInvalid: FormSection | undefined;
        const validSections: Record<string, string> = {};
        for (const section of sections) {
          const valid = await validateSection(section);
          const sectionError = getFieldState(`${section.code}.root` as Path<FormValues>).error;
          if (!valid || sectionError) {
            firstInvalid ??= section;
          } else {
            validSections[section.code] = JSON.stringify(getValues()[section.code]);
          }
        }
        setCompleted((previous) => {
          const next = { ...previous };
          for (const section of sections) {
            if (validSections[section.code] !== undefined) next[section.code] = validSections[section.code];
            else delete next[section.code];
          }
          return next;
        });
        if (firstInvalid) {
          const el = document.getElementById(sectionDomId(firstInvalid.code));
          setActive(firstInvalid.code);
          props.onStepChange?.(firstInvalid.code);
          el?.scrollIntoView({ behavior: 'auto', block: 'center' });
          focusFirstInvalid(el);
          return;
        }
      }

      for (const section of sections) {
        if ((await onSectionLeave?.(section.code)) === false) {
          const el = document.getElementById(sectionDomId(section.code));
          setActive(section.code);
          props.onStepChange?.(section.code);
          el?.scrollIntoView({ behavior: 'auto', block: 'center' });
          return;
        }
      }
      onFinish();
    } finally {
      setMoving(false);
    }
  };

  return (
    <div className={sectionNav ? 'lg:grid lg:grid-cols-[17.5rem_minmax(0,1fr)] lg:gap-5' : ''}>
      <nav aria-label="Form sections" className={sectionNav ? 'hidden lg:block' : 'hidden'}>
        <ul className="sticky top-6 flex flex-col gap-1.5 rounded-2xl border border-line bg-canvas p-2 shadow-[0_1px_2px_rgba(31,36,48,0.04)]">
          {sections.map((s, i) => {
            const n = countErrors(errors[s.code]);
            const selected = active === s.code;
            const complete = !selected && n === 0 && completed[s.code] === JSON.stringify(values[s.code]);
            return (
              <li key={s.code}>
                <button
                  type="button"
                  onClick={() => void jump(s.code)}
                  disabled={moving || !!savingSection || (canEditSections && !!editingSection && editingSection !== s.code)}
                  aria-current={selected ? 'location' : undefined}
                  title={s.description}
                  className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    selected ? 'border-brand bg-brand-soft text-brand-strong shadow-sm ring-1 ring-brand/20' : 'border-line bg-canvas text-ink hover:border-brand/40 hover:bg-rail'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    {complete ? (
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-stage-done text-white">
                        <Check className="size-3.5" aria-hidden />
                      </span>
                    ) : <span className={`grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold ${selected ? 'border-brand bg-brand-soft text-brand-strong' : 'border-line text-muted'}`}>{i + 1}</span>}
                    <span className={`truncate text-sm font-semibold ${selected ? 'text-brand-strong' : ''}`}>{s.label}</span>
                  </span>
                  {n > 0 && (
                    <span
                      className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold tabular-nums text-white"
                      aria-label={`${n} ${n === 1 ? 'error' : 'errors'}`}
                    >
                      {n}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="flex min-w-0 flex-col gap-4">
        {status && <div className="flex justify-end">{status}</div>}
        {sections.map((s) => (
          <Section
            key={s.code}
            id={sectionDomId(s.code)}
            title={s.label}
            titleClassName={sectionNav ? 'text-brand' : ''}
            stacked={sectionNav}
            aside={
              <div className="flex items-center gap-2">
                <ErrorBadge count={countErrors(errors[s.code])} />
                {canEditSections && (
                  editingSection === s.code ? (
                    <Button size="md" onClick={() => void saveSection(s)} loading={savingSection === s.code}>
                      Save section
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="md"
                      onClick={() => setEditingSection(s.code)}
                      disabled={moving || !!savingSection || !!editingSection}
                    >
                      Edit
                    </Button>
                  )
                )}
              </div>
            }
          >
            <RegistryContext.Provider
              value={{
                ...registry,
                readOnly: readOnly || (canEditSections && editingSection !== s.code),
              }}
            >
              <SectionBody section={s} columns={sectionNav ? 3 : 2} />
              {afterSection?.[s.code]}
            </RegistryContext.Provider>
          </Section>
        ))}
        {onFinish && (
          <div className="flex justify-center border-t border-line pt-5">
            <Button size="lg" onClick={() => void finish()} loading={moving || finishing} disabled={!!savingSection || !!editingSection}>
              {finishLabel}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function Wizard(props: RegistryFormProps) {
  const {
    status,
    validateOnNext = true,
    onFinish,
    finishLabel = 'Finish',
    finishing,
    onSectionLeave,
    footerClassName = 'bottom-16 md:bottom-[env(safe-area-inset-bottom)]',
    sectionEditMode = false,
  } = props;
  const sections = useVisibleSections();
  const registry = useRegistry();
  const { readOnly } = registry;
  const canEditSections = sectionEditMode && !readOnly;
  const { control, getFieldState, getValues, setError, clearErrors, trigger } = useFormContext<FormValues>();
  const { errors } = useFormState({ control });
  const [own, setOwn] = useState(sections[0]?.code);
  const code = props.step ?? own;
  const found = sections.findIndex((s) => s.code === code);
  const index = found < 0 ? 0 : found;
  const current = sections[index];
  const panel = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<'invalid' | 'heading' | null>(null);
  const [moving, setMoving] = useState(false);
  const [editingSection, setEditingSection] = useState<string | null>(null);

  const currentCode = current?.code;
  useEffect(() => {
    setEditingSection((editing) => (editing && editing !== currentCode ? null : editing));
  }, [currentCode]);

  const validateSection = async (section: FormSection) => {
    const fields = sectionFieldPaths(section, getValues());
    const valid = fields.length ? await trigger(fields) : true;
    syncNomineeShareError(section, registry, getValues(), { getFieldState, setError, clearErrors });
    return valid;
  };

  const validateThrough = async (to: number) => {
    if (readOnly) return true;
    for (let i = 0; i < to; i++) {
      const section = sections[i];
      let fieldsAreValid = true;
      if (validateOnNext) {
        fieldsAreValid = await validateSection(section);
      } else {
        const erroredFields = sectionFieldPaths(section, getValues()).filter((path) => getFieldState(path).error);
        if (erroredFields.length) await trigger(erroredFields);
      }
      const sectionError = getFieldState(`${section.code}.root` as Path<FormValues>).error;
      if (validateOnNext && (!fieldsAreValid || sectionError)) {
        if (i === index) focusFirstInvalid(panel.current);
        else {
          pendingFocus.current = 'invalid';
          setOwn(section.code);
          props.onStepChange?.(section.code);
        }
        return false;
      }
    }
    return true;
  };

  useEffect(() => {
    if (!pendingFocus.current) return;
    const el = panel.current;
    pendingFocus.current === 'invalid' ? focusFirstInvalid(el) : el?.querySelector<HTMLElement>('h2[tabindex]')?.focus({ preventScroll: true });
    pendingFocus.current = null;
    el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [index]);

  const go = async (to: number, focus: 'invalid' | 'heading' = 'heading') => {
    if (moving || (canEditSections && editingSection)) return;
    const target = sections[to];
    if (!target || target.code === current?.code) {
      if (focus === 'invalid') focusFirstInvalid(panel.current);
      return;
    }
    setMoving(true);
    try {
      const forward = to > index;
      if (forward) {
        if (!sectionEditMode && !(await validateThrough(to))) return;
        for (let i = index; i < to; i++) {
          const section = sections[i];
          if ((await onSectionLeave?.(section.code)) === false) {
            if (i !== index) {
              pendingFocus.current = 'heading';
              setOwn(section.code);
              props.onStepChange?.(section.code);
            }
            return;
          }
        }
      } else if (current) void onSectionLeave?.(current.code);
      pendingFocus.current = focus;
      setOwn(target.code);
      props.onStepChange?.(target.code);
    } finally {
      setMoving(false);
    }
  };

  const next = async () => {
    if (!current || moving || (canEditSections && editingSection)) return;
    if (index < sections.length - 1) {
      await go(index + 1);
      return;
    }
    setMoving(true);
    try {
      if (!sectionEditMode && !(await validateThrough(sections.length))) return;
      if ((await onSectionLeave?.(current.code)) === false) return;
      onFinish?.();
    } finally {
      setMoving(false);
    }
  };

  const saveSection = async (section: FormSection) => {
    if (!canEditSections || moving || editingSection !== section.code) return;
    setMoving(true);
    try {
      if (validateOnNext) {
        const valid = await validateSection(section);
        const sectionError = getFieldState(`${section.code}.root` as Path<FormValues>).error;
        if (!valid || sectionError) {
          focusFirstInvalid(panel.current);
          return;
        }
      }

      if ((await onSectionLeave?.(section.code)) === false) return;
      setEditingSection(null);
    } finally {
      setMoving(false);
    }
  };

  const last = index === sections.length - 1;

  if (!current) return <p className="text-sm text-muted">This form has nothing to fill in.</p>;

  return (
    <div className="flex flex-col">
      <div className="mb-5 rounded-xl border border-line bg-canvas px-4 py-3 md:px-5 lg:hidden">
        <p className="mb-3 min-w-0 truncate text-xs font-medium text-muted">
          Step {index + 1} of {sections.length} <span className="px-1">·</span>
          <span className="font-semibold text-ink">{current.label}</span>
        </p>
        <ProgressBar value={index} max={sections.length} label="Form progress" />
      </div>
      <div className="lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-5">
        <nav aria-label="Form sections" className="hidden lg:block">
          <div className="sticky top-6">
            <ul className="flex flex-col gap-2">
              {sections.map((section, i) => {
                const count = countErrors(errors[section.code]);
                const selected = i === index;
                return (
                  <li key={section.code}>
                    <button
                      type="button"
                      onClick={() => void go(i)}
                      disabled={moving || (canEditSections && !!editingSection)}
                      aria-current={selected ? 'step' : undefined}
                      className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        selected ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-canvas text-ink hover:border-brand/50 hover:bg-rail'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        {i < index && count === 0 ? (
                          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-stage-done text-white">
                            <Check className="size-3.5" aria-hidden />
                          </span>
                        ) : <span className={`grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold ${selected ? 'border-brand-ink bg-brand-ink text-brand' : 'border-line text-muted'}`}>{i + 1}</span>}
                        <span className={`truncate text-sm font-semibold ${selected ? 'text-brand-ink' : ''}`}>{section.label}</span>
                      </span>
                      {count > 0 && (
                        <span
                          className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[11px] font-bold tabular-nums ${
                            selected ? 'bg-brand-ink text-brand' : 'bg-danger text-white'
                          }`}
                          aria-label={`${count} ${count === 1 ? 'error' : 'errors'}`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>
        <div className="min-w-0">
          {/* Keep section fields mounted so values and validation errors persist while navigating. */}
          <div ref={panel} className="scroll-mt-4">
            {sections.map((s) => (
              <div key={s.code} hidden={s.code !== current.code}>
                <Section
                  id={sectionDomId(s.code)}
                  title={s.label}
                  description={sectionHint(s)}
                  stacked
                  aside={
                    <div className="flex items-center gap-2">
                      <ErrorBadge count={countErrors(errors[s.code])} />
                      {canEditSections && (
                        editingSection === s.code ? (
                          <Button size="md" onClick={() => void saveSection(s)} loading={moving}>
                            Save section
                          </Button>
                        ) : (
                          <Button variant="ghost" size="md" onClick={() => setEditingSection(s.code)} disabled={moving || !!editingSection}>
                            Edit
                          </Button>
                        )
                      )}
                    </div>
                  }
                >
                  <RegistryContext.Provider
                    value={{
                      ...registry,
                      readOnly: readOnly || (canEditSections && editingSection !== s.code),
                    }}
                  >
                    <SectionBody section={s} columns={3} />
                  </RegistryContext.Provider>
                  {s.code === current.code && (
                    <div className="hidden justify-center border-t border-line pt-5 lg:flex">
                      <Button size="lg" onClick={next} loading={moving || (last && finishing)} disabled={!!editingSection}>
                        {last ? finishLabel : 'Save & Proceed'}
                      </Button>
                    </div>
                  )}
                </Section>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className={`sticky z-10 -mx-4 mt-4 flex items-center gap-3 border-t border-line bg-canvas/95 px-4 py-3 backdrop-blur md:mx-0 md:px-0 md:pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:hidden ${footerClassName}`}>
        <Button variant="secondary" size="lg" onClick={() => void go(index - 1)} disabled={index === 0 || moving || !!editingSection} aria-label="Previous section" className="shrink-0">
          <ArrowLeft className="size-4" />
          <span className="hidden sm:inline">Back</span>
        </Button>
        <div className="min-w-0 flex-1">{status}</div>
        <Button size="lg" onClick={next} loading={moving || (last && finishing)} disabled={!!editingSection} className="shrink-0">
          <span className="md:hidden">{last ? finishLabel : 'Next'}</span>
          <span className="hidden md:inline">{last ? finishLabel.split(/\s+/)[0] : 'Next'}</span>
          {!last && <ArrowRight className="size-4" />}
        </Button>
      </div>
    </div>
  );
}
