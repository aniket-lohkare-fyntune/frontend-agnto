import { useMemo, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { ApiProblem } from '../../lib/api';
import { Button } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { DateField } from '../../ui/DateField';
import { Facts } from '../../ui/Facts';
import { FileDropField, type UploadedFile } from '../../ui/FileDrop';
import { useObjectUrl } from '../../ui/fileChecks';
import { MoneyField, NumberField, PercentField } from '../../ui/NumberField';
import { OptionSelectField, type OptionValue } from '../../ui/OptionSelect';
import { PageHeader } from '../../ui/PageHeader';
import { PdfPreview } from '../../ui/PdfPreview';
import { ProgressBar } from '../../ui/ProgressBar';
import { RepeatableCards } from '../../ui/RepeatableCards';
import { SaveIndicator, type SaveState } from '../../ui/SaveIndicator';
import { SearchSelectField, type SearchOption } from '../../ui/SearchSelect';
import { Section } from '../../ui/Section';
import { StageTrack } from '../../ui/StageTrack';
import { Stepper } from '../../ui/Stepper';
import { Tabs } from '../../ui/Tabs';
import { TextInput } from '../../ui/TextInput';
import { Field } from '../../ui/Field';
import { applyFormProblem } from '../forms/api';
import { fakeFetchOptions, fakeUpload, HEALTH_PROPOSAL, PRIVATE_CAR_PROPOSAL, SAMPLE_VALUES, samplePdf } from '../forms/fixtures';
import { RegistryForm, type RegistryFormMode } from '../forms/RegistryForm';
import type { FormAction, FormDefinition, FormValues } from '../forms/types';
import { emptyValues, toFormPayload } from '../forms/values';

/** Dev-only (`import.meta.env.DEV`): every shared control, and a registry form driven by the fixtures. */
export function UiShowcasePage() {
  return (
    <main className="mx-auto max-w-6xl px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-10 md:px-8 md:pt-8">
      <PageHeader title="UI controls" subtitle="Dev only. Shared controls and the registry form renderer, with no backend." />
      <Tabs
        tabs={[
          { label: 'Registry form', content: <RegistryDemo /> },
          { label: 'Controls', content: <ControlsDemo /> },
          { label: 'Display', content: <DisplayDemo /> },
        ]}
      />
    </main>
  );
}

// ---------------------------------------------------------------------------------------------------------------

const FIXTURES: Record<string, FormDefinition> = { PRIVATE_CAR: PRIVATE_CAR_PROPOSAL, HEALTH: HEALTH_PROPOSAL };

function RegistryDemo() {
  const [lob, setLob] = useState<'PRIVATE_CAR' | 'HEALTH'>('PRIVATE_CAR');
  const [mode, setMode] = useState<'auto' | RegistryFormMode>('auto');
  const [action, setAction] = useState<FormAction>('SUBMIT');
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-xl bg-rail p-4 md:flex-row md:flex-wrap md:items-center md:gap-6">
        <ChipGroup label="Form" value={lob} onChange={setLob} options={[{ value: 'PRIVATE_CAR', label: 'Private car' }, { value: 'HEALTH', label: 'Health' }]} />
        <ChipGroup label="Layout" value={mode} onChange={setMode} options={[{ value: 'auto', label: 'Auto' }, { value: 'wizard', label: 'Wizard' }, { value: 'long', label: 'Long' }]} />
        <ChipGroup label="Action" value={action} onChange={setAction} options={[{ value: 'SAVE', label: 'Save' }, { value: 'SUBMIT', label: 'Submit' }, { value: 'ISSUE', label: 'Issue' }]} />
      </div>
      <RegistryDemoForm key={lob} def={FIXTURES[lob]} mode={mode === 'auto' ? undefined : mode} action={action} />
    </div>
  );
}

