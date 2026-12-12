import { Megaphone, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { MASTER_STATUS, optionsOf, type MasterStatus } from '../../lib/enums';
import { date } from '../../lib/format';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { SelectField } from '../../ui/SelectField';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { FormSheet } from '../../ui/FormSheet';
import { SetupSection } from '../setup/SetupLayout';
import { useAllCampaigns, useAllLeadSources, useSaveCampaign, type Campaign } from './api';
import { MasterList, saveFailed } from './MasterList';

function runs(c: Campaign) {
  if (c.startsOn && c.endsOn) return `${date(c.startsOn)} to ${date(c.endsOn)}`;
  if (c.startsOn) return `From ${date(c.startsOn)}`;
  if (c.endsOn) return `Until ${date(c.endsOn)}`;
  return undefined;
}

export function CampaignsPage() {
  const campaigns = useAllCampaigns();
  const sources = useAllLeadSources();
  const [editing, setEditing] = useState<Campaign | 'new' | null>(null);
  const sourceName = (id?: string) => sources.data?.find((s) => s.id === id)?.name;

  return (
    <SetupSection
      title="Campaigns"
      description="Marketing pushes that leads can be credited to, optionally under a lead source."
      action={
        <Button onClick={() => setEditing('new')}>
          <Plus className="size-4" /> Add campaign
        </Button>
      }
    >
      <MasterList
        query={campaigns}
        empty={{ icon: Megaphone, title: 'No campaigns yet', body: 'Add a campaign to see which pushes bring in business.' }}
        title={(c) => c.name}
        detail={(c) => [sourceName(c.leadSourceId), runs(c)].filter(Boolean).join(', ') || undefined}
        onOpen={setEditing}
      />
      {editing && <CampaignForm campaign={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </SetupSection>
  );
}

interface Values {
  name: string;
  leadSourceId: string;
  startsOn: string;
  endsOn: string;
  status: MasterStatus;
}

function CampaignForm({ campaign, onClose }: { campaign?: Campaign; onClose: () => void }) {
  const toast = useToast();
  const save = useSaveCampaign();
  const sources = useAllLeadSources();
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, formState } = useForm<Values>({
    defaultValues: {
      name: campaign?.name ?? '',
      leadSourceId: campaign?.leadSourceId ?? '',
      startsOn: campaign?.startsOn ?? '',
      endsOn: campaign?.endsOn ?? '',
      status: campaign?.status ?? 'ACTIVE',
    },
  });
  const { errors } = formState;
  // Inactive sources can't take new campaigns, but the current one stays selectable.
  const sourceOptions = (sources.data ?? [])
    .filter((s) => s.status === 'ACTIVE' || s.id === campaign?.leadSourceId)
    .map((s) => ({ value: s.id, label: s.name }));

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      const name = v.name.trim();
      await save.mutateAsync({
        id: campaign?.id,
        name,
        leadSourceId: v.leadSourceId || undefined,
        startsOn: v.startsOn || undefined,
        endsOn: v.endsOn || undefined,
        ...(campaign && { status: v.status, version: campaign.version }),
      });
      toast(campaign ? `${name} saved` : `${name} added`);
      onClose();
    } catch (e) {
      saveFailed(e, { setError, setBanner, onClose, toast });
    }
  });

  return (
    <FormSheet title={campaign ? campaign.name : 'Add a campaign'} submitLabel={campaign ? 'Save changes' : 'Add campaign'} onClose={onClose} onSubmit={submit} submitting={save.isPending} banner={banner}>
      <Field label="Name" htmlFor="name" required error={errors.name?.message}>
        <TextInput id="name" invalid={!!errors.name} {...register('name', { required: 'Enter a name', maxLength: 150 })} />
      </Field>
      <SelectField control={control} name="leadSourceId" label="Lead source" options={sourceOptions} placeholder="None" hint="Optional" />
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Starts on" htmlFor="startsOn" error={errors.startsOn?.message}>
          <TextInput id="startsOn" type="date" {...register('startsOn')} />
        </Field>
        <Field label="Ends on" htmlFor="endsOn" error={errors.endsOn?.message}>
          <TextInput
            id="endsOn"
            type="date"
            invalid={!!errors.endsOn}
            {...register('endsOn', { validate: (end, all) => !end || !all.startsOn || end >= all.startsOn || 'Ends before it starts' })}
          />
        </Field>
      </div>
      {campaign && <SelectField control={control} name="status" label="Status" rules={{ required: true }} options={optionsOf(MASTER_STATUS)} hint="Inactive campaigns can’t be picked for new leads." />}
    </FormSheet>
  );
}
