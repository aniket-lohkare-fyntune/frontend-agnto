import { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { date, moneyText } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { FormSheet } from '../../ui/FormSheet';
import { SelectField } from '../../ui/SelectField';
import { useToast } from '../../ui/Toast';
import { newIdempotencyKey } from '../cases/api';
import { PaymentDetailsFields, applyPaymentProblem, paymentDefaults, paymentInput, type PaymentFormValues } from './PaymentDetailsFields';
import { useDues, useRecordInstalment } from './api';
import type { PremiumDue } from './types';

interface Props { caseId: string; label: string; dueId?: string; onClose: () => void; onRecorded?: () => void }

function unpaidInPaymentOrder(dues: PremiumDue[]) {
  return dues.filter(due => due.outstandingAmount > 0).sort((a, b) =>
    a.dueOn.localeCompare(b.dueOn) || Number(!!a.endorsementId) - Number(!!b.endorsementId) ||
    a.instalmentNumber - b.instalmentNumber);
}

/** Records one full installment directly to the insurer. The server owns its amount and allocation. */
export function RecordPaymentSheet({ caseId, label, dueId, onClose, onRecorded }: Props) {
  const toast = useToast();
  const dues = useDues(caseId);
  const record = useRecordInstalment(caseId);
  const form = useForm<PaymentFormValues>({ defaultValues: { ...paymentDefaults(), dueId: dueId ?? '' } });
  const selectedId = form.watch('dueId');
  const unpaid = unpaidInPaymentOrder(dues.data ?? []);
  const selected = unpaid.find(d => d.id === selectedId);
  // Opened for one installment (from Payments) that someone has paid since.
  const alreadyPaid = !!dueId && !!dues.data && !unpaid.some(d => d.id === dueId);
  const [banner, setBanner] = useState<string>();
  const attempt = useRef({ key: newIdempotencyKey(), body: '', answered: false });
  useEffect(() => {
    if (!form.getValues('dueId') && unpaid.length) form.setValue('dueId', unpaid[0].id);
  }, [dues.data, form]);
  const submit = form.handleSubmit(async values => {
    if (!selected) return;
    setBanner(undefined);
    const body = paymentInput(values);
    const json = JSON.stringify({ dueId: selected.id, body });
    if (attempt.current.answered && attempt.current.body !== json) attempt.current = { key: newIdempotencyKey(), body: '', answered: false };
    attempt.current.body = json;
    try {
      const ledger = await record.mutateAsync({ dueId: selected.id, body, key: attempt.current.key });
      const [next] = unpaidInPaymentOrder(ledger.dues);
      toast(next ? `Payment recorded · next installment ${moneyText(String(next.outstandingAmount))} due ${date(next.dueOn)}` : 'Payment recorded · every installment is paid');
      onRecorded?.(); onClose();
    } catch (e) {
      attempt.current.answered = e instanceof ApiProblem;
      applyPaymentProblem(e, form);
      setBanner(problemMessage(e));
    }
  });
  return <FormSheet title="Record payment" submitLabel="Record payment" wide onClose={onClose} onSubmit={submit}
    submitting={record.isPending} submitDisabled={!selected || dues.isLoading || !!dues.error} banner={banner}
    footerNote={label}>
    {dues.error && <Alert>{problemMessage(dues.error)}</Alert>}
    {alreadyPaid ? <Alert tone="info">This installment is already paid. Close this form to see the payments list as it is now.</Alert>
      : !dues.isLoading && !dues.error && !unpaid.length && <p className="text-sm text-muted">All installments are paid.</p>}
    {!alreadyPaid && <div className="flex flex-col gap-4">
      {unpaid.length > 0 && (
        <SelectField control={form.control} name="dueId" label="Installment" placeholder="Choose the installment" disabled={!!dueId}
          options={unpaid.map(d => ({ value: d.id, label: `${date(d.dueOn)} · ${moneyText(String(d.outstandingAmount))}` }))}
          rules={{ required: 'Choose an installment' }} />
      )}
      {selected && (
        <p className="flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-sm">
          <Info className="size-4 shrink-0 text-brand" aria-hidden />
          <span className="flex-1">Full amount paid to insurer</span>
          <strong className="rounded-md bg-canvas/60 px-2 tabular-nums">{moneyText(String(selected.outstandingAmount))}</strong>
        </p>
      )}
      <PaymentDetailsFields form={form} compact instrumentDateOptional />
    </div>}
  </FormSheet>;
}
