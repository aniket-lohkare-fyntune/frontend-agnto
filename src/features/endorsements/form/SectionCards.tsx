import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { ChevronDown, Lock, Plus, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FormProvider, useForm, useWatch, type Path } from 'react-hook-form';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { Field } from '../../../ui/Field';
import { TextInput } from '../../../ui/TextInput';
import { fetchOptions, uploadDocument } from '../../forms/api';
import { RegistryContext, type RegistryState } from '../../forms/context';
import { RegistryField } from '../../forms/RegistryField';
import type { FieldValue, FormDefinition, FormSection, FormValues, SectionValues } from '../../forms/types';
import { fieldPath, fieldVisible, itemTitle, sectionVisible } from '../../forms/values';
import { caseFormValues } from '../../cases/progress';
import { displayValue, sameValue } from '../../policies/correctionValues';
import type { PolicyDetail } from '../../policies/types';
import { isDraftId, itemLock, lockOnItem, rowLock, sectionProblems } from '../model';
import { changeCount, newDraftItem, overlayLines, savedPanEcho, sectionBody, takenRefs, type Removed } from '../sectionDiff';
import { LIVES, LOCATIONS, NO_LIVES, TRIP_EXTENSION, WORKER_GROUP, periodForTrip, livesCounts, locationSection, multipleLocations, savedLives, workerGroupTitle, type LivesInput, type LivesResult } from '../lobCards';
import type { EndorsementFormView, EndorsementLine, EndorsementView, FormLock, SectionRule } from '../types';
import { CardFooter, scrollToFirstError, useCardContext, useCardHandle, useCardSaver } from './CardShell';

type Context = Record<string, string | boolean | null | undefined>;

interface Props {
  def: FormDefinition;
  formView: EndorsementFormView;
  policy: PolicyDetail;
  endorsement: EndorsementView;
  /** Sections the chosen reasons point to open by default. */
  suggested: Set<string>;
  /** The only sections shown until "Show all sections" (with those the draft already changes); undefined shows every one. */
  focus?: Set<string>;
}

/**
 * One card per section the endorsement may change. They share one form holding the policy's current values with the
 * draft's saved changes on top, so a field that shows in two sections (or a visibleWhen) reads the same state.
 */
