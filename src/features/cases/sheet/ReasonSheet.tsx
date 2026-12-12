import { useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../../lib/api';
import { Field } from '../../../ui/Field';
import { FormSheet } from '../../../ui/FormSheet';
import { SelectField } from '../../../ui/SelectField';
import { TextArea } from '../../../ui/TextInput';
import { isStale, useCaseOptions } from '../api';

interface Props {
  title: string;
  /** `/options` source of the reasons, e.g. RETURN_REASON. */
  source: string;
  submitLabel: string;
  danger?: boolean;
  intro: ReactNode;
  /** Shown under the note, e.g. what the agent will see. */
  noteHint?: string;
  /** Leave out reasons that have their own action (e.g. COUNTER_OFFER_DECLINED). */
  exclude?: string[];
  onClose: () => void;
  /** Rejects with the server's problem; the sheet places NOTE_REQUIRED / INVALID_REASON on their fields. */
  onSubmit: (reasonCode: string, note?: string) => Promise<void>;
}

/** Return for correction, reject or withdraw: a reason from the list, and a note (required for "Other"). */
export function ReasonSheet({ title, source, submitLabel, danger, intro, noteHint, exclude = [], onClose, onSubmit }: Props) {
  const reasons = useCaseOptions(source);
  const [banner, setBanner] = useState<string>();
  const [busy, setBusy] = useState(false);
  const { control, register, handleSubmit, setError, clearErrors, formState } = useForm<{ reasonCode: string; note: string }>({ defaultValues: { reasonCode: '', note: '' } });
  const reason = useWatch({ control, name: 'reasonCode' });
  const noteRequired = reason === 'OTHER';

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    clearErrors();
    setBusy(true);
    try {
      await onSubmit(v.reasonCode, v.note.trim() || undefined);
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'NOTE_REQUIRED') setError('note', { type: 'server', message: problemMessage(e) });
      else if (e instanceof ApiProblem && e.code === 'INVALID_REASON') setError('reasonCode', { type: 'server', message: problemMessage(e) });
      else setBanner(isStale(e) ? 'This proposal changed while you were here. The latest version is loaded — check it and try again.' : problemMessage(e));
    } finally {
      setBusy(false);
    }
  });

  return (
    <FormSheet title={title} submitLabel={submitLabel} danger={danger} onClose={onClose} onSubmit={submit} submitting={busy} banner={banner ?? (reasons.error ? problemMessage(reasons.error) : undefined)}>
      <div className="text-sm text-muted">{intro}</div>
      <SelectField
        control={control}
        name="reasonCode"
        label="Reason"
        options={(reasons.data ?? []).filter((r) => !exclude.includes(r.value))}
        placeholder={reasons.isLoading ? 'Loading…' : 'Choose a reason'}
        rules={{ required: 'Choose a reason' }}
      />
      <Field label={noteRequired ? 'Note' : 'Note (optional)'} htmlFor="reason-note" required={noteRequired} error={formState.errors.note?.message} hint={noteHint}>
        <TextArea
          id="reason-note"
          placeholder="Add details about your reason"
          invalid={!!formState.errors.note}
          maxLength={1000}
          rows={4}
          {...register('note', { validate: (v) => !noteRequired || !!v.trim() || 'Add a note for “Other”' })}
        />
      </Field>
    </FormSheet>
  );
}
