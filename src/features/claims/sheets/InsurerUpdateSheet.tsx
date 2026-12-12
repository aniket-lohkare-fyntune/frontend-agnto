import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ApiProblem } from '../../../lib/api';
import { plainDate } from '../../../lib/format';
import { applyProblem } from '../../../lib/problem';
import { Button } from '../../../ui/Button';
import { DateField, todayIso } from '../../../ui/DateField';
import { Field } from '../../../ui/Field';
import { FormSheet } from '../../../ui/FormSheet';
import { MoneyField } from '../../../ui/NumberField';
import { SelectField } from '../../../ui/SelectField';
import { TextArea, TextInput } from '../../../ui/TextInput';
import { Switch } from '../../../ui/Switch';
import { useToast } from '../../../ui/Toast';
import { applyFormProblem } from '../../forms/api';
import { RegistryForm } from '../../forms/RegistryForm';
import type { FormValues } from '../../forms/types';
import { emptyValues, toFormPayload } from '../../forms/values';
import { isStale, useClaimForm, useRecordInsurerUpdate } from '../api';
import {
  amountProblem, buildInsurerUpdateBody, buildOutcome, dateProblems, hearingDate, hearingLabel, insurerUpdateDefaults, outcomeErrorField, statementLines, type InsurerUpdateValues,
} from '../insurerModel';
import { claimCurrency, claimStatusName, LEGACY_STATUS_HINT, statusOptions } from '../labels';
import type { Claim } from '../types';
import { LetterPicker, noLetters, useAttachLetters, type LetterState } from './LetterPicker';

type Values = InsurerUpdateValues & { letters?: string };

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section aria-label={title} className="flex flex-col gap-4">
    <h3 className="border-b border-line pb-1.5 text-sm font-semibold">{title}</h3>
    {children}
  </section>
);

/**
 * Records the insurer's or TPA's latest statement, as the legacy claim-details screen did: status, source, numbers,
 * dates, amounts, letters and a note. It saves what was reported; it never submits or decides anything. Outcome facts
 * of the benefit (an "Outcome details" section, from the registry) follow Letters when the benefit has any.
 */
