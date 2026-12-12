import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { compact } from '../../../lib/format';
import { applyProblem } from '../../../lib/problem';
import { Alert } from '../../../ui/Alert';
import { Field } from '../../../ui/Field';
import { SelectField } from '../../../ui/SelectField';
import { TextArea } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { useDispositionOptions, useLoseLead } from '../api';
import { FormSheet } from '../../../ui/FormSheet';
import type { ActionFormProps } from './types';

interface Values {
  outcome: string;
  subDispositionId: string;
  notes: string;
}

export function LoseLeadForm({ lead, onClose }: ActionFormProps) {
  const toast = useToast();
  const lose = useLoseLead(lead.id);
  const dispositions = useDispositionOptions(lead.id, 'LOSE');
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, watch, setValue, setError } = useForm<Values>();
  // Loss outcomes only; a detail is required once the tenant has set reasons up for the outcome.
  const reasons = dispositions.data ?? [];
  const outcome = watch('outcome');
  const subs = reasons.find((d) => d.outcome === outcome)?.subDispositions ?? [];
  useEffect(() => setValue('subDispositionId', ''), [outcome, setValue]);

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await lose.mutateAsync(compact({ ...v, notes: v.notes.trim(), version: lead.version }));
      toast('Lead marked as lost');
      onClose();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet title="Mark lead as lost" submitLabel="Mark as lost" danger onClose={onClose} onSubmit={submit} submitting={lose.isPending} banner={banner}>
      <p className="text-sm text-muted">The lead closes and its open follow-up is cancelled. You can reopen it later.</p>
      {dispositions.isSuccess && reasons.length === 0 && (
        <Alert>All loss outcomes are switched off. Ask your admin to turn one on in outcome settings, then try again.</Alert>
      )}
      <SelectField control={control} name="outcome" label="Reason" options={reasons.map((d) => ({ value: d.outcome, label: d.label }))} rules={{ required: 'Choose why the lead was lost' }} />
      {subs.length > 0 && (
        <SelectField control={control} name="subDispositionId" label="Detail" options={subs.map((s) => ({ value: s.id, label: s.label }))} rules={{ required: 'Choose the detail' }} />
      )}
      <Field label="Notes" htmlFor="notes">
        <TextArea id="notes" {...register('notes', { maxLength: 4000 })} />
      </Field>
    </FormSheet>
  );
}
