import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { applyProblem } from '../../../lib/problem';
import { Field } from '../../../ui/Field';
import { TextArea } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { useReopenLead } from '../api';
import { FormSheet } from '../../../ui/FormSheet';
import type { ActionFormProps } from './types';

export function ReopenForm({ lead, onClose }: ActionFormProps) {
  const toast = useToast();
  const reopen = useReopenLead(lead.id);
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm<{ reason: string }>();

  const submit = handleSubmit(async ({ reason }) => {
    setBanner(undefined);
    try {
      await reopen.mutateAsync({ reason: reason.trim(), version: lead.version });
      toast('Lead reopened');
      onClose();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet title="Reopen lead" submitLabel="Reopen lead" onClose={onClose} onSubmit={submit} submitting={reopen.isPending} banner={banner}>
      <Field label="Why are you reopening it?" htmlFor="reason" error={formState.errors.reason?.message}>
        <TextArea id="reason" autoFocus {...register('reason', { required: 'Add a reason', maxLength: { value: 500, message: 'Up to 500 characters' } })} />
      </Field>
    </FormSheet>
  );
}
