import { useEffect, useId, useMemo } from 'react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { hasPremiumPaymentTerm, type Lob } from '../../lib/enums';
import { date, moneyText } from '../../lib/format';
import { uploadWithProgress } from '../../lib/upload';
import { Alert } from '../../ui/Alert';
import { DateField, todayIso } from '../../ui/DateField';
import { Field } from '../../ui/Field';
import { FileDropField, type UploadedFile } from '../../ui/FileDrop';
import { MoneyField } from '../../ui/NumberField';
import { SelectField } from '../../ui/SelectField';
import { TextInput } from '../../ui/TextInput';
import { usePaymentModes } from './api';
import { previewDueDates, suggestNextDue } from './schedule';
import type { FormDefinition, SectionValues } from '../forms/types';
import type { InstalmentPaymentInput, PremiumSchedule } from './types';

/** Evidence of one installment paid to the insurer, plus (on a booking or an issue) the schedule it belongs to. */
export interface PaymentFormValues {
  dueId: string; paymentModeCode: string; paidOn: string; externalReference: string;
  chequeNumber: string; chequeDatedOn: string; bankName: string; receipts: UploadedFile[];
  paymentFrequencyCode: string; paymentTerm: string; paymentTermYears: string;
  instalmentPremium: string; currentDueOn: string; nextDueOn: string;
}

export const paymentDefaults = (): PaymentFormValues => ({
  dueId: '', paymentModeCode: '', paidOn: todayIso(), externalReference: '', chequeNumber: '', chequeDatedOn: '', bankName: '', receipts: [],
  paymentFrequencyCode: 'SINGLE', paymentTerm: 'REGULAR', paymentTermYears: '', instalmentPremium: '', currentDueOn: '', nextDueOn: '',
});

export function paymentInput(v: PaymentFormValues): InstalmentPaymentInput {
  return { paymentModeCode: v.paymentModeCode || undefined, paidOn: v.paidOn, externalReference: v.externalReference.trim() || undefined,
    chequeNumber: v.paymentModeCode ? v.chequeNumber.trim() || undefined : undefined,
    chequeDatedOn: v.paymentModeCode ? v.chequeDatedOn || undefined : undefined,
    bankName: v.paymentModeCode ? v.bankName.trim() || undefined : undefined, documentIds: v.receipts.map(f => f.id) };
}
export function scheduleInput(v: PaymentFormValues): PremiumSchedule {
  const single = v.paymentFrequencyCode === 'SINGLE';
  return { paymentFrequencyCode: v.paymentFrequencyCode, paymentTerm: single ? 'SINGLE' : v.paymentTerm,
    paymentTermYears: !single && v.paymentTerm === 'LIMITED' ? Number(v.paymentTermYears) : undefined,
    instalmentPremium: v.instalmentPremium, currentDueOn: v.currentDueOn, nextDueOn: single ? undefined : v.nextDueOn };
}

/**
 * On a booking or an issue the schedule is the one place the frequency (and, on life forms, the premium payment
 * term) is chosen: the registry's `payment_frequency`, `premium_payment_term` and `premium_payment_term_years`
 * fields are hidden from the form and sent from the schedule, so the two can't disagree (the server refuses a
 * record whose frequency differs from its schedule).
 */
const FREQUENCY_FIELD = 'payment_frequency';
const TERM_FIELD = 'premium_payment_term';
const TERM_YEARS_FIELD = 'premium_payment_term_years';
const SCHEDULE_FIELDS = new Set([FREQUENCY_FIELD, TERM_FIELD, TERM_YEARS_FIELD]);

export const withoutFrequencyField = (def: FormDefinition): FormDefinition =>
  ({ ...def, sections: def.sections.map(s => ({ ...s, fields: s.fields.filter(f => !SCHEDULE_FIELDS.has(f.key)) })) });