function RegistryDemoForm({ def, mode, action }: { def: FormDefinition; mode?: RegistryFormMode; action: FormAction }) {
  const form = useForm<FormValues>({ defaultValues: emptyValues(def, SAMPLE_VALUES), mode: 'onTouched' });
  const [payload, setPayload] = useState<string>();
  const [save, setSave] = useState<SaveState>({ status: 'idle' });

  const autosave = (code: string) => {
    setSave({ status: 'saving' });
    setTimeout(() => setSave(code === 'NOMINEE' ? { status: 'error' } : { status: 'saved', at: new Date() }), 700);
  };

  const serverErrors = () => {
    const errors =
      def.lob === 'HEALTH'
        ? [
            { field: 'INSURED_MEMBER[0].member_dob', message: 'Must be on or before today' },
            { field: 'INSURED_MEMBER', message: 'SELF can be added only once' },
            { field: 'PREMIUM.total_premium', message: 'Total must equal base premium plus GST' },
          ]
        : [
            { field: 'VEHICLE.registration_number', message: 'This registration is already on an open case' },
            { field: 'VEHICLE.engine_number', message: 'Enter the engine number' },
            { field: 'PREMIUM.total_premium', message: 'Total must equal OD + TP + GST' },
          ];
    applyFormProblem(new ApiProblem(422, { title: 'Validation failed', code: 'VALIDATION_FAILED', errors }), form.setError);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void form.trigger()}>
          Validate all
        </Button>
        <Button variant="secondary" onClick={serverErrors}>
          Simulate server 422
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            form.clearErrors();
          }}
        >
          Clear errors
        </Button>
        <Button variant="secondary" onClick={() => setPayload(JSON.stringify(toFormPayload(def, form.getValues()), null, 2))}>
          Show payload
        </Button>
      </div>
      <RegistryForm
        definition={def}
        form={form}
        action={action}
        mode={mode}
        fetchOptions={fakeFetchOptions}
        uploadFile={(file, onProgress, signal) => fakeUpload(file, onProgress, signal)}
        onSectionLeave={autosave}
        status={<SaveIndicator state={save} onRetry={() => autosave('retry')} />}
        onFinish={() => void form.trigger()}
        finishLabel="Review"
        footerClassName="bottom-0"
      />
      {payload && (
        <Section title="Payload" description="What each section would send (`toFormPayload`).">
          <pre className="max-h-96 overflow-auto rounded-lg bg-rail p-3 text-[12px]">{payload}</pre>
        </Section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------

interface DemoValues {
  lob: string;
  make: OptionValue | null;
  model: OptionValue | null;
  insurer: OptionValue | null;
  start: string;
  premium: string;
  seats: string;
  discount: string;
  files: UploadedFile[];
  drivers: { name: string; licence: string }[];
}

const LOBS: SearchOption[] = [
  { value: 'PRIVATE_CAR', label: 'Private car', group: 'Motor' },
  { value: 'TWO_WHEELER', label: 'Two-wheeler', group: 'Motor' },
  { value: 'GCV', label: 'Goods carrying vehicle', group: 'Motor', description: 'Trucks, pick-ups, tempos' },
  { value: 'HEALTH', label: 'Health', group: 'Health' },
  { value: 'SUPER_TOP_UP', label: 'Super top-up', group: 'Health' },
  { value: 'PA', label: 'Personal accident', group: 'Health' },
  { value: 'TERM', label: 'Term life', group: 'Life' },
  { value: 'FIRE', label: 'Fire and allied perils', group: 'Commercial' },
];

function ControlsDemo() {
  const form = useForm<DemoValues>({
    defaultValues: { lob: '', make: null, model: null, insurer: null, start: '', premium: '1250000.5', seats: '', discount: '', files: [], drivers: [{ name: '', licence: '' }] },
    mode: 'onTouched',
  });
  const { control, register, watch } = form;
  const make = watch('make');
  const values = watch();

  return (
    <div>
      <Section title="SearchSelect" description="Local list, grouped, clearable.">
        <SearchSelectField control={control} name="lob" label="Line of business" options={LOBS} />
      </Section>
      <Section title="OptionSelect" description="Server-backed and debounced. Empty masters let you keep what you typed; a new make clears the model.">
        <div className="grid gap-4 md:grid-cols-2">
          <OptionSelectField control={control} name="make" label="Make" source="VEHICLE_MAKE" fetchOptions={(q, p) => fakeFetchOptions('VEHICLE_MAKE', q, p)} />
          <OptionSelectField
            control={control}
            name="model"
            label="Model"
            source="VEHICLE_MODEL"
            parent={make?.id ?? make?.text ?? null}
            resetOnParentChange
            fetchOptions={(q, p) => fakeFetchOptions('VEHICLE_MODEL', q, p)}
          />
          <OptionSelectField control={control} name="insurer" label="Insurer" source="INSURER" rules={{ required: 'Choose the insurer' }} fetchOptions={(q, p) => fakeFetchOptions('INSURER', q, p)} />
        </div>
      </Section>
      <Section title="Dates and numbers">
        <div className="grid gap-4 md:grid-cols-2">
          <DateField control={control} name="start" label="Cover starts" min="today" max="today+90d" hint="Today to 90 days ahead" />
          <MoneyField control={control} name="premium" label="Premium" hint="Held as a string; formatted when you leave the field" />
          <NumberField control={control} name="seats" label="Seating capacity" suffix="seats" />
          <PercentField control={control} name="discount" label="Discount" rules={{ validate: (v) => !v || Number(v) <= 100 || 'At most 100%' }} />
        </div>
      </Section>
      <Section title="FileDrop" description="Drag, browse or (on phones) the camera. Name a file “fail…” to see retry.">
        <FileDropField control={control} name="files" label="Documents" upload={fakeUpload} accept="image/*,application/pdf" capture maxBytes={5 * 1024 * 1024} maxFiles={4} />
      </Section>
      <Section title="RepeatableCards" description="Remove asks first when a card has data; min 1, max 3.">
        <RepeatableCards
          control={control}
          name="drivers"
          newItem={() => ({ name: '', licence: '' })}
          title={(d, i) => d?.name || `Driver ${i + 1}`}
          itemNoun="driver"
          min={1}
          max={3}
          renderItem={(i) => (
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Name" htmlFor={`drivers.${i}.name`}>
                <TextInput id={`drivers.${i}.name`} {...register(`drivers.${i}.name`)} />
              </Field>
              <Field label="Licence number" htmlFor={`drivers.${i}.licence`}>
                <TextInput id={`drivers.${i}.licence`} {...register(`drivers.${i}.licence`)} />
              </Field>
            </div>
          )}
        />
      </Section>
      <Section title="Form values">
        <pre className="max-h-72 overflow-auto rounded-lg bg-rail p-3 text-[12px]">{JSON.stringify(values, null, 2)}</pre>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------

const STEPS = ['Proposal', 'Submitted', 'Underwriting', 'Issued'].map((label) => ({ key: label, label }));

function DisplayDemo() {
  const [step, setStep] = useState(1);
  const [progress, setProgress] = useState(40);
  const pdf = useMemo(() => samplePdf(), []);
  const pdfUrl = useObjectUrl(pdf);
  const states: SaveState[] = [
    { status: 'idle' },
    { status: 'saving' },
    { status: 'saved', at: new Date() },
    { status: 'error' },
    { status: 'offline' },
  ];

  return (
    <div>
      <Section title="Stepper" description="Chevrons on desktop, “Step 2 of 4” on phones.">
        <Stepper steps={STEPS} current={step} label="Case stage" onStepClick={setStep} />
        <Stepper steps={STEPS.map((s, i) => (i === 2 ? { ...s, status: 'blocked' as const } : s))} current={1} label="Blocked example" />
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))}>
            Back
          </Button>
          <Button variant="secondary" onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>
            Next
          </Button>
        </div>
        <StageTrack stage="QUOTED" />
        <StageTrack stage="PROPOSAL" reached={['OPEN', 'PROPOSAL']} />
        <StageTrack stage="LOST" stageBeforeClose="CONTACTED" />
      </Section>
      <Section title="ProgressBar">
        <ProgressBar value={progress} label="Demo progress" valueText={`${progress}%`} />
        <input type="range" min={0} max={100} value={progress} onChange={(e) => setProgress(Number(e.target.value))} aria-label="Progress" className="accent-brand" />
      </Section>
      <Section title="SaveIndicator">
        <div className="flex flex-col gap-1">
          {states.map((s) => (
            <SaveIndicator key={s.status} state={s} onRetry={() => {}} />
          ))}
        </div>
      </Section>
      <Section title="Facts">
        <Facts
          rows={[
            ['Insurer', 'HDFC ERGO'],
            ['Policy number', '2311 2034 5566 0001'],
            ['Premium', '₹12,450'],
            ['Nominee', undefined],
          ]}
        />
      </Section>
      <Section title="PdfPreview" description="Native viewer; phones get the open/download fallback.">{pdfUrl ? <PdfPreview url={pdfUrl} name="sample-policy.pdf" contentType="application/pdf" /> : <Placeholder />}</Section>
    </div>
  );
}

const Placeholder = (): ReactNode => <p className="text-sm text-muted">Preparing…</p>;