export function SectionCards({ def, formView, policy, endorsement, suggested, focus }: Props) {
  const original = useMemo(() => caseFormValues(def, policy.sections), [def, policy.sections]);
  const start = useMemo(() => overlayLines(def, original, endorsement.lines), []); // eslint-disable-line react-hooks/exhaustive-deps
  const form = useForm<FormValues>({ defaultValues: start.values, mode: 'onBlur' });
  const [removed, setRemoved] = useState<Removed>(start.removed);
  const context: Context = policy.context;
  const latest = useMemo(() => ({ current: { action: 'SAVE' as const, context } }), [context]);
  const registry = useMemo<RegistryState>(
    () => ({ def, action: 'SAVE', latest, context, fetchOptions, uploadFile: uploadDocument, readOnly: false }),
    [def, latest, context],
  );
  const rules = new Map(formView.sections.map((r) => [r.code, r]));
  // Members this endorsement removes (any section): their nominees go with them.
  const goneParents = useMemo(() => new Set(Object.values(removed).flat()), [removed]);
  const sections = def.sections.filter((s) => s.fields.some((f) => f.editable) || rules.get(s.code)?.canAdd || rules.get(s.code)?.canRemove);
  // Stored items as the policy names them (a property location by occupancy and pincode, the proposer's when shared).
  const titles = useMemo(() => new Map(policy.insured.filter((i) => i.title).map((i) => [i.id, i.title as string])), [policy.insured]);
  // The section of the locations (property, jeweller's block): adding a second one makes a single-location policy a multiple one.
  const locations = locationSection(policy.lob);
  // A section once shown stays shown (and mounted, as hidden ones are), so its unsaved edits are never out of sight.
  const [all, setAll] = useState(false);
  const shownOnce = useRef(new Set<string>());
  const inFocus = (code: string) => !focus || focus.has(code) || endorsement.lines.some((l) => l.sectionCode === code) || shownOnce.current.has(code);
  const showAll = all || !sections.some((s) => inFocus(s.code));
  const shown = (code: string) => showAll || inFocus(code);
  for (const s of sections) if (shown(s.code)) shownOnce.current.add(s.code);
  const hiddenCount = sections.filter((s) => !shown(s.code)).length;
  if (!sections.length) return null;
  return (
    <FormProvider {...form}>
      <RegistryContext.Provider value={registry}>
        <div id="card-changes" className="flex scroll-mt-4 flex-col gap-3">
          <div>
            <h2 className="text-lg font-semibold">What changes</h2>
            <p className="text-sm text-muted">
              Enter the new values exactly as the insurer's letter shows them. Changed values turn green.{hiddenCount > 0 && ' Showing the sections for the chosen reasons.'}
            </p>
          </div>
          {sections.map((s) => (
            <div key={s.code} className="contents" hidden={!shown(s.code)}>
              <SectionCard
                section={s}
                def={def}
                original={original}
                form={form}
                removed={removed[s.code] ?? []}
                goneParents={goneParents}
                setRemoved={(ids) => setRemoved((r) => ({ ...r, [s.code]: ids }))}
                rule={rules.get(s.code)}
                locks={formView.locks}
                lines={endorsement.lines}
                context={context}
                titles={titles}
                locations={locations}
                open={suggested.has(s.code) || endorsement.lines.some((l) => l.sectionCode === s.code)}
              />
            </div>
          ))}
          {hiddenCount > 0 && (
            <button type="button" className="self-start px-2 py-2 text-sm font-medium text-brand hover:underline" onClick={() => setAll(true)}>
              Show all sections
            </button>
          )}
        </div>
      </RegistryContext.Provider>
    </FormProvider>
  );
}

interface CardProps {
  section: FormSection;
  def: FormDefinition;
  original: FormValues;
  form: ReturnType<typeof useForm<FormValues>>;
  removed: string[];
  goneParents: ReadonlySet<string>;
  setRemoved: (ids: string[]) => void;
  rule?: SectionRule;
  locks: FormLock[];
  lines: EndorsementLine[];
  context: Context;
  titles: ReadonlyMap<string, string>;
  /** The LOB's locations section, if its policies have locations. */
  locations?: string;
  open: boolean;
}

