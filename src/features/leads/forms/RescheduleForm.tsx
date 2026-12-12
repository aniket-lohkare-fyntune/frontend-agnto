import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { applyProblem } from '../../../lib/problem';
import { DateTimeField } from '../../../ui/DateTimeField';
import { Field } from '../../../ui/Field';
import { TextArea } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { useRescheduleFollowUp } from '../api';
import type { FollowUp } from '../types';
import { FormSheet } from '../../../ui/FormSheet';
import type { ActionFormProps } from './types';

export function RescheduleForm({ lead, followUp, onClose }: ActionFormProps & { followUp: FollowUp }) {
  const toast = useToast();
  const reschedule = useRescheduleFollowUp(lead.id);
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, formState } = useForm<{ newDueAt: string; reason: string }>({
    defaultValues: { newDueAt: followUp.dueAt },
  });
  const { errors } = formState;

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await reschedule.mutateAsync({ followUpId: followUp.id, newDueAt: v.newDueAt, reason: v.reason.trim(), version: lead.version });
      toast('Follow-up rescheduled');
      onClose();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet title="Reschedule follow-up" submitLabel="Reschedule" onClose={onClose} onSubmit={submit} submitting={reschedule.isPending} banner={banner}>
      <DateTimeField
        control={control}
        name="newDueAt"
        label="New date and time"
        min={new Date().toISOString()}
        rules={{ required: 'Pick a new time', validate: (v) => new Date(v) > new Date() || 'Pick a time in the future' }}
      />
      <Field label="Reason" htmlFor="reason" error={errors.reason?.message}>
        <TextArea id="reason" placeholder="e.g. Customer travelling, asked to call Monday" {...register('reason', { required: 'Add a reason' })} />
      </Field>
    </FormSheet>
  );
}
