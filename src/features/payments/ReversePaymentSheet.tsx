import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { date, moneyText } from '../../lib/format';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { TextArea, TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { useReversePayment } from './api';
import type { Payment } from './types';

/**
 * A bounced cheque (S8.3): the payment is reversed with the bounce reason, and the dues it settled reopen. The case
 * itself does not move.
 */
export function ReversePaymentSheet({ caseId, payment, onClose }: { caseId: string; payment: Payment; onClose: () => void }) {
  const toast = useToast();
  const reverse = useReversePayment(caseId);
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm<{ note: string; externalReference: string }>({ defaultValues: { note: '', externalReference: '' } });

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await reverse.mutateAsync({ paymentId: payment.id, note: v.note.trim(), externalReference: v.externalReference.trim() || undefined });
      toast(`${payment.paymentModeLabel ?? 'Payment'} of ${moneyText(String(payment.amount))} reversed`);
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'NOTE_REQUIRED') setError('note', { type: 'server', message: e.message });
      else if (e instanceof ApiProblem && e.code === 'PAYMENT_ALREADY_REVERSED') setBanner('This payment was already reversed — the list is refreshed.');
      else setBanner(problemMessage(e));
    }
  });

  const instrument = [payment.chequeNumber && `no. ${payment.chequeNumber}`, payment.bankName].filter(Boolean).join(', ');
  return (
    <FormSheet title="Reverse payment" submitLabel="Reverse payment" danger onClose={onClose} onSubmit={submit} submitting={reverse.isPending} banner={banner}>
      <p className="text-sm text-muted">
        {payment.paymentModeLabel ?? payment.paymentModeCode ?? 'Payment (mode not recorded)'} {instrument && `(${instrument}) `}of <span className="font-semibold text-ink">{moneyText(String(payment.amount))}</span>, paid {date(payment.paidOn)}. The installments it settled show as unpaid again; the proposal or policy stays as it is.
      </p>
      <Field label="Why it bounced" htmlFor="reverse-note" required error={formState.errors.note?.message}>
        <TextArea id="reverse-note" placeholder="Explain why the payment was reversed" rows={3} maxLength={1000} invalid={!!formState.errors.note} {...register('note', { validate: (v) => !!v.trim() || 'Say why the payment is reversed' })} />
      </Field>
      <Field label="Bank return reference (optional)" htmlFor="reverse-reference">
        <TextInput id="reverse-reference" placeholder="Enter reversal reference" maxLength={100} autoComplete="off" {...register('externalReference')} />
      </Field>
    </FormSheet>
  );
}
