import { useMemo, useState } from 'react';
import { Controller, useForm, type Control } from 'react-hook-form';
import { ApiProblem } from '../../lib/api';
import { moneyText } from '../../lib/format';
import { applyProblem } from '../../lib/problem';
import { DateField, todayIso } from '../../ui/DateField';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { MoneyInput, PercentInput } from '../../ui/NumberField';
import { TextArea } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { isStale } from '../cases/api';
import { useSaveBrokerage } from './api';
import { BASIS_LABEL, type Brokerage, type BrokerageBasis, type BrokerageInput } from './types';

interface FormValues {
  lines: { basis: BrokerageBasis; premiumBase: string; ratePercent: string; brokerageAmount: string }[];
  gstRatePercent: string;
  gstAmount: string;
  expectedTotal: string;
  receivedAmount: string;
  receivedOn: string;
  remarks: string;
}

const text = (v?: number | null) => (v == null ? '' : String(v));
const num = (v: string) => (v === '' || v === '.' ? undefined : Number(v));
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function defaults(b: Brokerage): FormValues {
  return {
    // One row per basis the policy's line of business has; a row left empty is not saved.
    lines: b.allowedBases.map((basis) => {
      const l = b.lines.find((x) => x.basis === basis);
      return { basis, premiumBase: text(l?.premiumBase), ratePercent: text(l?.ratePercent), brokerageAmount: l?.amountEntered ? text(l.brokerageAmount) : '' };
    }),
    gstRatePercent: text(b.gstRatePercent),
    // A figure is shown only when it was typed; a worked-out one is left empty so it follows its inputs.
    gstAmount: b.gstAmountEntered ? text(b.gstAmount) : '',
    expectedTotal: b.expectedTotalEntered ? text(b.expectedTotal) : '',
    receivedAmount: b.recorded ? text(b.receivedAmount) : '',
    receivedOn: b.receivedOn ?? '',
    remarks: b.remarks ?? '',
  };
}

/** The amount a line works out to from its base and rate (the server rounds the same way). */
function worked(base: string, rate: string): number | undefined {
  const b = num(base);
  const r = num(rate);
  return b == null || r == null ? undefined : round2((b * r) / 100);
}

function Money({ control, name, label, placeholder, hint, error }: {
  control: Control<FormValues>;
  name: `lines.${number}.premiumBase` | `lines.${number}.brokerageAmount` | 'gstAmount' | 'expectedTotal' | 'receivedAmount';
  label: string;
  placeholder?: string;
  hint?: string;
  error?: string;
}) {
  return (
    <Controller control={control} name={name} render={({ field, fieldState }) => (
      <Field label={label} htmlFor={name} error={fieldState.error?.message ?? error} hint={hint}>
        <MoneyInput id={name} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} placeholder={placeholder} invalid={!!fieldState.error} />
      </Field>
    )} />
  );
}

function Percent({ control, name, label }: { control: Control<FormValues>; name: `lines.${number}.ratePercent` | 'gstRatePercent'; label: string }) {
  return (
    <Controller control={control} name={name} rules={{ validate: (v) => v === '' || Number(v) <= 100 || 'Enter 0 to 100' }} render={({ field, fieldState }) => (
      <Field label={label} htmlFor={name} error={fieldState.error?.message}>
        <PercentInput id={name} ref={field.ref} value={field.value} onChange={field.onChange} onBlur={field.onBlur} decimals={4} invalid={!!fieldState.error} />
      </Field>
    )} />
  );
}

