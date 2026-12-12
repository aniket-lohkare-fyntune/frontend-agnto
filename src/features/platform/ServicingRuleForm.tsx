import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { applyProblem } from '../../lib/problem';
import { Badge } from '../../ui/Badge';
import { Facts } from '../../ui/Facts';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { NumberField } from '../../ui/NumberField';
import { SelectField } from '../../ui/SelectField';
import { Switch } from '../../ui/Switch';
import type { GraceCover, RefundBasis, ServicingRule, ServicingRuleInput, ServicingRuleSource } from './api';

export const REFUND_BASIS: Record<RefundBasis, string> = {
  PRO_RATA: 'Pro-rata (exact days)',
  SHORT_PERIOD: 'Short-period scale',
  FREE_LOOK: 'Free-look return',
  INSURER_QUOTED: 'Insurer-quoted amount',
  NONE: 'No refund',
};

export const GRACE_COVER: Record<GraceCover, string> = {
  COVERED: 'Cover continues',
  NOT_COVERED: 'No cover until paid',
  PER_POLICY: 'As per policy wording',
};

const SOURCE: Record<ServicingRuleSource, { label: string; tone: 'brand' | 'neutral' | 'warn' }> = {
  PRODUCT: { label: 'Product', tone: 'brand' },
  LOB_DEFAULT: { label: 'LOB default', tone: 'neutral' },
  NONE: { label: 'No rule', tone: 'warn' },
};

export function RuleSourceBadge({ source }: { source: ServicingRuleSource }) {
  return <Badge tone={SOURCE[source].tone}>{SOURCE[source].label}</Badge>;
}

const days = (n?: number) => (n == null ? 'Not applicable' : `${n} days`);

/** The rule's values as read-only facts. */
export function ServicingRuleFacts({ rule }: { rule: ServicingRule }) {
  return (
    <Facts
      cols={2}
      rows={[
        ['Renewal item opens', rule.renewalWindowDays == null ? 'No renewal items' : `${rule.renewalWindowDays} days before expiry`],
        ['Grace (monthly / other)', rule.graceDaysMonthly == null ? 'No grace' : `${rule.graceDaysMonthly} / ${rule.graceDaysOther} days`],
        ['Cover during grace', rule.graceDaysMonthly == null ? undefined : GRACE_COVER[rule.graceCover]],
        ['Free look', rule.freeLookDays == null ? 'Not applicable' : `${days(rule.freeLookDays)} from document receipt${rule.freeLookOnRenewal ? ', renewals too' : ''}`],
        ['Reinstatement window', rule.reinstatementDays == null ? 'Not applicable' : `${days(rule.reinstatementDays)} after cancellation`],
        ['Revival period', rule.revivalMonths == null ? 'Not applicable' : `${rule.revivalMonths} months`],
        ['Refund bases', rule.refundBases.map((b) => REFUND_BASIS[b]).join(', ')],
      ]}
    />
  );
}

interface Values {
  renewalWindowDays: string;
  graceDaysMonthly: string;
  graceDaysOther: string;
  graceCover: GraceCover;
  freeLookDays: string;
  reinstatementDays: string;
  revivalMonths: string;
  freeLookOnRenewal: boolean;
  refundBases: RefundBasis[];
}

const text = (n?: number) => (n == null ? '' : String(n));
const number = (s: string) => (s.trim() === '' ? undefined : Number(s));
const range = (min: number, max: number) => ({
  validate: (v: unknown) => String(v ?? '').trim() === '' || (Number(v) >= min && Number(v) <= max) || `Between ${min} and ${max}`,
});

/**
 * Edits a servicing rule (a LOB default or a product override). Blank numbers mean "not applicable"; the server
 * checks the rest (409 when someone else saved first).
 */