export function InsurerUpdateSheet({ claim, onClose, onDone }: { claim: Claim; onClose: () => void; onDone: () => void }) {
  const save = useRecordInsurerUpdate(claim.id);
  const toast = useToast();
  const attachLetters = useAttachLetters(claim);
  const [banner, setBanner] = useState<string>();
  // Letters belong to this update: they are not carried over from the previous one.
  const [letters, setLetters] = useState<LetterState>(noLetters);
  // The benefit's outcome form (surveyor, settlement basis, hearing date, ...), prefilled from the last statement and replaced whole.
  const outcomeQuery = useClaimForm(claim.benefitCode, claim.lob, 'OUTCOME');
  const outcomeDef = outcomeQuery.data && outcomeQuery.data.sections.length ? outcomeQuery.data : undefined;
  const outcomeForm = useForm<FormValues>({ defaultValues: {} });
  const outcomeKey = outcomeDef ? `${claim.benefitCode}:${outcomeDef.version}` : '';
  useEffect(() => {
    if (outcomeDef) outcomeForm.reset(emptyValues(outcomeDef, claim.insurerUpdate?.outcome as Partial<FormValues> | undefined, 'SAVE'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcomeKey]);
  const outcomeValues = useWatch({ control: outcomeForm.control });
  const hearing = outcomeDef ? hearingDate(toFormPayload(outcomeDef, outcomeValues as FormValues, { lob: claim.lob, route: claim.route })) : undefined;
  const [setHearing, setSetHearing] = useState(true);
  const [hearingError, setHearingError] = useState<string>();
  const fallback = { status: claim.status, sourceName: claim.policySnapshot?.insurerName };
  // Keep entered values on conflict. The claim prop supplies the refreshed version for a reviewed retry; when the
  // refreshed claim holds a newer statement than the one this sheet opened on, it is shown above the form.
  const [seen, setSeen] = useState(claim.insurerUpdate?.recordedAt);
  const newer = claim.insurerUpdate && claim.insurerUpdate.recordedAt !== seen ? claim.insurerUpdate : undefined;
  const { control, register, handleSubmit, setError, clearErrors, reset, formState: { errors, isSubmitting } } = useForm<Values>({
    defaultValues: insurerUpdateDefaults(claim.insurerUpdate, fallback, todayIso()),
  });
  const useLatest = () => {
    reset(insurerUpdateDefaults(claim.insurerUpdate, fallback, todayIso()));
    if (outcomeDef) outcomeForm.reset(emptyValues(outcomeDef, claim.insurerUpdate?.outcome as Partial<FormValues> | undefined, 'SAVE'));
    setLetters(noLetters);
    setBanner(undefined);
    setSeen(claim.insurerUpdate?.recordedAt);
  };
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    clearErrors('letters');
    outcomeForm.clearErrors();
    setHearingError(undefined);
    const problems = dateProblems(v, todayIso(), claim.insurerUpdate?.updatedOn);
    const keys = Object.keys(problems);
    if (keys.length) {
      for (const k of keys) setError(k as keyof Values, { type: 'validate', message: problems[k] });
      return setBanner('Fix the highlighted fields and try again.');
    }
    try {
      const version = await attachLetters(letters.uploads);
      const payload = outcomeDef ? toFormPayload(outcomeDef, outcomeForm.getValues(), { lob: claim.lob, route: claim.route }) : undefined;
      const outcome = buildOutcome(payload, !!claim.insurerUpdate?.outcome);
      await save.mutateAsync(buildInsurerUpdateBody(v, version, [...letters.picked, ...letters.uploads.map((f) => f.id)], { outcome, setNextActionFromHearing: !!hearing && setHearing }));
      toast('Insurer update recorded');
      onDone();
    } catch (e) {
      if (isStale(e)) return setBanner('This claim changed. Your entries are kept. Review the latest record before saving again.');
      if (e instanceof ApiProblem && e.errors.length) {
        // Outcome errors (`outcome.<SECTION>.<key>`) go onto the outcome form's fields, the hearing one beside its checkbox.
        const outcomeErrors = e.errors.filter((f) => outcomeErrorField(f.field) !== undefined);
        const hearingErrors = e.errors.filter((f) => f.field === 'setNextActionFromHearing');
        const own = e.errors.filter((f) => !outcomeErrors.includes(f) && !hearingErrors.includes(f));
        if (hearingErrors.length) setHearingError(hearingErrors[0].message);
        if (outcomeErrors.length) applyFormProblem(new ApiProblem(e.status, { ...e.body, errors: outcomeErrors.map((f) => ({ field: outcomeErrorField(f.field)!, message: f.message })) }), outcomeForm.setError);
        if (own.length) applyProblem(new ApiProblem(e.status, { ...e.body, errors: own }), setError, (f) => (f === 'documentIds' ? 'letters' : f));
        return setBanner('Fix the highlighted fields and try again.');
      }
      setBanner(applyProblem(e, setError));
    }
  });
  const kept = claim.insurerUpdate ? 'Kept from the last update if left blank' : undefined;
  const amountRules = { validate: amountProblem };
  return (
    <FormSheet title="Record insurer update" submitLabel="Save update" wide onClose={onClose} onSubmit={submit} submitting={save.isPending || isSubmitting} banner={banner}>
      {newer && (
        <div role="alert" className="flex flex-col gap-2 rounded-xl border border-warn/40 bg-warn-soft p-3">
          <p className="text-sm font-medium">Someone recorded a newer insurer update while you were editing.</p>
          <ul className="flex flex-col gap-0.5 text-sm text-muted">
            <li>Status: {claimStatusName(newer.status, claim.route)}</li>
            {statementLines(newer, plainDate, outcomeDef, claimCurrency(claim.details, claim.policySnapshot)).map((l, i) => <li key={i} className="break-words">{l}</li>)}
          </ul>
          <p className="text-sm text-muted">Your entries are kept. Check them against this statement, or start again from it.</p>
          <Button type="button" variant="secondary" className="self-start" onClick={useLatest}>Use latest values</Button>
        </div>
      )}
      <p className="text-sm text-muted">Record what the insurer or TPA reported. This saves a record in the portal; it does not submit or decide a claim.</p>
      <Section title="Status">
        <SelectField control={control} name="status" label="Status reported" options={statusOptions(claim.route)} rules={{ required: 'Choose the reported status' }}
          hint={`${claim.status === 'QUERY_RAISED' ? 'Open queries stay open until resolved. ' : ''}Choose the insurer’s current status. There is no required sequence. Legacy names: ${LEGACY_STATUS_HINT}.`} />
      </Section>
      <Section title="Source">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField control={control} name="source" label="Update from" options={[{ value: 'INSURER', label: 'Insurer' }, { value: 'TPA', label: 'TPA' }]} rules={{ required: 'Choose the update source' }} />
          <Field label="Insurer or TPA name" htmlFor="sourceName" required error={errors.sourceName?.message}>
            <TextInput id="sourceName" maxLength={200} {...register('sourceName', { validate: (v) => !!v.trim() || 'Enter the source name' })} />
          </Field>
        </div>
      </Section>
      <Section title="Numbers">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Insurer claim number" htmlFor="insurer-claim-number" hint={kept} error={errors.insurerClaimNumber?.message}>
            <TextInput id="insurer-claim-number" maxLength={100} {...register('insurerClaimNumber')} />
          </Field>
          <Field label="Reference (TPA or other)" htmlFor="insurer-reference" hint={kept} error={errors.reference?.message}>
            <TextInput id="insurer-reference" maxLength={100} {...register('reference')} />
          </Field>
        </div>
      </Section>
      <Section title="Dates">
        <div className="grid gap-4 sm:grid-cols-2">
          <DateField control={control} name="updatedOn" label="Update date" max="today" min={claim.insurerUpdate?.updatedOn} hint={claim.insurerUpdate ? `Not before ${claim.insurerUpdate.updatedOn}` : undefined} rules={{ required: 'Enter the update date' }} />
          <DateField control={control} name="registeredOn" label="Registered on" max="today" hint={kept} />
          <DateField control={control} name="approvedOn" label="Approved on" max="today" />
          <DateField control={control} name="settledOn" label="Settled on" max="today" />
        </div>
      </Section>
      <Section title="Amounts">
        <p className="text-sm text-muted">Use the insurer’s totals even when they exceed the recorded base sum insured. Leave blank when not reported; enter 0 only when the source says zero.</p>
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          <MoneyField control={control} name="claimedAmount" label="Claimed" rules={amountRules} />
          <MoneyField control={control} name="approvedAmount" label="Approved" rules={amountRules} />
          <MoneyField control={control} name="settledAmount" label="Settled" rules={amountRules} />
          <MoneyField control={control} name="tdsAmount" label="TDS" rules={amountRules} />
          <MoneyField control={control} name="deductedAmount" label="Deducted" rules={amountRules} />
          <MoneyField control={control} name="paidAmount" label="Paid to date" rules={amountRules} hint="Include earlier payments." />
        </div>
      </Section>
      <Section title="Letters">
        <LetterPicker claim={claim} label="Insurer letters for this update" state={letters} onChange={setLetters}
          defaultType={claim.route === 'CASHLESS' ? 'CASHLESS_AUTHORISATION_LETTER' : 'INSURER_DECISION_LETTER'} error={errors.letters?.message} />
      </Section>
      {outcomeDef && (
        <Section title="Outcome details">
          <p className="text-sm text-muted">What the insurer stated about the outcome. Optional; this replaces the outcome of the last update, so keep what is still true.</p>
          <RegistryForm definition={outcomeDef} form={outcomeForm} action="SAVE" mode="long" sectionNav={false} uploadFile={null} context={{ lob: claim.lob, route: claim.route }} />
          {hearing && (
            <div>
              <Switch checked={setHearing} onChange={setSetHearing} label={hearingLabel(hearing, plainDate)} hint="Sets this claim’s next action and due date." />
              {hearingError && <p role="alert" className="text-sm text-danger">{hearingError}</p>}
            </div>
          )}
        </Section>
      )}
      <Section title="Note">
        <Field label="Update note" htmlFor="insurer-note" required error={errors.note?.message} hint="Include the source of the update and any reason given by the insurer.">
          <TextArea id="insurer-note" rows={4} maxLength={1000} {...register('note', { validate: (v) => !!v.trim() || 'Enter the update note' })} />
        </Field>
      </Section>
    </FormSheet>
  );
}