/** The section holding the frequency field, if this form has one. */
export const frequencySection = (def: FormDefinition) =>
  def.sections.find(s => !s.repeatable && s.fields.some(f => f.key === FREQUENCY_FIELD))?.code;

/** A frequency code from a stored or read value: a reference `{ id }` or a bare code. */
export function frequencyOf(values: Record<string, unknown> | null | undefined): string | undefined {
  const v = values?.[FREQUENCY_FIELD];
  const code = typeof v === 'string' ? v : (v as { id?: unknown } | null | undefined)?.id;
  return typeof code === 'string' && code ? code : undefined;
}

/** The proposed premium payment term (life forms): `{ term, years }` from stored or read values. */
export function termOf(values: Record<string, unknown> | null | undefined): { term?: string; years?: string } {
  const v = values?.[TERM_FIELD];
  const term = typeof v === 'string' ? v : (v as { id?: unknown } | null | undefined)?.id;
  const years = values?.[TERM_YEARS_FIELD];
  return { term: typeof term === 'string' && term ? term : undefined,
    years: years == null || years === '' ? undefined : String(years) };
}

/**
 * Writes the schedule's frequency into the payload section that holds the (hidden) field, and its payment term
 * when the form (`def`, before the fields were hidden) asks for one.
 */
export function withScheduleFrequency(sections: Record<string, SectionValues>, section: string | undefined,
                                      schedule: PremiumSchedule, def?: FormDefinition) {
  if (!section) return sections;
  const values: Record<string, unknown> = { ...sections[section]?.values, [FREQUENCY_FIELD]: { id: schedule.paymentFrequencyCode } };
  if (def?.sections.find(s => s.code === section)?.fields.some(f => f.key === TERM_FIELD)) {
    values[TERM_FIELD] = { id: schedule.paymentTerm };
    values[TERM_YEARS_FIELD] = schedule.paymentTerm === 'LIMITED' ? String(schedule.paymentTermYears) : null;
  }
  sections[section] = { ...sections[section], values } as SectionValues;
  return sections;
}

const EVIDENCE = ['paymentModeCode', 'paidOn', 'externalReference', 'chequeNumber', 'chequeDatedOn', 'bankName'] as const;
const SCHEDULE = ['paymentFrequencyCode', 'paymentTerm', 'paymentTermYears', 'instalmentPremium', 'currentDueOn', 'nextDueOn'] as const;

/**
 * Puts the server's `premiumSchedule.*` and `initialPayment.*` field errors (bare names too, as the installment
 * endpoint sends them) on the payment form. Returns whether any error was one of them.
 */
export function applyPaymentProblem(e: unknown, form: UseFormReturn<PaymentFormValues>): boolean {
  if (!(e instanceof ApiProblem)) return false;
  let applied = false;
  for (const error of e.errors) {
    const [prefix, name] = error.field.includes('.') ? error.field.split('.', 2) : ['', error.field];
    const known = prefix === 'premiumSchedule' ? (SCHEDULE as readonly string[]).includes(name)
      : prefix === 'initialPayment' || prefix === '' ? (EVIDENCE as readonly string[]).includes(name) : false;
    if (known) form.setError(name as keyof PaymentFormValues, { type: 'server', message: error.message });
    // "initialPayment" alone: the payment details as a whole are missing.
    if (known || error.field === 'initialPayment') applied = true;
  }
  return applied;
}