/** Records or changes a policy's brokerage: a row per basis (base, rate, amount), GST, what was received. */
export function BrokerageSheet({ policyId, brokerage, onClose }: { policyId: string; brokerage: Brokerage; onClose: () => void }) {
  const toast = useToast();
  const save = useSaveBrokerage(policyId);
  const [banner, setBanner] = useState<string>();
  // The version this form was opened on: a refetch after a conflict must not let a second Save overwrite the other edit.
  const [opened] = useState({ recorded: brokerage.recorded, version: brokerage.version });
  const [stale, setStale] = useState(false);
  const form = useForm<FormValues>({ defaultValues: useMemo(() => defaults(brokerage), [brokerage]) });
  const { control, register, handleSubmit, setError, watch } = form;
  const v = watch();

  // What the figures add up to as typed, so the user sees the expected total before saving.
  const lineAmounts = v.lines.map((l) => num(l.brokerageAmount) ?? worked(l.premiumBase, l.ratePercent) ?? 0);
  const total = lineAmounts.reduce((a, b) => a + b, 0);
  const gstRate = num(v.gstRatePercent);
  const gst = num(v.gstAmount) ?? (gstRate == null ? 0 : round2((total * gstRate) / 100));
  const expected = num(v.expectedTotal) ?? round2(total + gst);
  const received = num(v.receivedAmount) ?? 0;

  const submit = handleSubmit(async (values) => {
    setBanner(undefined);
    // Empty rows are not sent; `sent[k].i` is the row of a sent line k, to put a server error back on its row.
    const sent = values.lines.map((l, i) => ({ l, i })).filter(({ l }) => l.premiumBase || l.ratePercent || l.brokerageAmount);
    const lines = sent.map(({ l }) => ({
      basis: l.basis,
      premiumBase: l.premiumBase || undefined,
      ratePercent: l.ratePercent || undefined,
      brokerageAmount: l.brokerageAmount || undefined,
    }));
    const body: BrokerageInput = {
      // The version read goes back once something is saved; the first save has none.
      version: opened.recorded ? opened.version : undefined,
      lines,
      gstRatePercent: values.gstRatePercent || undefined,
      gstAmount: values.gstAmount || undefined,
      expectedTotal: values.expectedTotal || undefined,
      receivedAmount: values.receivedAmount || undefined,
      receivedOn: values.receivedOn || undefined,
      remarks: values.remarks.trim() || undefined,
    };
    try {
      await save.mutateAsync(body);
      toast('Brokerage saved');
      onClose();
    } catch (e) {
      if (isStale(e)) {
        setStale(true);
        setBanner('The brokerage was changed by someone else. Close this form and open it again to edit the latest.');
        return;
      }
      // A line error names the sent line k; the form row is sent[k].i. A basis error has no field of its own.
      const basis = e instanceof ApiProblem ? e.errors.find((x) => /^lines\[\d+\]\.basis$/.test(x.field)) : undefined;
      const message = applyProblem(e, setError, (field) => field.replace(/^lines\[(\d+)\]/, (_, k) => `lines[${sent[Number(k)]?.i ?? k}]`));
      setBanner(basis ? basis.message : message);
    }
  });

  return (
    <FormSheet title="Brokerage" submitLabel="Save brokerage" wide onClose={onClose} onSubmit={submit} submitting={save.isPending} submitDisabled={stale} banner={banner}
      footerNote={`Expected ${moneyText(String(expected))} · received ${moneyText(String(received))} · outstanding ${moneyText(String(round2(expected - received)))}`}>
      <p className="text-sm text-muted">
        The brokerage the insurer owes for this policy. Leave an amount empty to work it out from the premium and rate; type one to keep it as entered.
      </p>
      {brokerage.allowedBases.map((basis, i) => {
        const l = v.lines[i];
        const computed = l ? worked(l.premiumBase, l.ratePercent) : undefined;
        return (
          <fieldset key={basis} className="flex flex-col gap-3 rounded-xl border border-line p-4">
            <legend className="px-1 text-sm font-semibold">{BASIS_LABEL[basis]}</legend>
            <div className="grid gap-4 md:grid-cols-3">
              <Money control={control} name={`lines.${i}.premiumBase`} label="Premium" />
              <Percent control={control} name={`lines.${i}.ratePercent`} label="Rate" />
              <Money control={control} name={`lines.${i}.brokerageAmount`} label="Brokerage"
                placeholder={computed == null ? undefined : String(computed)} hint={computed != null && !l?.brokerageAmount ? `Works out to ${moneyText(String(computed))}` : undefined} />
            </div>
          </fieldset>
        );
      })}
      <div className="grid gap-4 md:grid-cols-3">
        <Percent control={control} name="gstRatePercent" label="GST rate" />
        <Money control={control} name="gstAmount" label="GST amount" placeholder={gstRate == null ? undefined : String(gst)} />
        <Money control={control} name="expectedTotal" label="Expected total" placeholder={String(expected)} hint="Lines plus GST unless you enter it" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Money control={control} name="receivedAmount" label="Received" />
        <DateField control={control} name="receivedOn" label="Received on" max={todayIso()} />
      </div>
      <Field label="Remarks" htmlFor="brokerage-remarks">
        <TextArea id="brokerage-remarks" maxLength={500} {...register('remarks')} />
      </Field>
    </FormSheet>
  );
}
