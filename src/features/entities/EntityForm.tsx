import { Description, Label, Radio, RadioGroup } from '@headlessui/react';
import { Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useBeforeUnload, useBlocker, useNavigate } from 'react-router';
import { useController, useForm, useWatch, type Control, type UseFormReturn } from 'react-hook-form';
import { useAuth, useMe } from '../../lib/auth';
import { problemMessage } from '../../lib/api';
import { INSURER_CATEGORY, PRINCIPAL_TYPE, PRINCIPALS_FOR, principalOfTenant, type EntityType, type InsurerCategory, type PrincipalType } from '../../lib/enums';
import { compact } from '../../lib/format';
import { applyProblem } from '../../lib/problem';
import { Alert } from '../../ui/Alert';
import { ChipGroup } from '../../ui/ChipGroup';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/SelectField';
import { Spinner } from '../../ui/Spinner';
import { TextInput, controlClass } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { Button, ButtonLink } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { SetupSection } from '../setup/SetupLayout';
import { useInsurers, type Insurer } from '../platform/api';
import { normaliseLicence, useCreateEntity, useLicence, usePrincipals, type NewEntity, type NewParty } from './api';
import { ENTITY_ABOUT, appointmentCodeLabel, insurerNames, insurerRule, needsContact, needsLicence, perCategory } from './appointment';
import { AppointmentSlots, filledSlots, slotsValid, type Slots } from './AppointmentSlots';

interface Person {
  firstName: string;
  lastName: string;
  mobile: string;
  email: string;
}

interface Values {
  type: EntityType;
  principalType: PrincipalType;
  /** Insurer principal: one appointing insurer per category. */
  slots: Slots;
  /** 'SELF' (this organisation), 'NEW', or an existing principal's party id. */
  principalPick: string;
  principal: { legalName: string; email: string; mobile: string };
  licenceNumber: string;
  licensee: Person;
  contact: Person;
  insurerIds: string[];
  name: string;
  appointmentCode: string;
}

