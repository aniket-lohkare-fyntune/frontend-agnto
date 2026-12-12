import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { PRIORITY, optionsOf, type Priority } from '../../../lib/enums';
import { applyProblem } from '../../../lib/problem';
import { ChipGroup } from '../../../ui/ChipGroup';
import { useToast } from '../../../ui/Toast';
import { useSetPriority } from '../api';
import { FormSheet } from '../../../ui/FormSheet';
import type { ActionFormProps } from './types';

export function PriorityForm({ lead, onClose }: ActionFormProps) {
  const toast = useToast();
  const setPriority = useSetPriority(lead.id);
  const [banner, setBanner] = useState<string>();
  const { handleSubmit, watch, setValue, setError } = useForm<{ priority: Priority }>({
    defaultValues: { priority: lead.priority },
  });
  const priority = watch('priority');

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await setPriority.mutateAsync({ priority: v.priority, version: lead.version });
      toast('Priority updated');
      onClose();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet title="Change priority" submitLabel="Save priority" onClose={onClose} onSubmit={submit} submitting={setPriority.isPending} banner={banner}>
      <ChipGroup<Priority> label="Priority" value={priority} onChange={(p) => setValue('priority', p)} options={optionsOf(PRIORITY)} />
    </FormSheet>
  );
}
