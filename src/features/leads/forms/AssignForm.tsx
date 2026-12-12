import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { compact } from '../../../lib/format';
import { applyProblem } from '../../../lib/problem';
import { ComboField } from '../../../ui/ComboField';
import { Field } from '../../../ui/Field';
import { TextArea } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { assigneeOptions, useAssignLead } from '../api';
import { FormSheet } from '../../../ui/FormSheet';
import type { ActionFormProps } from './types';

export function AssignForm({ lead, onClose }: ActionFormProps) {
  const toast = useToast();
  const assign = useAssignLead(lead.id);
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError } = useForm<{ assigneeUserId: string; reason: string }>();

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await assign.mutateAsync(compact({ assigneeUserId: v.assigneeUserId, reason: v.reason.trim(), version: lead.version }));
      toast('Lead assigned');
      onClose();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet title="Assign lead" submitLabel="Assign lead" onClose={onClose} onSubmit={submit} submitting={assign.isPending} banner={banner}>
      <ComboField
        control={control}
        name="assigneeUserId"
        label="Assign to"
        queryKey={`assignees-${lead.id}`}
        search={(q) => assigneeOptions(lead.id, q)}
        placeholder="Search by name"
        rules={{ required: 'Choose who should own this lead' }}
      />
      <Field label="Reason" htmlFor="reason" hint="Optional, shown in the lead’s history">
        <TextArea id="reason" {...register('reason', { maxLength: 500 })} />
      </Field>
    </FormSheet>
  );
}