/** One shared set of mode-driven evidence fields for booking, issue and subsequent installments. */
export function PaymentDetailsFields({ form, modeOptional, compact, instrumentDateOptional }: { form: UseFormReturn<PaymentFormValues>; modeOptional?: boolean; compact?: boolean; instrumentDateOptional?: boolean }) {
  const { control, register, formState: { errors } } = form;
  const modes = usePaymentModes();
  const code = useWatch({ control, name: 'paymentModeCode' });
  const instrument = !!modes.data?.find(m => m.code === code)?.instrumentRequired;
  const instrumentDateLabel = code === 'DEMAND_DRAFT' ? 'Demand draft date'
    : code === 'CHEQUE' ? 'Cheque date'
    : 'Cheque / draft date';
  const referenceId = useId();
  const referenceFeedbackId = `${referenceId}-feedback`;
  return <div className="flex flex-col gap-4">
    {modes.error && <Alert>{problemMessage(modes.error)}</Alert>}
    <div className="grid gap-4 md:grid-cols-2">
      <SelectField control={control} name="paymentModeCode" label={modeOptional ? 'Payment mode (optional)' : 'Payment mode'} options={(modes.data ?? []).map(m => ({ value: m.code, label: m.label }))}
        placeholder={modes.isLoading ? 'Loading modes…' : modeOptional ? 'Not recorded' : 'Choose payment mode'} rules={modeOptional ? undefined : { required: 'Choose a payment mode' }} />
      <DateField control={control} name="paidOn" label="Payment date" max="today" rules={{ required: 'Enter the payment date' }} />
    </div>
    <Field label="Transaction reference" htmlFor={referenceId} error={errors.externalReference?.message}
      feedbackId={referenceFeedbackId} hint={compact ? 'Insurer UTR, receipt or transaction number.' : 'UTR, receipt or transaction number from the insurer.'}>
      <TextInput id={referenceId} placeholder="Enter payment reference" maxLength={100} aria-describedby={referenceFeedbackId}
        invalid={!!errors.externalReference} {...register('externalReference')} />
    </Field>
    {instrument && <div className="grid gap-4 md:grid-cols-2">
      <Field label="Cheque / draft number" htmlFor="payment-instrument" required error={errors.chequeNumber?.message}>
        <TextInput id="payment-instrument" placeholder="Enter cheque or draft number" maxLength={30} {...register('chequeNumber', { validate: v => !instrument || !!v.trim() || 'Enter the cheque / draft number' })} />
      </Field>
      <DateField control={control} name="chequeDatedOn" label={instrumentDateLabel}
        rules={instrumentDateOptional ? undefined : { validate: v => !instrument || !!v || 'Enter the instrument date' }} />
      <Field label="Bank name" htmlFor="payment-bank" required error={errors.bankName?.message}>
        <TextInput id="payment-bank" placeholder="Enter bank name" maxLength={100} {...register('bankName', { validate: v => !instrument || !!v.trim() || 'Enter the bank name' })} />
      </Field>
    </div>}
    <FileDropField control={control} name="receipts" label="Payment receipt (optional)" hint="PDF or photo, up to 20 MB each"
      upload={(file, onProgress, signal) => uploadWithProgress<UploadedFile>('/documents', file, onProgress, { signal, fields: { documentType: instrument ? 'CHEQUE_COPY' : 'PAYMENT_RECEIPT' } })}
      accept="application/pdf,image/jpeg,image/png" capture="environment" maxFiles={5} maxBytes={20 * 1024 * 1024} compactDropZone={compact} />
  </div>;
}

interface ScheduleProps {
  form: UseFormReturn<PaymentFormValues>;
  recurringAllowed: boolean;
  /** The current installment was paid before submission: its date and amount are fixed. */
  paidDue?: { dueOn: string; amount: number };
  /** Health policies are paid in one go: the frequency is fixed to SINGLE and not asked. */
  oneTimeOnly?: boolean;
  /** The policy's LOB: the premium payment term is asked only for life LOBs (TERM, INVESTMENT). Unknown: asked. */
  lob?: Lob;
}

