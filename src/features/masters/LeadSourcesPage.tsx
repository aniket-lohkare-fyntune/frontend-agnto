import { Plus, Radio } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { MASTER_STATUS, optionsOf, type MasterStatus } from '../../lib/enums';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { SelectField } from '../../ui/SelectField';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { FormSheet } from '../../ui/FormSheet';
import { SetupSection } from '../setup/SetupLayout';
import { useAllLeadSources, useSaveLeadSource, type LeadSource } from './api';
import { MasterList, saveFailed } from './MasterList';

export function LeadSourcesPage() {
  const sources = useAllLeadSources();
  const [editing, setEditing] = useState<LeadSource | 'new' | null>(null);

  return (
    <SetupSection
      title="Lead sources"
      description="Where enquiries come from. Agents pick one when they capture a lead."
      action={
        <Button onClick={() => setEditing('new')}>
          <Plus className="size-4" /> Add source
        </Button>
      }
    >
      <MasterList
        query={sources}
        empty={{ icon: Radio, title: 'No lead sources yet', body: 'Add the channels you get enquiries from, like walk-ins, referrals or your website.' }}
        title={(s) => s.name}
        detail={(s) => s.category}
        onOpen={setEditing}
      />
      {editing && <LeadSourceForm source={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </SetupSection>
  );
}

interface Values {
  name: string;
  category: string;
  status: MasterStatus;
}

function LeadSourceForm({ source, onClose }: { source?: LeadSource; onClose: () => void }) {
  const toast = useToast();
  const save = useSaveLeadSource();
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, formState } = useForm<Values>({
    defaultValues: { name: source?.name ?? '', category: source?.category ?? '', status: source?.status ?? 'ACTIVE' },
  });
  const { errors } = formState;

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      const name = v.name.trim();
      await save.mutateAsync({ id: source?.id, name, category: v.category.trim() || undefined, ...(source && { status: v.status, version: source.version }) });
      toast(source ? `${name} saved` : `${name} added`);
      onClose();
    } catch (e) {
      saveFailed(e, { setError, setBanner, onClose, toast });
    }
  });

  return (
    <FormSheet title={source ? source.name : 'Add a lead source'} submitLabel={source ? 'Save changes' : 'Add source'} onClose={onClose} onSubmit={submit} submitting={save.isPending} banner={banner}>
      <Field label="Name" htmlFor="name" required error={errors.name?.message} hint="Must be unique">
        <TextInput id="name" invalid={!!errors.name} {...register('name', { required: 'Enter a name', maxLength: 150 })} />
      </Field>
      <Field label="Group" htmlFor="category" error={errors.category?.message} hint="Optional, for reporting. For example Digital or Offline.">
        <TextInput id="category" {...register('category', { maxLength: 100 })} />
      </Field>
      {source && (
        <SelectField control={control} name="status" label="Status" rules={{ required: true }} options={optionsOf(MASTER_STATUS)} hint="Inactive sources can’t be picked for new leads. Existing leads keep them." />
      )}
    </FormSheet>
  );
}
