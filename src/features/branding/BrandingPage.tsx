import { useState } from 'react';
import { useAuth, useMe } from '../../lib/auth';
import { problemMessage } from '../../lib/api';
import { Alert } from '../../ui/Alert';
import { Field } from '../../ui/Field';
import { LogoPicker } from '../../ui/LogoPicker';
import { SaveIndicator, type SaveState } from '../../ui/SaveIndicator';
import { Select, type Option } from '../../ui/SelectField';
import { Spinner } from '../../ui/Spinner';
import { useToast } from '../../ui/Toast';
import { SetupSection } from '../setup/SetupLayout';
import { DEFAULT_RECAP_FROM_HOUR } from '../today/mode';
import { useBranding, useChangeLogo, useRemoveLogo, useSaveRecapHour } from './api';

const HOURS: Option[] = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00` }));

/** When the dashboard stops defaulting to Plan and starts on Recap. Saves on change. */
function WorkingDay() {
  const recapFromHour = useMe().recapFromHour ?? DEFAULT_RECAP_FROM_HOUR;
  const { reload } = useAuth();
  const save = useSaveRecapHour();
  const [state, setState] = useState<SaveState>({ status: 'idle' });
  const [last, setLast] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);

  const run = (hour: number) => {
    setChosen(hour);
    setLast(hour);
    setState({ status: 'saving' });
    save.mutate(hour, {
      onSuccess: async () => {
        await reload().catch(() => undefined);
        setChosen(null);
        setState({ status: 'saved', at: new Date() });
      },
      onError: (e) => {
        setChosen(null);
        setState({ status: 'error', message: problemMessage(e) });
      },
    });
  };

  return (
    <div className="mt-8 flex max-w-sm flex-col gap-1">
      <h2 className="text-lg font-medium">Working day</h2>
      <Field label="Show the day's recap from" htmlFor="recap-from-hour" hint="India Standard Time (IST)">
        <Select id="recap-from-hour" value={String(chosen ?? recapFromHour)} onChange={(v) => v !== null && run(Number(v))} options={HOURS} disabled={save.isPending} />
      </Field>
      <SaveIndicator state={state} onRetry={last === null ? undefined : () => run(last)} />
    </div>
  );
}

/** The organisation's logo, shown on its sign-in page and in the app. */
export function BrandingPage() {
  const toast = useToast();
  const branding = useBranding();
  const change = useChangeLogo();
  const remove = useRemoveLogo();
  const fail = (e: unknown) => toast(problemMessage(e), 'error');

  return (
    <SetupSection title="Branding" description="Your logo appears on your sign-in page and in the app for everyone in your organisation.">
      {branding.isLoading ? (
        <Spinner className="size-5" />
      ) : branding.error ? (
        <Alert>{problemMessage(branding.error)}</Alert>
      ) : (
        <LogoPicker
          url={branding.data?.logoUrl}
          busy={change.isPending || remove.isPending}
          onPick={(file) => change.mutate(file, { onSuccess: () => toast('Logo updated'), onError: fail })}
          onRemove={() => remove.mutate(undefined, { onSuccess: () => toast('Logo removed'), onError: fail })}
        />
      )}
      <WorkingDay />
    </SetupSection>
  );
}