function SectionCard({ section, def, original, form, removed, goneParents, setRemoved, rule, locks, lines: liveLines, context, titles, locations, open }: CardProps) {
  const { endorsement, saveFirst } = useCardContext();
  // The saved lines the form was seeded from: what the card compares with, until the cards are rebuilt.
  const lines = useRef(liveLines).current;
  const toggle = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    // A section the saved reasons newly point to opens without being rebuilt.
    if (open && !wasOpen.current && toggle.current?.getAttribute('aria-expanded') === 'false') toggle.current.click();
    wasOpen.current = open;
  }, [open]);
  const saver = useCardSaver();
  const all = useWatch({ control: form.control }) as FormValues;
  const now = all[section.code] as SectionValues | undefined;
  const removedSet = useMemo(() => new Set(removed), [removed]);
  // Group health: the lives counts change by additions and deletions (kept on the lines), never typed as totals.
  const livesCard = section.code === LIVES.section && section.fields.some((f) => f.key === LIVES.employees && f.editable);
  const was = original[section.code]?.values;
  const [lives, setLives] = useState<LivesInput>(() => (livesCard ? savedLives(lines, { employees: was?.[LIVES.employees], dependants: was?.[LIVES.dependants] }) : NO_LIVES));
  const livesNow: LivesResult | undefined = livesCard ? livesCounts({ employees: was?.[LIVES.employees], dependants: was?.[LIVES.dependants] }, lives) : undefined;
  const withLives = (b: ReturnType<typeof sectionBody>) => (livesNow?.body ? { ...b, lives: livesNow.body } : b);
  const body = withLives(sectionBody(section, now, original[section.code], removedSet, locks, lines, goneParents));
  const json = JSON.stringify(body);
  const [baseline, setBaseline] = useState(() => JSON.stringify(withLives(sectionBody(section, form.getValues()[section.code], original[section.code], removedSet, locks, lines, goneParents))));
  const livesKey = JSON.stringify(livesNow ? [livesNow.employees, livesNow.dependants, Object.keys(livesNow.errors).length] : null);
  useEffect(() => {
    // The counts follow the additions and deletions (the policy's own while any number is wrong).
    if (!livesNow) return;
    const ok = !Object.keys(livesNow.errors).length && livesNow.body;
    const put = (key: string, value: FieldValue | undefined) => {
      if (section.fields.some((f) => f.key === key)) form.setValue(`${section.code}.values.${key}` as Path<FormValues>, (value ?? null) as never, { shouldDirty: true });
    };
    put(LIVES.employees, ok ? String(livesNow.employees) : was?.[LIVES.employees]);
    put(LIVES.dependants, ok ? String(livesNow.dependants) : was?.[LIVES.dependants]);
    put(LIVES.total, ok ? String(livesNow.total) : was?.[LIVES.total]);
  }, [livesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Travel: the cover period moves with the trip's dates (Policy card): an extension moves the cover end, a postponed
  // or brought-forward trip the whole period.
  const policyFields = def.sections.find((x) => x.code === TRIP_EXTENSION.policy)?.fields ?? [];
  const editableCover = {
    start: !!policyFields.find((f) => f.key === TRIP_EXTENSION.coverStartKey)?.editable,
    end: !!policyFields.find((f) => f.key === TRIP_EXTENSION.coverEndKey)?.editable,
  };
  const tripCard = section.code === TRIP_EXTENSION.trip && (editableCover.start || editableCover.end);
  const departsOn = now?.values?.[TRIP_EXTENSION.departureKey];
  const returnOn = now?.values?.[TRIP_EXTENSION.returnKey];
  useEffect(() => {
    if (!tripCard) return;
    const next = periodForTrip(form.getValues(), original, editableCover);
    const put = (key: string, value: string | undefined) => {
      if (value) form.setValue(`${TRIP_EXTENSION.policy}.values.${key}` as Path<FormValues>, value as never, { shouldDirty: true });
    };
    put(TRIP_EXTENSION.coverStartKey, next.coverStartsOn);
    put(TRIP_EXTENSION.coverEndKey, next.coverEndsOn);
  }, [tripCard, departsOn, returnOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const policyNow = all[TRIP_EXTENSION.policy]?.values;
  const policyWas = original[TRIP_EXTENSION.policy]?.values;
  const periodMoved = tripCard && [TRIP_EXTENSION.coverStartKey, TRIP_EXTENSION.coverEndKey]
    .some((key) => !!policyNow?.[key] && policyNow[key] !== policyWas?.[key]);
  const [localSummary, setLocalSummary] = useState<string>();
  const root = useRef<HTMLDivElement>(null);
  const changed = changeCount(body);
  const dirty = () => json !== baseline;
  const visible = sectionVisible(def, all, section, context);
  const items = now?.items ?? [];

  const save = async () => {
    setLocalSummary(undefined);
    if (livesNow && Object.keys(livesNow.errors).length) {
      setLocalSummary('Fix the lives added or deleted first.');
      return false;
    }
    // A location added to a single-location policy needs "Locations covered" saved as Multiple first.
    if (switchedToMultiple && !(await saveFirst(`section-${LOCATIONS.section}`))) {
      setLocalSummary(`Save the ${def.sections.find((x) => x.code === LOCATIONS.section)?.label ?? 'Policy'} card first.`);
      return false;
    }
    // The trip's dates are checked against the cover period this endorsement saved: whatever the Policy card holds
    // unsaved (moved either way, by this card or by hand) is saved first.
    if (tripCard && !(await saveFirst(`section-${TRIP_EXTENSION.policy}`))) {
      setLocalSummary(`Save the ${def.sections.find((x) => x.code === TRIP_EXTENSION.policy)?.label ?? 'Policy'} card first.`);
      return false;
    }
    const paths: string[] = [];
    (section.repeatable ? items.map((_, i) => i) : [undefined]).forEach((i) => {
      for (const f of section.fields) if (f.editable) paths.push(fieldPath(section.code, f.key, i));
    });
    if (!(await form.trigger(paths as Path<FormValues>[]))) {
      setLocalSummary('Fix the highlighted fields first.');
      setTimeout(() => scrollToFirstError(root.current ?? document), 0);
      return false;
    }
    const sent = JSON.stringify(body);
    const ok = await saver.run((version) => ({ version, card: 'SECTION', ...body }));
    if (ok) setBaseline(sent);
    return ok;
  };
  useCardHandle(`section-${section.code}`, { dirty, save, showProblem: saver.setProblem });

  // Server messages go on their fields and items; those that name the whole section go in the card footer.
  const problem = saver.problem;
  const placed = useMemo(() => sectionProblems(problem?.fields ?? {}, section.code, items), [problem, section.code, items]);
  useEffect(() => {
    if (!problem) return;
    for (const [path, message] of Object.entries(placed.fields)) form.setError(path as Path<FormValues>, { type: 'server', message });
    setTimeout(() => scrollToFirstError(root.current ?? document), 0);
    // Only a new problem is applied.
  }, [problem]); // eslint-disable-line react-hooks/exhaustive-deps
  const rootMessages = placed.section;

  if (!visible) return null;
  const summary = localSummary ?? (saver.problem ? (rootMessages[0] ?? saver.problem.summary) : undefined);
  const editedNow = endorsement.status === 'DRAFT' || endorsement.status === 'WITH_INSURER';

  const remove = (id: string) => setRemoved([...removed, id]);
  const undo = (id: string) => setRemoved(removed.filter((x) => x !== id));
  const discard = (index: number) => {
    form.setValue(`${section.code}.items` as Path<FormValues>, items.filter((_, i) => i !== index) as never, { shouldDirty: true });
    // Back to one location: a switch to Multiple this endorsement made goes back to Single.
    if (switchedToMultiple && items.filter((it, i) => i !== index && !removedSet.has(it.id ?? '')).length <= 1) {
      form.setValue(`${LOCATIONS.section}.values.${LOCATIONS.key}` as Path<FormValues>, (original[LOCATIONS.section]?.values?.[LOCATIONS.key] ?? null) as never, { shouldDirty: true });
    }
  };
  const add = () => {
    form.setValue(`${section.code}.items` as Path<FormValues>, [...items, newDraftItem(section, takenRefs(form.getValues(), lines))] as never, { shouldDirty: true });
    if (!locations || section.code !== locations) return;
    // A second location makes a single-location policy a multiple-location one, in the same endorsement.
    const option = def.sections.find((x) => x.code === LOCATIONS.section)?.fields.find((f) => f.key === LOCATIONS.key)?.options?.inline?.find((o) => o.value === LOCATIONS.multiple);
    const multiple = multipleLocations(form.getValues(), items.filter((i) => !removedSet.has(i.id ?? '')).length + 1, option?.label);
    if (multiple) form.setValue(`${LOCATIONS.section}.values.${LOCATIONS.key}` as Path<FormValues>, multiple as never, { shouldDirty: true });
  };
  const policyValues = all[LOCATIONS.section]?.values;
  const switchedToMultiple = !!locations && section.code === locations && (original[LOCATIONS.section]?.values?.[LOCATIONS.key] as { id?: string } | undefined)?.id === LOCATIONS.single
    && (policyValues?.[LOCATIONS.key] as { id?: string } | undefined)?.id === LOCATIONS.multiple;
  const storedIds = new Set((original[section.code]?.items ?? []).map((i) => i.id));
  const endedTargets = section.repeatable ? lines.filter((l) => l.sectionCode === section.code && (l.insuredItemId ?? l.nomineeId) && !storedIds.has(l.insuredItemId ?? l.nomineeId)).length : 0;
  const canAddMore = !!rule?.canAdd && (section.maxItems == null || items.filter((i) => !removedSet.has(i.id ?? '')).length < section.maxItems);

  return (
    <Disclosure as="section" className="group rounded-2xl border border-line" defaultOpen={open}>
      <DisclosureButton ref={toggle} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left font-semibold outline-none data-focus:bg-rail">
        <span className="flex flex-wrap items-center gap-2">
          {section.label}
          {changed > 0 && <Badge tone="success">{changed} changed</Badge>}
          {saver.saved && !dirty() && <Badge>Saved</Badge>}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-data-open:rotate-180" aria-hidden />
      </DisclosureButton>
      <DisclosurePanel className="flex flex-col gap-5 border-t border-line px-4 py-4">
        <div ref={root} id={`card-section-${section.code}`} className="flex flex-col gap-5">
          {endedTargets > 0 && <Alert tone="info">{endedTargets === 1 ? 'A saved change targets' : `${endedTargets} saved changes target`} a member that is no longer on the policy. This change will be dropped when you save.</Alert>}
          {section.repeatable ? (
            <>
              {items.map((item, i) => {
                const isNew = isDraftId(item.id);
                const gone = !!item.id && removedSet.has(item.id);
                // A nominee of a member this endorsement removes goes with them: shown, not editable.
                const withParent = !isNew && !gone && !!item.insuredItemId && goneParents.has(item.insuredItemId);
                const was = original[section.code]?.items?.find((o) => o.id === item.id);
                const locked = isNew ? undefined : itemLock(locks, section.code, item.id);
                const anyLock = isNew ? undefined : lockOnItem(locks, item.id);
                const itemErrors = placed.items[item.id ?? ''] ?? [];
                return (
                  <div key={item.id ?? i} className={`flex flex-col gap-3 rounded-xl border p-3 ${gone ? 'border-danger/40 bg-danger-soft/40' : 'border-line'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className={`text-sm font-semibold ${gone ? 'text-muted line-through' : ''}`}>
                        {(section.code === WORKER_GROUP.section && workerGroupTitle(item.values)) || (!isNew && item.id && titles.get(item.id)) || itemTitle(section, item, i)} {isNew && <Badge tone="success">New</Badge>} {gone && <Badge tone="danger">Will be removed</Badge>}
                      </h4>
                      {editedNow && !locked && !withParent && (isNew ? (
                        <Button variant="ghost" onClick={() => discard(i)}><Trash2 className="size-4" aria-hidden /> Discard</Button>
                      ) : gone ? (
                        <Button variant="ghost" onClick={() => undo(item.id as string)}><Undo2 className="size-4" aria-hidden /> Keep</Button>
                      ) : rule?.canRemove && !anyLock ? (
                        <Button variant="ghost" onClick={() => remove(item.id as string)}><Trash2 className="size-4" aria-hidden /> Remove</Button>
                      ) : null)}
                    </div>
                    {locked && <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden /> Being removed in another endorsement: {locked.reason}</p>}
                    {anyLock && !locked && <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden /> It cannot be removed while another endorsement is changing it: {anyLock.reason}</p>}
                    {withParent && <p className="rounded-lg bg-rail px-3 py-2 text-sm text-muted">This nominee goes with the member being removed.</p>}
                    {itemErrors.map((m, k) => <p key={k} role="alert" className="text-[13px] text-danger">{m}</p>)}
                    {!gone && !locked && !withParent && <FieldRows section={section} def={def} all={all} was={was?.values} index={i} itemId={isNew ? undefined : item.id} isNew={isNew} locks={locks} lines={lines} context={context} form={form} />}
                  </div>
                );
              })}
              {!items.length && <p className="text-sm text-muted">Nothing recorded here yet.</p>}
              {switchedToMultiple && <Alert tone="info">This policy covered a single location. Locations covered changes to multiple locations in this endorsement.</Alert>}
              {canAddMore && editedNow && (
                <Button variant="secondary" className="self-start" onClick={add}><Plus className="size-4" aria-hidden /> Add {section.itemLabel ?? 'item'}</Button>
              )}
            </>
          ) : livesNow ? (
            <LivesRows lives={lives} setLives={setLives} result={livesNow} was={was} />
          ) : (
            <>
              <FieldRows section={section} def={def} all={all} was={original[section.code]?.values} locks={locks} lines={lines} context={context} form={form} />
              {periodMoved && (
                <Alert tone="info">The cover period changes from {displayValue(policyWas?.[TRIP_EXTENSION.coverStartKey])} – {displayValue(policyWas?.[TRIP_EXTENSION.coverEndKey])} to {displayValue(policyNow?.[TRIP_EXTENSION.coverStartKey])} – {displayValue(policyNow?.[TRIP_EXTENSION.coverEndKey])} in this endorsement (Policy card), so the trip stays within the cover.</Alert>
              )}
            </>
          )}
        </div>
        <CardFooter onSave={() => void save()} saving={saver.saving} summary={summary} disabled={!editedNow} />
      </DisclosurePanel>
    </Disclosure>
  );
}

interface RowsProps {
  section: FormSection;
  def: FormDefinition;
  all: FormValues;
  was?: Record<string, FieldValue>;
  index?: number;
  itemId?: string;
  isNew?: boolean;
  locks: FormLock[];
  lines: EndorsementLine[];
  context: Context;
  form: ReturnType<typeof useForm<FormValues>>;
}

/** Each endorsable field with what the policy holds beside it; read-only ones fold into "Other details". */
function FieldRows({ section, def, all, was, index, itemId, isNew, locks, lines, context, form }: RowsProps) {
  const scope = index === undefined ? all[section.code]?.values : all[section.code]?.items?.[index]?.values;
  const shown = section.fields.filter((f) => fieldVisible(def, all, section, f, index, context));
  const editable = shown.filter((f) => f.editable);
  const readOnly = shown.filter((f) => !f.editable);
  const lockOf = (key: string) => rowLock(locks, section.code, key, { repeatable: !!section.repeatable, itemId, isNew });
  const lineOf = (key: string) => (isNew ? undefined : lines.find((l) => l.sectionCode === section.code && l.fieldKey === key && (!itemId || (l.insuredItemId ?? l.nomineeId) === itemId)));
  return (
    <div className="flex flex-col gap-3">
      {editable.length > 0 && !isNew && (
        <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 text-[13px] font-medium text-muted md:grid"><span>Current</span><span>New</span></div>
      )}
      <div className="flex flex-col divide-y divide-line">
        {editable.map((f) => {
          const lock = lockOf(f.key);
          const line = lineOf(f.key);
          const changed = !isNew && (!sameValue(f, was?.[f.key], scope?.[f.key]) || savedPanEcho(lines, section, f.key, itemId, scope?.[f.key]));
          return (
            <div key={f.key} className={`grid gap-1.5 py-3 first:pt-0 ${isNew ? '' : 'md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-4'}`}>
              {!isNew && (
                <div className="min-w-0 md:pt-9">
                  <p className="text-[13px] text-muted md:sr-only">Current</p>
                  <p className="break-words text-[15px]">{displayValue(was?.[f.key])}</p>
                </div>
              )}
              <div className="grid gap-1.5">
                {lock ? (
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-medium">{f.label}</p>
                    <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden /> Being changed in another endorsement: {lock.reason}</p>
                  </div>
                ) : (
                  <div className={changed ? 'rounded-lg bg-stage-done-soft p-2 ring-1 ring-stage-done' : ''}>
                    <RegistryField section={section} field={f} index={index} />
                  </div>
                )}
                {line?.changedSinceDraft && (
                  <p className="text-[13px] text-warn">Current value changed since draft: it was {displayValue(line.oldValue)}, now {displayValue(line.currentValue)}. Check the letter.</p>
                )}
                {line?.notEndorsableAnyMore && (
                  <Alert>
                    <span className="flex flex-wrap items-center gap-2">No longer endorsable. Remove this change.
                      <Button variant="secondary" onClick={() => form.setValue(fieldPath(section.code, f.key, index) as Path<FormValues>, (was?.[f.key] ?? null) as never, { shouldDirty: true })}>Remove change</Button>
                    </span>
                  </Alert>
                )}
              </div>
            </div>
          );
        })}
        {!editable.length && <p className="text-sm text-muted">Nothing here can be changed by an endorsement.</p>}
      </div>
      {readOnly.length > 0 && (
        <Disclosure as="div" className="group rounded-xl bg-rail/60">
          <DisclosureButton className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-sm font-medium outline-none data-focus:bg-rail">
            Other details ({readOnly.length})
            <ChevronDown className="size-4 text-muted transition-transform group-data-open:rotate-180" aria-hidden />
          </DisclosureButton>
          <DisclosurePanel className="grid gap-x-6 gap-y-2 px-3 pb-3 md:grid-cols-2">
            {readOnly.map((f) => (
              <div key={f.key} className="min-w-0">
                <p className="text-[13px] text-muted">{f.label}</p>
                <p className="break-words text-[15px]">{displayValue(was?.[f.key] ?? scope?.[f.key])}</p>
              </div>
            ))}
          </DisclosurePanel>
        </Disclosure>
      )}
    </div>
  );
}

const LIVES_ROWS: { label: string; current: string; added?: keyof LivesInput; deleted?: keyof LivesInput; next: 'employees' | 'dependants' | 'total' }[] = [
  { label: 'Employees', current: LIVES.employees, added: 'employeesAdded', deleted: 'employeesDeleted', next: 'employees' },
  { label: 'Dependants', current: LIVES.dependants, added: 'dependantsAdded', deleted: 'dependantsDeleted', next: 'dependants' },
  { label: 'Total lives', current: LIVES.total, next: 'total' },
];

/** The group health lives card: the policy's counts, the lives added and deleted, and the counts that follow. */
function LivesRows({ lives, setLives, result, was }: { lives: LivesInput; setLives: (l: LivesInput) => void; result: LivesResult; was?: Record<string, FieldValue> }) {
  const number = (key: keyof LivesInput, label: string) => (
    <Field label={label} htmlFor={`lives-${key}`} error={result.errors[key]}>
      <TextInput
        id={`lives-${key}`}
        inputMode="numeric"
        placeholder="0"
        value={lives[key]}
        invalid={!!result.errors[key]}
        onChange={(e) => setLives({ ...lives, [key]: e.target.value.replace(/[^0-9]/g, '') })}
      />
    </Field>
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">Enter the lives the insurer's letter adds and deletes. The new counts are worked out for you.</p>
      {LIVES_ROWS.map((row) => (
        <div key={row.label} className="grid gap-3 rounded-xl border border-line p-3 md:grid-cols-4 md:items-end">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{row.label}</p>
            <p className="text-[13px] text-muted">Current {displayValue(was?.[row.current])}</p>
          </div>
          {row.added ? number(row.added, 'Added') : <span className="hidden md:block" />}
          {row.deleted ? number(row.deleted, 'Deleted') : <span className="hidden md:block" />}
          <div className="min-w-0 md:pb-3">
            <p className="text-[13px] text-muted">New</p>
            <p className={`text-[15px] font-semibold ${result[row.next] < 0 ? 'text-danger' : ''}`}>{result[row.next]}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