export function ServicingRuleSheet({
  title,
  rule,
  submitLabel,
  saving,
  onSave,
  onClose,
}: {
  title: string;
  rule: ServicingRule;
  submitLabel: string;
  saving: boolean;
  onSave: (input: ServicingRuleInput) => Promise<unknown>;
  onClose: () => void;
}) {
  const [banner, setBanner] = useState<string>();
  const { control, handleSubmit, setError, watch } = useForm<Values>({
    defaultValues: {
      renewalWindowDays: text(rule.renewalWindowDays),
      graceDaysMonthly: text(rule.graceDaysMonthly),
      graceDaysOther: text(rule.graceDaysOther),
      graceCover: rule.graceCover,
      freeLookDays: text(rule.freeLookDays),
      reinstatementDays: text(rule.reinstatementDays),
      revivalMonths: text(rule.revivalMonths),
      freeLookOnRenewal: rule.freeLookOnRenewal,
      refundBases: rule.refundBases,
    },
  });
  const hasGrace = watch('graceDaysMonthly').trim() !== '' || watch('graceDaysOther').trim() !== '';
  const hasFreeLook = watch('freeLookDays').trim() !== '';

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    if ((v.graceDaysMonthly.trim() === '') !== (v.graceDaysOther.trim() === '')) {
      setError(v.graceDaysMonthly.trim() === '' ? 'graceDaysMonthly' : 'graceDaysOther', { message: 'Give both grace values, or neither' });
      return;
    }
    try {
      await onSave({
        renewalWindowDays: number(v.renewalWindowDays),
        graceDaysMonthly: number(v.graceDaysMonthly),
        graceDaysOther: number(v.graceDaysOther),
        graceCover: v.graceCover,
        freeLookDays: number(v.freeLookDays),
        freeLookOnRenewal: hasFreeLook && v.freeLookOnRenewal,
        reinstatementDays: number(v.reinstatementDays),
        revivalMonths: number(v.revivalMonths),
        refundBases: (Object.keys(REFUND_BASIS) as RefundBasis[]).filter((b) => v.refundBases.includes(b)),
      });
      onClose();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet title={title} submitLabel={submitLabel} onClose={onClose} onSubmit={submit} submitting={saving} banner={banner}>
      <NumberField
        control={control}
        name="renewalWindowDays"
        label="Renewal item opens"
        suffix="days"
        hint="Days before expiry. Leave blank for no renewal items (life continues on the same policy)."
        rules={range(1, 180)}
      />
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 font-medium">Premium grace</legend>
        <div className="grid grid-cols-2 gap-3">
          <NumberField control={control} name="graceDaysMonthly" label="Monthly" suffix="days" rules={range(1, 90)} />
          <NumberField control={control} name="graceDaysOther" label="Other frequencies" suffix="days" rules={range(1, 90)} />
        </div>
        <p className="-mt-2 text-sm text-muted">The last day to pay is the due date plus these days. Leave both blank for no grace.</p>
        {hasGrace && (
          <SelectField
            control={control}
            name="graceCover"
            label="Cover during grace"
            rules={{ required: 'Choose one' }}
            options={(Object.keys(GRACE_COVER) as GraceCover[]).map((c) => ({ value: c, label: GRACE_COVER[c] }))}
          />
        )}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-medium">Free look</legend>
        <NumberField control={control} name="freeLookDays" label="Free-look period" suffix="days" hint="From receipt of the policy document. Leave blank where free look does not apply (motor)." rules={range(1, 60)} />
        {hasFreeLook && (
          <Controller
            control={control}
            name="freeLookOnRenewal"
            render={({ field }) => <Switch label="Renewals get a free look too" hint="Normally only new policies do." checked={field.value} onChange={field.onChange} />}
          />
        )}
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 font-medium">Reinstatement and revival</legend>
        <NumberField control={control} name="reinstatementDays" label="Reinstatement window" suffix="days" hint="Days after a cancellation takes effect that it can still be reinstated. Leave blank where not applicable." rules={range(0, 90)} />
        <NumberField control={control} name="revivalMonths" label="Revival period" suffix="months" hint="Months a lapsed life policy can still be revived. Leave blank where not applicable." rules={range(1, 120)} />
      </fieldset>
      <Controller
        control={control}
        name="refundBases"
        rules={{ validate: (v) => v.length > 0 || 'Choose at least one' }}
        render={({ field, fieldState }) => (
          <Field label="Refund bases allowed" error={fieldState.error?.message}>
            <div className="divide-y divide-line rounded-xl border border-line">
              {(Object.keys(REFUND_BASIS) as RefundBasis[]).map((b) => (
                <label key={b} className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-rail/60">
                  <input
                    type="checkbox"
                    className="size-5 accent-(--brand)"
                    checked={field.value.includes(b)}
                    onChange={() => field.onChange(field.value.includes(b) ? field.value.filter((x) => x !== b) : [...field.value, b])}
                  />
                  {REFUND_BASIS[b]}
                </label>
              ))}
            </div>
          </Field>
        )}
      />
    </FormSheet>
  );
}