export function PremiumScheduleFields({ form, recurringAllowed, paidDue, oneTimeOnly, lob }: ScheduleProps) {
  const { control, register, formState: { errors } } = form;
  const [frequency, term] = useWatch({ control, name: ['paymentFrequencyCode', 'paymentTerm'] });
  const recurring = frequency !== 'SINGLE';
  // Other LOBs have no term: it stays REGULAR (the form default) and is submitted as such.
  const askTerm = !lob || hasPremiumPaymentTerm(lob);
  const options = [{ value: 'SINGLE', label: 'Single premium' }, ...(recurringAllowed ? [
    { value: 'MONTHLY', label: 'Monthly' }, { value: 'QUARTERLY', label: 'Quarterly' },
    { value: 'HALF_YEARLY', label: 'Half-yearly' }, { value: 'ANNUAL', label: 'Yearly' },
  ] : [])];
  return <div className="grid gap-4 md:grid-cols-2">
    {!oneTimeOnly && <SelectField control={control} name="paymentFrequencyCode" label="Payment frequency" placeholder="Choose the payment frequency" options={options} rules={{ required: 'Choose the payment frequency' }} />}
    <MoneyField control={control} name="instalmentPremium" placeholder="e.g. 12,500.50" label={recurring ? 'Premium per installment (including tax)' : 'Full premium paid (including tax)'}
      disabled={!recurring || !!paidDue} hint={!recurring ? 'Matches the gross premium above.' : paidDue ? 'As paid before submission.' : 'As printed on the policy schedule.'}
      rules={{ required: 'Enter the premium paid', validate: v => Number(v) > 0 || 'Enter an amount above zero' }} />
    {recurring && askTerm && <SelectField control={control} name="paymentTerm" label="Premium payment term" placeholder="Choose the payment term" rules={{ required: 'Choose the premium payment term' }} options={[{ value: 'REGULAR', label: 'Regular pay — throughout policy term' }, { value: 'LIMITED', label: 'Limited pay' }]} />}
    {recurring && askTerm && term === 'LIMITED' && <Field label="Payment term (years from policy inception)" htmlFor="payment-term-years" required error={errors.paymentTermYears?.message}>
      <TextInput id="payment-term-years" placeholder="Enter years" type="number" inputMode="numeric" min={1} max={150} {...register('paymentTermYears', { validate: v => !recurring || term !== 'LIMITED' || (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 150) || 'Enter 1–150 whole years' })} />
    </Field>}
    <DateField control={control} name="currentDueOn" label="Current installment due date" disabled={!!paidDue}
      hint={paidDue ? 'Paid before submission.' : 'The installment being paid now — usually the cover start date.'}
      rules={{ required: 'Enter the due date of the installment being recorded' }} />
    {recurring && <DateField control={control} name="nextDueOn" label="Next premium due date" hint="Suggested from the frequency; check it against the policy."
      rules={{ validate: v => !recurring || !!v || 'Enter the next premium due date' }} />}
  </div>;
}

interface SectionProps extends ScheduleProps {
  /** The frequency already known (the proposal's, or read from the policy copy): followed until the user picks one. */
  frequency?: string;
  /** The premium payment term already known (a life proposal's): followed until the user picks one. */
  term?: { term?: string; years?: string };
  coverStart?: string;
  coverEnd?: string;
  grossPremium?: string;
  /** The payment mode may be left blank (a booking from a policy copy, which does not print it). */
  modeOptional?: boolean;
  /** Reading notes about the premium (mismatch, derived tax…), shown once under the totals. */
  notes?: string[];
}

/**
 * "Premium & payment" on a booking or an issue: the insurer's schedule, what it produces, and how the current
 * installment was paid. Untouched fields follow the policy (cover start, gross premium, frequency) as it is filled.
 */
