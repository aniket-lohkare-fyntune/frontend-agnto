import { Radio, RadioGroup } from '@headlessui/react';
import { useState } from 'react';
import { LOB_INFO } from '../../../lib/enums';
import { moneyText } from '../../../lib/format';
import { Alert } from '../../../ui/Alert';
import { DateInput, todayIso } from '../../../ui/DateField';
import { Field } from '../../../ui/Field';
import { MoneyInput } from '../../../ui/NumberField';
import { Select } from '../../../ui/SelectField';
import { Switch } from '../../../ui/Switch';
import { TextInput } from '../../../ui/TextInput';
import { usePaymentModes } from '../../payments/api';
import { autoGross, grossMatches, premiumCard, premiumFromView, premiumProblems, type PremiumValues } from '../model';
import { Card, CardFooter, useCardContext, useCardHandle, useCardSaver } from './CardShell';

/** Life plans whose extra premium may be a new installment from a date instead of a one-time amount. */
const isInstalmentLife = (lob: string) => lob === 'TERM' || lob === 'INVESTMENT';

/**
 * Premium as the insurer's letter shows it: net and tax typed, gross = net + tax (editable within ₹1). An extra premium may also
 * record what the customer already paid; a refund is expected until it is received. Nothing is calculated here.
 */
export function PremiumCard() {
  const { endorsement } = useCardContext();
  const saver = useCardSaver();
  const change = endorsement.premiumChange;
  const lob = endorsement.policy.lob;
  const life = LOB_INFO[lob]?.group === 'LIFE' && isInstalmentLife(lob);
  const modes = usePaymentModes();
  const [value, setValue] = useState<PremiumValues>(() => premiumFromView(endorsement));
  const [saved, setSaved] = useState(() => JSON.stringify(premiumFromView(endorsement)));
  const [local, setLocal] = useState<Record<string, string>>({});
  // Gross follows net + tax until the person types it.
  const [grossTyped, setGrossTyped] = useState(() => {
    const v = premiumFromView(endorsement);
    return !!v.gross && v.gross !== autoGross(v.net, v.tax);
  });
  const instrument = !!modes.data?.find((m) => m.code === value.modeCode)?.instrumentRequired;
  const financial = change === 'EXTRA' || change === 'REFUND';
  const dirty = () => financial && JSON.stringify(value) !== saved;
  const set = (patch: Partial<PremiumValues>) => {
    setValue((v) => {
      const next = { ...v, ...patch };
      if ('net' in patch || 'tax' in patch) {
        // Clearing both starts over: gross follows again.
        const cleared = !next.net && !next.tax;
        if (cleared) {
          setGrossTyped(false);
          next.gross = '';
        } else if (!grossTyped) next.gross = autoGross(next.net, next.tax) ?? '';
      }
      return next;
    });
    setLocal({});
    saver.setSaved(false);
  };

  const save = async () => {
    const found = premiumProblems(value, { change, life, instrument });
    setLocal(found);
    if (Object.keys(found).length) return false;
    const ok = await saver.run((version) => premiumCard(version, value, change, life));
    if (ok) setSaved(JSON.stringify(value));
    return ok;
  };
  useCardHandle('premium', { dirty, save, showProblem: saver.setProblem });

  if (!financial)
    return (
      <Card id="premium" title="Premium" hint="Premium and payment from the insurer's letter.">
        <p className="text-sm text-muted">The Details card says there is no premium change. If the letter shows extra premium or a refund, change it there.</p>
      </Card>
    );

  const errors = { ...saver.fields, ...local };
  const count = Object.keys(errors).length;
  const extra = change === 'EXTRA';
  const newInstalment = life && extra && value.application === 'NEW_INSTALMENT';
  const mismatch = !grossMatches(value.net, value.tax, value.gross);
  const paidNow = endorsement.premium?.paidNowAmount;
  return (
    <Card id="premium" title={extra ? 'Extra premium' : 'Refund'} hint={extra ? 'What the insurer charges for this change, as printed on its letter.' : 'What the insurer refunds for this change, as printed on its letter.'} saved={saver.saved && !dirty()}>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Net premium" htmlFor="premium-net" required error={errors.netPremium}>
          <MoneyInput id="premium-net" value={value.net} invalid={!!errors.netPremium} onChange={(v) => set({ net: v })} />
        </Field>
        <Field label="Tax" htmlFor="premium-tax" error={errors.taxAmount}>
          <MoneyInput id="premium-tax" value={value.tax} invalid={!!errors.taxAmount} onChange={(v) => set({ tax: v })} />
        </Field>
        <Field label="Gross premium" htmlFor="premium-gross" required error={errors.grossPremium} hint={grossTyped ? 'Typed by you. Net plus tax is ' + (autoGross(value.net, value.tax) ?? '—') + '.' : 'Net plus tax. You can change it by up to ₹1.'}>
          <MoneyInput id="premium-gross" value={value.gross} invalid={!!errors.grossPremium || mismatch} onChange={(v) => { setGrossTyped(true); set({ gross: v }); }} />
        </Field>
      </div>
      {life && extra && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">How is the premium charged?</legend>
          <RadioGroup value={value.application} onChange={(v: PremiumValues['application']) => set({ application: v })} aria-label="How the premium is charged" className="grid gap-2 md:grid-cols-2">
            {([['ONE_TIME', 'One-time amount'], ['NEW_INSTALMENT', 'New installment amount']] as const).map(([v, label]) => (
              <Radio key={v} value={v} className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-line text-sm data-checked:border-brand data-checked:bg-brand-soft data-checked:text-brand-strong data-focus:ring-2 data-focus:ring-brand">{label}</Radio>
            ))}
          </RadioGroup>
          {errors.premiumApplication && <p role="alert" className="text-[13px] text-danger">{errors.premiumApplication}</p>}
        </fieldset>
      )}
      {newInstalment && (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="New installment amount" htmlFor="premium-instalment" required error={errors.newInstalmentAmount}>
            <MoneyInput id="premium-instalment" value={value.instalment} invalid={!!errors.newInstalmentAmount} onChange={(v) => set({ instalment: v })} />
          </Field>
          <Field label="From (the next due date)" htmlFor="premium-instalment-from" required error={errors.newInstalmentFrom} hint="Unpaid dues from this date take the new amount. Paid ones stay as they were.">
            <DateInput id="premium-instalment-from" value={value.instalmentFrom} invalid={!!errors.newInstalmentFrom} onChange={(v) => set({ instalmentFrom: v })} />
          </Field>
        </div>
      )}
      {extra && (
        <div className="flex flex-col gap-4 rounded-xl border border-line p-4">
          <Switch checked={value.paid} onChange={(v) => set({ paid: v })} label="Payment now?" hint="The customer has already paid this to the insurer. Payments go directly to the insurer; brocore only records it." />
          {value.paid && (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Payment mode" htmlFor="premium-mode" required error={errors['paymentNow.paymentModeCode']}>
                  <Select id="premium-mode" value={value.modeCode || null} onChange={(v) => set({ modeCode: v ?? '' })} invalid={!!errors['paymentNow.paymentModeCode']}
                    placeholder={modes.isLoading ? 'Loading modes…' : 'Choose payment mode'} options={(modes.data ?? []).map((m) => ({ value: m.code, label: m.label }))} />
                </Field>
                <Field label="Payment date" htmlFor="premium-paid-on" required error={errors['paymentNow.paidOn']}>
                  <DateInput id="premium-paid-on" value={value.paidOn} max={todayIso()} invalid={!!errors['paymentNow.paidOn']} onChange={(v) => set({ paidOn: v })} />
                </Field>
              </div>
              <Field label="Reference (optional)" htmlFor="premium-ref" error={errors['paymentNow.reference']} hint="UTR, receipt or transaction number.">
                <TextInput id="premium-ref" maxLength={100} value={value.reference} onChange={(e) => set({ reference: e.target.value })} />
              </Field>
              {instrument && (
                <div className="grid gap-4 md:grid-cols-3">
                  <Field label="Cheque / draft number" htmlFor="premium-cheque" required error={errors['paymentNow.chequeNumber']}>
                    <TextInput id="premium-cheque" maxLength={30} value={value.chequeNumber} invalid={!!errors['paymentNow.chequeNumber']} onChange={(e) => set({ chequeNumber: e.target.value })} />
                  </Field>
                  <Field label="Cheque / draft date" htmlFor="premium-cheque-date" required error={errors['paymentNow.chequeDatedOn']}>
                    <DateInput id="premium-cheque-date" value={value.chequeDatedOn} invalid={!!errors['paymentNow.chequeDatedOn']} onChange={(v) => set({ chequeDatedOn: v })} />
                  </Field>
                  <Field label="Bank name" htmlFor="premium-bank" required error={errors['paymentNow.bankName']}>
                    <TextInput id="premium-bank" maxLength={100} value={value.bankName} invalid={!!errors['paymentNow.bankName']} onChange={(e) => set({ bankName: e.target.value })} />
                  </Field>
                </div>
              )}
              {paidNow != null && !dirty() && <p role="status" className="rounded-lg bg-rail px-3 py-2 text-sm">When the insurer approves, <strong>{moneyText(String(paidNow))}</strong> is recorded as paid.</p>}
            </>
          )}
        </div>
      )}
      {!extra && <Alert tone="info">The refund stays expected until the customer receives it. Record it on the approved endorsement.</Alert>}
      <CardFooter onSave={() => void save()} saving={saver.saving} summary={count ? `${count} ${count === 1 ? 'field needs' : 'fields need'} fixing.` : saver.problem?.summary} />
    </Card>
  );
}
