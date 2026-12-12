import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { problemMessage } from '../../lib/api';
import type { Lob } from '../../lib/enums';
import { FormSheet } from '../../ui/FormSheet';
import { useToast } from '../../ui/Toast';
import { useCorrectSchedule, useDues } from './api';
import { applyPaymentProblem, paymentDefaults, PremiumScheduleFields, scheduleInput, type PaymentFormValues } from './PaymentDetailsFields';
import { previewDueDates } from './schedule';
import { date, moneyText } from '../../lib/format';
import type { PremiumSchedule } from './types';

interface Props {
  caseId: string;
  schedule: PremiumSchedule;
  coverStart?: string;
  coverEnd?: string;
  recurringAllowed: boolean;
  /** Health policies are paid in one go: no frequency to choose. */
  oneTimeOnly?: boolean;
  lob?: Lob;
  onClose: () => void;
}

/**
 * Corrects a mistyped schedule (next due date, installment or term). Installments that already have a payment keep
 * their date and amount; the server refuses a change to them and says which one.
 */
export function EditScheduleSheet({ caseId, schedule, coverStart, coverEnd, recurringAllowed, oneTimeOnly, lob, onClose }: Props) {
  const toast = useToast();
  const save = useCorrectSchedule(caseId);
  const dues = useDues(caseId);
  const [banner, setBanner] = useState<string>();
  const form = useForm<PaymentFormValues>({
    mode: 'onTouched',
    defaultValues: {
      ...paymentDefaults(), paymentFrequencyCode: schedule.paymentFrequencyCode,
      paymentTerm: schedule.paymentTerm === 'SINGLE' ? 'REGULAR' : schedule.paymentTerm,
      paymentTermYears: schedule.paymentTermYears ? String(schedule.paymentTermYears) : '',
      instalmentPremium: String(schedule.instalmentPremium), currentDueOn: schedule.currentDueOn, nextDueOn: schedule.nextDueOn ?? '',
    },
  });
  const values = useWatch({ control: form.control });
  const dates = previewDueDates({ paymentFrequencyCode: values.paymentFrequencyCode ?? '', paymentTerm: values.paymentTerm ?? '', paymentTermYears: values.paymentTermYears,
    currentDueOn: values.currentDueOn ?? '', nextDueOn: values.nextDueOn }, coverStart, coverEnd);
  const paid = (dues.data ?? []).filter((d) => d.paidAmount > 0).length;

  const submit = form.handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await save.mutateAsync(scheduleInput(v));
      toast('Payment schedule corrected');
      onClose();
    } catch (e) {
      applyPaymentProblem(e, form);
      setBanner(problemMessage(e));
    }
  });

  return (
    <FormSheet title="Correct payment schedule" submitLabel="Save schedule" onClose={onClose} onSubmit={submit} submitting={save.isPending} banner={banner}>
      <div className="flex flex-col gap-5">
        <p className="text-sm text-muted">
          Fix the schedule to match the policy. {paid > 0 ? `${paid} paid ${paid === 1 ? 'installment keeps' : 'installments keep'} its date and amount; ` : ''}
          later installments and their reminders follow the new schedule.
        </p>
        <PremiumScheduleFields form={form} recurringAllowed={recurringAllowed} oneTimeOnly={oneTimeOnly} lob={lob} />
        {dates && dates.length > 1 && (
          <p role="status" className="rounded-xl bg-rail p-4 text-sm">
            <strong>{dates.length} installments</strong> of {moneyText(values.instalmentPremium ?? '')}, the last due {date(dates[dates.length - 1])}.
          </p>
        )}
      </div>
    </FormSheet>
  );
}