export function PremiumPaymentSection({ form, recurringAllowed, oneTimeOnly, lob, paidDue, frequency: known, term: knownTerm, coverStart, coverEnd, grossPremium, modeOptional, notes }: SectionProps) {
  const { control, setValue, getFieldState } = form;
  const [frequency, term, years, installment, current, next] = useWatch({ control, name: ['paymentFrequencyCode', 'paymentTerm', 'paymentTermYears', 'instalmentPremium', 'currentDueOn', 'nextDueOn'] });
  const recurring = frequency !== 'SINGLE';
  const untouched = (name: keyof PaymentFormValues) => !getFieldState(name).isDirty;

  useEffect(() => {
    if (known && untouched('paymentFrequencyCode') && (recurringAllowed || known === 'SINGLE')) setValue('paymentFrequencyCode', known);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, recurringAllowed, setValue]);
  useEffect(() => {
    if (hasPremiumPaymentTerm(lob) && knownTerm?.term && knownTerm.term !== 'SINGLE' && untouched('paymentTerm')) setValue('paymentTerm', knownTerm.term);
    if (hasPremiumPaymentTerm(lob) && knownTerm?.years && untouched('paymentTermYears')) setValue('paymentTermYears', knownTerm.years);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knownTerm?.term, knownTerm?.years, lob, setValue]);
  useEffect(() => { if (!recurringAllowed && recurring) setValue('paymentFrequencyCode', 'SINGLE'); }, [recurringAllowed, recurring, setValue]);
  useEffect(() => {
    if (!recurring) setValue('instalmentPremium', grossPremium ?? '');
    else if (paidDue) setValue('instalmentPremium', String(paidDue.amount));
  }, [recurring, grossPremium, paidDue, setValue]);
  useEffect(() => {
    const start = paidDue?.dueOn ?? coverStart;
    if (start && (paidDue || untouched('currentDueOn'))) setValue('currentDueOn', start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coverStart, paidDue, setValue]);
  useEffect(() => {
    const suggested = suggestNextDue(current, frequency);
    if (suggested && untouched('nextDueOn')) setValue('nextDueOn', suggested);
    // The payment is usually made on the due date; never in the future.
    if (current && untouched('paidOn')) setValue('paidOn', current < todayIso() ? current : todayIso());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, frequency, setValue]);

  const dates = useMemo(() => previewDueDates({ paymentFrequencyCode: frequency, paymentTerm: term, paymentTermYears: years, currentDueOn: current, nextDueOn: next }, coverStart, coverEnd),
    [frequency, term, years, current, next, coverStart, coverEnd]);

  return <div className="flex flex-col gap-5 border-t border-line pt-5" aria-labelledby="premium-payment-title">
    <div>
      <h3 id="premium-payment-title" className="font-semibold">Premium payment</h3>
      <p className="text-sm text-muted">Paid directly to the insurance company. Later installments appear in Payments to follow up.</p>
    </div>
    <PremiumScheduleFields form={form} recurringAllowed={recurringAllowed} paidDue={paidDue} oneTimeOnly={oneTimeOnly} lob={lob} />
    <ScheduleSummary dates={dates} installment={installment} recurring={recurring} />
    {!!notes?.length && <p className="text-sm text-muted">{notes.join(' ')}</p>}
    {paidDue ? <p className="rounded-xl bg-rail p-4 text-sm">The current installment of {moneyText(String(paidDue.amount))} was recorded before submission.</p>
      : <section className="flex flex-col gap-4" aria-labelledby="current-payment-title">
        <h4 id="current-payment-title" className="text-sm font-semibold">How the current installment was paid</h4>
        <PaymentDetailsFields form={form} modeOptional={modeOptional} />
      </section>}
  </div>;
}

function ScheduleSummary({ dates, installment, recurring }: { dates?: string[]; installment: string; recurring: boolean }) {
  if (!dates || !Number(installment)) return null;
  const amount = moneyText(installment);
  return <p role="status" className="rounded-xl bg-rail p-4 text-sm">
    {!recurring || dates.length === 1
      ? <>One payment of <strong>{amount}</strong> — nothing more to follow up.</>
      : <><strong>{dates.length} installments</strong> of {amount}, the last due {date(dates[dates.length - 1])}. Reminders start with {date(dates[1])}.</>}
  </p>;
}
