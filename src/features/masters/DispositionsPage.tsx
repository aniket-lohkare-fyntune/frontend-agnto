import { MessagesSquare } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { problemMessage } from '../../lib/api';
import { ACTIVITY, MASTER_STATUS, optionsOf, type MasterStatus } from '../../lib/enums';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { SelectField } from '../../ui/SelectField';
import { TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { FormSheet } from '../../ui/FormSheet';
import { SetupSection } from '../setup/SetupLayout';
import { useAllDispositions, useSaveDisposition, useSaveSubDisposition, type Disposition, type SubDisposition } from './api';
import { MasterList, saveFailed } from './MasterList';

function effect(d: Disposition) {
  if (d.loss) return 'Closes as lost';
  if (d.targetStage === 'CONTACTED') return 'Moves to Contacted';
  if (d.targetStage === 'QUOTED') return 'Moves to Quoted';
  return 'Keeps the stage';
}

/** "Calls, WhatsApp"; NOTE only carries a loss recorded without a contact, so it isn't listed. */
const usedFor = (d: Disposition) =>
  d.activityTypes
    .filter((t) => t !== 'NOTE')
    .map((t) => ACTIVITY[t])
    .join(', ');

function describe(d: Disposition) {
  const parts: string[] = [`For ${usedFor(d)}`, effect(d).toLowerCase()];
  if (d.requiresFollowUp) parts.push('asks for a follow-up');
  const reasons = d.subDispositions.filter((s) => s.status === 'ACTIVE').length;
  if (reasons) parts.push(`${reasons} ${d.loss ? (reasons === 1 ? 'loss reason' : 'loss reasons') : reasons === 1 ? 'reason' : 'reasons'}`);
  return parts.join(', ');
}

export function DispositionsPage() {
  const dispositions = useAllDispositions();
  const [editing, setEditing] = useState<string | null>(null);
  // Read the open one from the live list so reason changes show at once.
  const open = dispositions.data?.find((d) => d.outcome === editing);

  return (
    <SetupSection
      title="Outcomes"
      description="What agents choose when they log a call, meeting, email or WhatsApp; each outcome is offered only for the kinds of activity it fits. What it does is the same for everyone; you can rename it, switch it off and add your own reasons."
    >
      <MasterList
        // Outcomes are keyed by their code.
        query={{ ...dispositions, data: dispositions.data?.map((d) => ({ ...d, id: d.outcome })) }}
        empty={{ icon: MessagesSquare, title: 'No outcomes', body: 'Outcomes come from the platform.' }}
        title={(d) => d.label}
        detail={describe}
        trailing={(d) => d.loss && <Badge tone="danger">Loss</Badge>}
        onOpen={(d) => setEditing(d.outcome)}
      />
      {open && <DispositionForm key={open.outcome} disposition={open} onClose={() => setEditing(null)} />}
    </SetupSection>
  );
}

interface Values {
  label: string;
  status: MasterStatus;
}

function DispositionForm({ disposition: d, onClose }: { disposition: Disposition; onClose: () => void }) {
  const toast = useToast();
  const save = useSaveDisposition();
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, formState } = useForm<Values>({
    defaultValues: { label: d.label === d.platformLabel ? '' : d.label, status: d.status },
  });
  const { errors } = formState;

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      const saved = await save.mutateAsync({ outcome: d.outcome, label: v.label.trim() || undefined, status: v.status, version: d.version });
      toast(`${saved.label} saved`);
      onClose();
    } catch (e) {
      saveFailed(e, { setError, setBanner, onClose, toast });
    }
  });

  return (
    <FormSheet title={d.label} submitLabel="Save changes" onClose={onClose} onSubmit={submit} submitting={save.isPending} banner={banner}>
      <div>
        <p className="mb-1 text-sm font-medium">What it does</p>
        <p className="text-sm text-muted">
          {describe({ ...d, subDispositions: [] })}. {d.reached ? 'Counts as reaching the customer.' : 'Counts as not reaching the customer.'}
        </p>
      </div>
      <Field label="Your label" htmlFor="label" error={errors.label?.message} hint={`Leave empty to use “${d.platformLabel}”`}>
        <TextInput id="label" placeholder={d.platformLabel} invalid={!!errors.label} {...register('label', { maxLength: 100 })} />
      </Field>
      <SelectField control={control} name="status" label="Status" rules={{ required: true }} options={optionsOf(MASTER_STATUS)} hint="Inactive outcomes can’t be picked for new activity. Past activity keeps them." />

      <SubDispositions disposition={d} />
    </FormSheet>
  );
}

/** Reasons under an outcome; once a loss outcome has any, agents must pick one. Each one saves on its own. */
function SubDispositions({ disposition: d }: { disposition: Disposition }) {
  const toast = useToast();
  const save = useSaveSubDisposition();
  const [label, setLabel] = useState('');

  const add = () => {
    if (!label.trim()) return;
    save.mutate(
      { outcome: d.outcome, label: label.trim() },
      {
        onSuccess: () => {
          toast(`${label.trim()} added`);
          setLabel('');
        },
        onError: (e) => toast(problemMessage(e), 'error'),
      },
    );
  };

  const toggle = (s: SubDisposition) =>
    save.mutate(
      { outcome: d.outcome, id: s.id, label: s.label, status: s.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE', version: s.version },
      { onError: (e) => toast(problemMessage(e), 'error') },
    );

  return (
    <section className="flex flex-col gap-3 border-t border-line pt-5">
      <div>
        <h3 className="font-semibold">{d.loss ? 'Loss reasons' : 'Reasons'}</h3>
        <p className="text-sm text-muted">{d.loss ? 'Once you add reasons, agents must pick one when they mark a lead lost.' : 'Optional detail agents can add to this outcome.'}</p>
      </div>
      {d.subDispositions.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {d.subDispositions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-3 py-2">
              <span className={`flex-1 ${s.status === 'INACTIVE' ? 'text-muted line-through' : ''}`}>{s.label}</span>
              <Button variant="ghost" onClick={() => toggle(s)} disabled={save.isPending}>
                {s.status === 'ACTIVE' ? 'Retire' : 'Restore'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <Field label="New reason" htmlFor="newReason" className="flex-1">
          <TextInput
            id="newReason"
            value={label}
            maxLength={100}
            placeholder={d.loss ? 'For example: bought elsewhere' : 'For example: wants a callback after 6 pm'}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
          />
        </Field>
        <Button variant="secondary" size="lg" onClick={add} loading={save.isPending} disabled={!label.trim()}>
          Add
        </Button>
      </div>
    </section>
  );
}
