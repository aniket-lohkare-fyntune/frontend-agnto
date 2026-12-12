import { useEffect } from 'react';
import { useFormContext, type FieldValues } from 'react-hook-form';
import { SelectField } from '../../ui/SelectField';
import { useCampaigns, useLeadSources } from './api';

/** Lead source, then the campaigns that belong to it. */
export function SourceFields({ prefix = '' }: { prefix?: string }) {
  const { control, watch, setValue, getValues } = useFormContext<FieldValues>();
  const sources = useLeadSources();
  const campaigns = useCampaigns();
  const sourceId: string | undefined = watch(`${prefix}leadSourceId`);
  const options = (campaigns.data ?? []).filter((c) => c.leadSourceId === sourceId);

  useEffect(() => {
    if (!campaigns.data) return;
    const current = getValues(`${prefix}campaignId`);
    if (current && !options.some((c) => c.id === current)) setValue(`${prefix}campaignId`, '');
  }, [sourceId, campaigns.data]);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <SelectField control={control} name={`${prefix}leadSourceId`} label="Lead source" options={(sources.data ?? []).map((s) => ({ value: s.id, label: s.name }))} />
      <SelectField
        control={control}
        name={`${prefix}campaignId`}
        label="Campaign"
        options={options.map((c) => ({ value: c.id, label: c.name }))}
        disabled={!sourceId || options.length === 0}
        hint={sourceId && options.length === 0 ? 'No active campaigns for this source' : undefined}
      />
    </div>
  );
}