const MOBILE = { value: /^[6-9]\d{9}$/, message: 'Enter a valid 10-digit mobile' };
const EMAIL = { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' };
const CODE = { value: /^[A-Za-z0-9][A-Za-z0-9_/-]*$/, message: 'Letters, digits, -, _ and / only' };

const person = (p: Person): NewParty => compact({ type: 'PERSON' as const, firstName: p.firstName.trim(), lastName: p.lastName?.trim(), mobile: p.mobile, email: p.email?.trim() });

/** Waits for typing to pause before looking a value up. */
function useDebounced(value: string, ms = 400) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/**
 * Records an agency, POS or partner. For a licensed entity the licence comes first: a licence on file brings its
 * licensee, and can be reused for another entity.
 * Insurers are picked in one pass, one per category. The appointment is read back as a sentence as you go.
 */
export function EntityForm() {
  const me = useMe();
  const { reload } = useAuth();
  const navigate = useNavigate();
  const [initialSetup] = useState(me.businessEntitySetupRequired);
  const toast = useToast();
  const create = useCreateEntity();
  const insurers = useInsurers('ACTIVE');
  const [banner, setBanner] = useState<string>();
  const [saved, setSaved] = useState(false);
  const savedRef = useRef(false);
  const savingRef = useRef(false);
  const [continuing, setContinuing] = useState(false);
  const [continuationError, setContinuationError] = useState<string>();
  const self = principalOfTenant(me.tenantType);

  const form = useForm<Values>({
    defaultValues: { type: 'AGENCY', principalType: 'INSURER', slots: {}, principalPick: '', insurerIds: [] },
  });
  const { control, register, handleSubmit, setError, clearErrors, setValue, formState } = form;
  const { errors, isDirty, isSubmitting } = formState;
  const blocker = useBlocker(() => (isDirty || savingRef.current) && !savedRef.current);
  useBeforeUnload(useCallback((event) => {
    if ((isDirty || savingRef.current) && !savedRef.current) {
      event.preventDefault();
      event.returnValue = '';
    }
  }, [isDirty]));
  const v = useWatch({ control }) as Values;
  const rule = insurerRule(v.type, v.principalType);
  const byInsurers = v.principalType === 'INSURER';
  const principals = usePrincipals(byInsurers ? undefined : v.principalType);

  const licenceNumber = useDebounced(needsLicence(v.type) ? (v.licenceNumber ?? '') : '');
  const licence = useLicence(licenceNumber);
  // Only trust the lookup once it matches what is typed now, so a quick submit never skips the licensee.
  const found = licence.data && licence.data.licenceNumber === normaliseLicence(v.licenceNumber) ? licence.data : undefined;
  const licenceKnown = !!found;

  // Auto-populate licensee details when an existing licence is found (extracts firstName/lastName from displayName if needed)
  useEffect(() => {
    if (found?.licensee) {
      const licensee = found.licensee as {
        displayName?: string;
        email?: string;
        mobile?: string;
        firstName?: string;
        lastName?: string;
      };

      const nameParts = (licensee.displayName || '').trim().split(/\s+/);
      const firstName = licensee.firstName || nameParts[0] || '';
      const lastName = licensee.lastName || nameParts.slice(1).join(' ') || '';

      setValue('licensee.firstName', firstName, { shouldValidate: true, shouldDirty: true });
      setValue('licensee.lastName', lastName, { shouldValidate: true, shouldDirty: true });

      if (licensee.email) {
        setValue('licensee.email', licensee.email, { shouldValidate: true, shouldDirty: true });
      }
      if (licensee.mobile) {
        setValue('licensee.mobile', licensee.mobile, { shouldValidate: true, shouldDirty: true });
      }
    }
  }, [found, setValue]);

  // Keep the principal valid for the chosen type; prefer this organisation when it can be the principal.
  useEffect(() => {
    const allowed = PRINCIPALS_FOR[v.type];
    if (!allowed.includes(v.principalType)) setValue('principalType', self && allowed.includes(self) ? self : allowed[0]);
  }, [v.type, v.principalType, self, setValue]);

  useEffect(() => {
    setValue('principalPick', self === v.principalType ? 'SELF' : '');
  }, [v.principalType, self, setValue]);

  useEffect(() => {
    if (rule.mode === 'none') setValue('insurerIds', []);
  }, [rule.mode, setValue]);

  const insurerList = useMemo(() => insurers.data ?? [], [insurers.data]);
  const insurerMap = useMemo(() => new Map(insurerList.map((i) => [i.id, i])), [insurerList]);
  const chosen = filledSlots(v.slots);
  const principalName = (() => {
    if (byInsurers) return chosen.length ? insurerNames(chosen.map((a) => a.insuranceCompanyId), insurerMap) : undefined;
    if (v.principalPick === 'SELF') return me.tenantName;
    if (v.principalPick === 'NEW') return v.principal?.legalName?.trim() || undefined;
    return principals.data?.find((p) => p.id === v.principalPick)?.displayName;
  })();

  const continueAfterSave = async () => {
    setContinuing(true);
    setContinuationError(undefined);
    try {
      const next = await reload();
      if (next.businessEntitySetupRequired) {
        setContinuationError('Your entity was saved, but setup status hasn’t updated yet. Check again to continue.');
        return;
      }
      navigate(initialSetup ? '/setup' : '/setup/entities', { replace: true });
    } catch (e) {
      setContinuationError(`Your entity was saved. ${problemMessage(e)}`);
    } finally {
      setContinuing(false);
    }
  };

  const submit = handleSubmit(async (f) => {
    if (savingRef.current || savedRef.current) return;
    setBanner(undefined);
    const appointments = filledSlots(f.slots);
    if (byInsurers && appointments.length === 0) {
      setError('slots', { message: 'Choose at least one appointing insurer' });
      return;
    }
    if (byInsurers && !slotsValid(f.slots)) return;
    if (rule.mode === 'required' && f.insurerIds.length === 0) {
      setError('insurerIds', { message: 'Pick at least one insurer this POS sells' });
      return;
    }
    let posContact: NewParty | undefined;
    let contactName: string | undefined;
    if (f.type === 'POS' || f.type === 'PARTNER') {
      const c = f.contact ?? { firstName: '', lastName: '', mobile: '', email: '' };
      contactName = [c.firstName, c.lastName].map((x) => x?.trim()).filter(Boolean).join(' ');
      if (f.type === 'POS') {
        if (!c.mobile?.trim() && !c.email?.trim()) {
          setError('contact.mobile', { message: 'Add a mobile or an email' });
          return;
        }
        posContact = person(c);
      }
    }
    const body: NewEntity = compact({
      appointmentCode: !byInsurers ? f.appointmentCode?.trim() : undefined,
      name: needsContact(f.type) ? contactName : undefined,
      type: f.type,
      principalType: f.principalType,
      appointments: byInsurers ? appointments : undefined,
      principalPartyId: !byInsurers && !['SELF', 'NEW', ''].includes(f.principalPick) ? f.principalPick : undefined,
      principal:
        !byInsurers && f.principalPick === 'NEW'
          ? compact({ type: 'ORGANISATION' as const, legalName: f.principal.legalName.trim(), email: f.principal.email?.trim(), mobile: f.principal.mobile })
          : undefined,
      licenceNumber: needsLicence(f.type) ? f.licenceNumber.trim() : undefined,
      licensee: needsLicence(f.type) && !licenceKnown ? person(f.licensee) : undefined,
      contact: f.type === 'PARTNER' ? person(f.contact) : posContact,
      insurerIds: rule.mode !== 'none' && f.insurerIds.length ? f.insurerIds : undefined,
    });
    savingRef.current = true;
    try {
      const created = await create.mutateAsync(body);
      savedRef.current = true;
      setSaved(true);
      toast(`${created.name} added`);
      await continueAfterSave();
    } catch (e) {
      setBanner(applyProblem(e, setError, (field) => field.replace(/^appointments(?:\[\d+\])?(?:\..*)?$/, 'slots')));
    } finally {
      savingRef.current = false;
    }
  });

  const principalOptions = PRINCIPALS_FOR[v.type];

  return (
    <SetupSection
      title={initialSetup ? 'Create your first business entity' : 'Add a business entity'}
      description={initialSetup ? 'Record an agency, POS or partner to start work. You can finish the other setup areas later.' : 'Record who you sell through, their licence and the principal that appointed them.'}
      backTo="/setup/entities"
      backLabel="Back"
    >
      {saved ? (
        <div className="flex max-w-3xl flex-col items-start gap-4 py-6" role="status">
          <p className="text-lg font-semibold">Business entity saved</p>
          <p className="text-muted">{continuing ? 'Updating your workspace…' : 'Your entity is recorded. Check setup status to continue.'}</p>
          {continuationError && <Alert>{continuationError}</Alert>}
          <Button loading={continuing} onClick={continueAfterSave}>Check again and continue</Button>
          <ButtonLink to="/me" variant="ghost">My account</ButtonLink>
        </div>
      ) : (
        <form onSubmit={submit} className="flex max-w-3xl flex-col gap-5" noValidate aria-busy={isSubmitting}>
          {banner && <Alert>{banner}</Alert>}
          {insurers.error && <Alert>Insurers couldn’t be loaded. <Button variant="ghost" onClick={() => insurers.refetch()}>Retry</Button></Alert>}
          {!byInsurers && principals.error && <Alert>Principals couldn’t be loaded. <Button variant="ghost" onClick={() => principals.refetch()}>Retry</Button></Alert>}
          <Sentence values={v} principalName={principalName} licenceKnown={licenceKnown} licenseeName={found?.licensee.displayName} />

          <TypePicker control={control} />

          {principalOptions.length > 1 && (
            <Section title={v.type === 'PARTNER' ? 'Partner of' : 'Appointed by'}>
              <ChipGroup
                label={v.type === 'PARTNER' ? 'Partner of' : 'Appointed by'}
                value={v.principalType}
                onChange={(p) => setValue('principalType', p)}
                options={principalOptions.map((p) => ({ value: p, label: PRINCIPAL_TYPE[p] }))}
              />
            </Section>
          )}

          {needsLicence(v.type) && (
            <Section title="IRDAI licence" hint="The licence or POS certificate number. A licence already on file is reused.">
              <Field label="Licence number" htmlFor="licenceNumber" required error={errors.licenceNumber?.message}>
                <TextInput
                  id="licenceNumber"
                  autoCapitalize="characters"
                  spellCheck={false}
                  invalid={!!errors.licenceNumber}
                  {...register('licenceNumber', { required: 'Enter the licence number', maxLength: 50, pattern: CODE })}
                />
              </Field>
              {licence.isFetching && !found ? (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Spinner className="size-4" /> Checking the licence…
                </p>
              ) : licenceKnown ? (
                <Alert tone="info">
                  On file, held by <span className="font-semibold">{found!.licensee.displayName}</span>. Licensee details have been auto-filled.
                </Alert>
              ) : null}
              <PersonFields form={form} prefix="licensee" title="Licensee" emailRequired={false} />
            </Section>
          )}

          {v.type === 'POS' && (
            <Section title="POS contact" hint="The person you deal with at this POS; their name is the POS name.">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="First name" htmlFor="contact.firstName" required error={errors.contact?.firstName?.message}>
                  <TextInput id="contact.firstName" autoCapitalize="words" invalid={!!errors.contact?.firstName}
                    {...register('contact.firstName', { required: 'Enter the contact’s first name', maxLength: 100 })} />
                </Field>
                <Field label="Last name" htmlFor="contact.lastName" error={errors.contact?.lastName?.message}>
                  <TextInput id="contact.lastName" autoCapitalize="words" {...register('contact.lastName', { maxLength: 100 })} />
                </Field>
                <Field label="Mobile" htmlFor="contact.mobile" error={errors.contact?.mobile?.message}>
                  <TextInput id="contact.mobile" type="tel" inputMode="numeric" maxLength={10} invalid={!!errors.contact?.mobile}
                    {...register('contact.mobile', { pattern: MOBILE })} />
                </Field>
                <Field label="Email" htmlFor="contact.email" error={errors.contact?.email?.message}>
                  <TextInput id="contact.email" type="email" invalid={!!errors.contact?.email}
                    {...register('contact.email', { pattern: EMAIL })} />
                </Field>
              </div>
            </Section>
          )}

          {v.type === 'PARTNER' && (
            <Section title="Partner contact" hint="The person you deal with at this partner; their name is the partner name.">
              <PersonFields form={form} prefix="contact" title="Contact" emailRequired />
            </Section>
          )}

          {byInsurers ? (
            <Section title="Appointing insurers" hint="Up to one insurer each for life, general and health. Add the others later if they come through.">
              <SlotsField codeLabel={appointmentCodeLabel(v.type)} control={control} insurers={insurerList} onChanged={() => clearErrors('slots')} />
            </Section>
          ) : (
            <Section title={`The ${PRINCIPAL_TYPE[v.principalType].toLowerCase()}`}>
              <PrincipalPicker
                control={control}
                principalType={v.principalType}
                selfName={self === v.principalType ? me.tenantName : undefined}
                existing={principals.data ?? []}
              />

              {v.principalPick === 'NEW' && (
                <div className="flex flex-col gap-4 rounded-xl bg-rail p-4">
                  <Field label={`${PRINCIPAL_TYPE[v.principalType]}’s legal name`} htmlFor="principal.legalName" required error={errors.principal?.legalName?.message}>
                    <TextInput id="principal.legalName" invalid={!!errors.principal?.legalName} {...register('principal.legalName', { required: 'Enter the registered name', maxLength: 200 })} />
                  </Field>
                  <div className="grid gap-4 md:grid-cols-2">
                    <Field label="Email" htmlFor="principal.email" error={errors.principal?.email?.message}>
                      <TextInput
                        id="principal.email"
                        type="email"
                        invalid={!!errors.principal?.email}
                        {...register('principal.email', { pattern: EMAIL, validate: (e, all) => !!e || !!all.principal.mobile || 'Add an email or a mobile' })}
                      />
                    </Field>
                    <Field label="Mobile" htmlFor="principal.mobile" error={errors.principal?.mobile?.message}>
                      <TextInput id="principal.mobile" type="tel" inputMode="numeric" maxLength={10} {...register('principal.mobile', { pattern: MOBILE })} />
                    </Field>
                  </div>
                </div>
              )}
            </Section>
          )}

          {rule.mode !== 'none' && (
            <Section
              title="Insurers it sells"
              hint={
                rule.mode === 'required'
                  ? `At least one; up to ${rule.limit} in each of life, general and health.`
                  : 'Optional. Leave empty if this partner isn’t tied to particular insurers.'
              }
            >
              <InsurerChecklist control={control} insurers={insurerList} limit={rule.limit} />
            </Section>
          )}

          {!byInsurers && (
            <Section title={appointmentCodeLabel(v.type)}>
              <Field label={appointmentCodeLabel(v.type)} htmlFor="appointmentCode" error={errors.appointmentCode?.message}
                hint="Issued by the appointing organisation. Leave blank if pending; add it later.">
                <TextInput id="appointmentCode" autoCapitalize="characters" spellCheck={false} maxLength={50}
                  invalid={!!errors.appointmentCode}
                  {...register('appointmentCode', { validate: (value) => !value?.trim() || CODE.value.test(value.trim()) || CODE.message })} />
              </Field>
            </Section>
          )}
          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 -mx-4 flex gap-3 border-t border-line bg-canvas px-4 py-3 md:bottom-0 md:mx-0 md:px-0">
            <Button variant="secondary" size="lg" className="flex-1 whitespace-nowrap md:flex-none" disabled={isSubmitting} onClick={() => navigate('/setup/entities')}>
              {initialSetup ? 'Back to entities' : 'Cancel'}
            </Button>
            <Button type="submit" size="lg" className="flex-[2] md:ml-auto md:flex-none" loading={isSubmitting}>Add entity</Button>
          </div>
        </form>
      )}
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Discard this business entity?"
        onClose={() => blocker.state === 'blocked' && blocker.reset()}
        actions={<>
          <Button variant="secondary" size="lg" onClick={() => blocker.state === 'blocked' && blocker.reset()}>Keep editing</Button>
          <Button variant="danger" size="lg" disabled={isSubmitting} onClick={() => blocker.state === 'blocked' && blocker.proceed()}>Discard changes</Button>
        </>}
      >Your changes haven’t been saved. Leaving this page will discard them.</ConfirmDialog>
    </SetupSection>
  );
}

function SlotsField({ control, insurers, onChanged, codeLabel }: { codeLabel: string; control: Control<Values>; insurers: Insurer[]; onChanged: () => void }) {
  const { field, fieldState } = useController({ control, name: 'slots' });
  return (
    <AppointmentSlots
      insurers={insurers}
      codeLabel={codeLabel}
      value={field.value ?? {}}
      onChange={(slots) => {
        field.onChange(slots);
        onChanged();
      }}
      error={fieldState.error?.message}
    />
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-5">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** The appointment read back as one sentence; blanks show what is still missing. */
function Sentence({ values: v, principalName, licenceKnown, licenseeName }: { values: Values; principalName?: string; licenceKnown: boolean; licenseeName?: string }) {
  const displayName = v.type === 'AGENCY'
    ? licenseeName || [v.licensee?.firstName?.trim(), v.licensee?.lastName?.trim()].filter(Boolean).join(' ')
    : [v.contact?.firstName?.trim(), v.contact?.lastName?.trim()].filter(Boolean).join(' ') || undefined;
  const rule = insurerRule(v.type, v.principalType);
  const count = v.insurerIds?.length ?? 0;
  const article = v.type === 'AGENCY' ? 'An agency' : v.type === 'POS' ? 'A POS' : 'A partner';
  const slot = (text: string | undefined, blank: string) =>
    text ? (
      <span className="text-brand underline decoration-brand/30 decoration-2 underline-offset-4">{text}</span>
    ) : (
      <span className="border-b-2 border-dashed border-line text-muted">{blank}</span>
    );

  return (
    <div className="-mx-1 bg-canvas px-1 pt-1 pb-2">
      <div aria-live="polite" className="rounded-2xl bg-brand-soft p-4 md:p-5">
        <p className="text-lg leading-relaxed font-semibold md:text-xl">
          {displayName ? <>{slot(displayName, '')}, </> : null}
          {displayName ? `a${article.slice(1)}` : article}
          {needsLicence(v.type) && (
            <>
              {' '}under licence {slot(v.licenceNumber?.trim().toUpperCase() || undefined, 'number')}
              {licenceKnown && ' (on file)'},
            </>
          )}{' '}
          {v.type === 'PARTNER' ? 'partnering with' : 'appointed by'}{' '}
          {slot(principalName, v.principalType === 'INSURER' ? 'which insurers' : `which ${PRINCIPAL_TYPE[v.principalType].toLowerCase()}`)}
          {v.type === 'POS' && v.principalType === 'BROKER' && <>, selling every insurer</>}
          {rule.mode === 'required' && <>, selling {slot(count ? `${count} ${count === 1 ? 'insurer' : 'insurers'}` : undefined, 'which insurers')}</>}
          {rule.mode === 'optional' && count > 0 && <>, selling {slot(`${count} ${count === 1 ? 'insurer' : 'insurers'}`, '')}</>}
          .
        </p>
      </div>
    </div>
  );
}

function TypePicker({ control }: { control: Control<Values> }) {
  const { field } = useController({ control, name: 'type' });
  return (
    <RadioGroup value={field.value} onChange={field.onChange} aria-label="Kind of entity" className="grid gap-3 md:grid-cols-3">
      {(Object.keys(ENTITY_ABOUT) as EntityType[]).map((t) => (
        <Radio
          key={t}
          value={t}
          className="cursor-pointer rounded-xl border border-line p-4 data-checked:border-brand data-checked:bg-brand-soft/40 data-focus:ring-2 data-focus:ring-brand"
        >
          <Label as="span" className="block font-semibold">{ENTITY_ABOUT[t].title}</Label>
          <Description as="span" className="mt-1 block text-sm text-muted">{ENTITY_ABOUT[t].blurb}</Description>
        </Radio>
      ))}
    </RadioGroup>
  );
}

function PrincipalPicker({
  control,
  principalType,
  selfName,
  existing,
}: {
  control: Control<Values>;
  principalType: PrincipalType;
  selfName?: string;
  existing: { id: string; displayName: string }[];
}) {
  const { field, fieldState } = useController({ control, name: 'principalPick', rules: { required: `Choose the ${PRINCIPAL_TYPE[principalType].toLowerCase()}` } });
  const label = PRINCIPAL_TYPE[principalType];
  const options = [
    ...(selfName ? [{ value: 'SELF', label: `${selfName} (your organisation)` }] : []),
    ...existing.map((p) => ({ value: p.id, label: p.displayName })),
    { value: 'NEW', label: `Add a new ${label.toLowerCase()}` },
  ];
  return (
    <Field label={label} htmlFor="principalPick" required error={fieldState.error?.message} hint={existing.length ? `${existing.length} on file from earlier entities` : undefined}>
      <Select id="principalPick" value={field.value} onChange={(p) => field.onChange(p ?? '')} invalid={!!fieldState.error} placeholder={`Choose the ${label.toLowerCase()}`} options={options} />
    </Field>
  );
}

function InsurerChecklist({ control, insurers, limit }: { control: Control<Values>; insurers: Insurer[]; limit?: number }) {
  const { field, fieldState } = useController({ control, name: 'insurerIds' });
  const [q, setQ] = useState('');
  const chosen: string[] = field.value;
  const counts = perCategory(chosen, insurers);
  const needle = q.trim().toLowerCase();
  const groups = useMemo(
    () =>
      (Object.keys(INSURER_CATEGORY) as InsurerCategory[])
        .map((c) => ({ category: c, items: insurers.filter((i) => i.category === c && (!needle || i.name.toLowerCase().includes(needle))) }))
        .filter((g) => g.items.length),
    [insurers, needle],
  );

  const toggle = (id: string) => field.onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);

  return (
    <div>
      <label className="relative block">
        <span className="sr-only">Search insurers</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search insurers" className={controlClass(false, 'h-11 pl-9')} />
      </label>
      <div className="mt-2 max-h-80 overflow-y-auto rounded-lg border border-line">
        {groups.map((g) => {
          const n = counts[g.category] ?? 0;
          const full = limit != null && n >= limit;
          return (
            <fieldset key={g.category}>
              <legend className="sticky top-0 flex w-full justify-between bg-rail px-3 py-1.5 text-sm font-medium">
                <span>{INSURER_CATEGORY[g.category]}</span>
                <span className={full ? 'text-warn' : 'text-muted'}>{limit != null ? `${n} of ${limit}` : n ? `${n} chosen` : ''}</span>
              </legend>
              {g.items.map((i) => {
                const on = chosen.includes(i.id);
                return (
                  <label key={i.id} className={`flex items-center gap-3 px-3 py-2.5 ${!on && full ? 'opacity-50' : 'cursor-pointer hover:bg-rail/60'}`}>
                    <input type="checkbox" className="size-5 accent-(--brand)" checked={on} disabled={!on && full} onChange={() => toggle(i.id)} />
                    {i.name}
                  </label>
                );
              })}
            </fieldset>
          );
        })}
        {groups.length === 0 && <p className="px-3 py-4 text-sm text-muted">{insurers.length ? 'No insurers match.' : 'No active insurers yet. Ask the platform team to add them.'}</p>}
      </div>
      {fieldState.error && <p className="mt-1.5 text-[13px] text-danger">{fieldState.error.message}</p>}
    </div>
  );
}

function PersonFields({ form, prefix, title, emailRequired }: { form: UseFormReturn<Values>; prefix: 'licensee' | 'contact'; title: string; emailRequired: boolean }) {
  const { register, formState } = form;
  const errors = formState.errors[prefix];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label={`${title} first name`} htmlFor={`${prefix}.firstName`} required error={errors?.firstName?.message}>
        <TextInput
          id={`${prefix}.firstName`}
          autoCapitalize="words"
          invalid={!!errors?.firstName}
          {...register(`${prefix}.firstName`, { required: `Enter the ${title.toLowerCase()}’s first name`, maxLength: 100 })}
        />
      </Field>
      <Field label="Last name" htmlFor={`${prefix}.lastName`} error={errors?.lastName?.message}>
        <TextInput id={`${prefix}.lastName`} autoCapitalize="words" {...register(`${prefix}.lastName`, { maxLength: 100 })} />
      </Field>
      <Field label="Mobile" htmlFor={`${prefix}.mobile`} error={errors?.mobile?.message}>
        <TextInput id={`${prefix}.mobile`} type="tel" inputMode="numeric" maxLength={10} invalid={!!errors?.mobile} {...register(`${prefix}.mobile`, { pattern: MOBILE })} />
      </Field>
      <Field label="Email" htmlFor={`${prefix}.email`} required={emailRequired} error={errors?.email?.message}>
        <TextInput
          id={`${prefix}.email`}
          type="email"
          invalid={!!errors?.email}
          {...register(`${prefix}.email`, {
            pattern: EMAIL,
            validate: (e, all) => (emailRequired ? !!e || 'Enter an email' : !!e || !!all[prefix].mobile || 'Add an email or a mobile'),
          })}
        />
      </Field>
    </div>
  );
}