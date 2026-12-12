import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { moneyText } from '../../lib/format';
import { uploadWithProgress } from '../../lib/upload';
import { DateField, todayIso } from '../../ui/DateField';
import { Field } from '../../ui/Field';
import { FileDrop, type UploadedFile } from '../../ui/FileDrop';
import { FormSheet } from '../../ui/FormSheet';
import { TextArea, TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { isStale } from '../cases/api';
import { useRecordLifeStatus } from './api';
import type { LifeStatus } from './types';

const upload = (documentType: string) => (file: File, onProgress: (f: number) => void, signal?: AbortSignal) =>
  uploadWithProgress<UploadedFile>('/documents', file, onProgress, { signal, fields: { documentType } });

/** Records the insurer's revival of a lapsed life policy: its letter is required; interest and a health declaration are optional. */
export function RevivePolicySheet({ policyId, life, onClose }: { policyId: string; life: LifeStatus; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const record = useRecordLifeStatus(policyId);
  const [banner, setBanner] = useState<string>();
  const [letter, setLetter] = useState<UploadedFile[]>([]);
  const [letterError, setLetterError] = useState<string>();
  const [declaration, setDeclaration] = useState<UploadedFile[]>([]);
  const [declarationError, setDeclarationError] = useState<string>();
  const { control, register, handleSubmit, setError, clearErrors, formState: { errors } } = useForm({ defaultValues: { effectiveOn: todayIso(), interest: '', note: '' } });
  const save = handleSubmit(async (v) => {
    clearErrors();
    setBanner(undefined);
    setLetterError(undefined);
    setDeclarationError(undefined);
    if (!letter[0]) {
      setLetterError('Upload the insurer’s revival letter');
      return;
    }
    const interest = v.interest.trim().replace(/,/g, '');
    try {
      await record.mutateAsync({
        expectedCurrent: life.current,
        status: 'REVIVED',
        effectiveOn: v.effectiveOn,
        documentId: letter[0].id,
        revivalInterestAmount: interest || undefined,
        healthDeclarationDocumentId: declaration[0]?.id,
        note: v.note.trim() || undefined,
      });
      toast('Policy revived');
      onClose();
    } catch (e) {
      void qc.invalidateQueries({ queryKey: ['servicing', 'life', policyId] });
      if (isStale(e)) setBanner('The status changed while you were here. The latest is loaded — check it and try again.');
      else if (e instanceof ApiProblem && e.code === 'REVIVAL_DUES_PENDING') {
        const count = Number(e.body.overdueCount);
        const amount = Number(e.body.overdueAmount);
        setBanner(`Premiums are still overdue${count > 0 ? ` (${count})` : ''}${amount > 0 ? `: ${moneyText(String(amount))}` : ''}. Pay them before you revive this policy.`);
      } else if (e instanceof ApiProblem && e.code === 'REVIVAL_PERIOD_OVER') setBanner('The revival period for this policy is over.');
      else if (e instanceof ApiProblem && e.errors.length) {
        // Field errors go next to their inputs; the document fields have no registered input, so they show on their drop.
        let shown = false;
        for (const fe of e.errors) {
          if (fe.field === 'documentId') setLetterError(fe.message);
          else if (fe.field === 'healthDeclarationDocumentId') setDeclarationError(fe.message);
          else if (fe.field === 'revivalInterestAmount') setError('interest', { type: 'server', message: fe.message });
          else if (fe.field === 'effectiveOn') setError('effectiveOn', { type: 'server', message: fe.message });
          else continue;
          shown = true;
        }
        setBanner(shown ? 'Fix the highlighted fields and try again.' : problemMessage(e));
      } else setBanner(problemMessage(e));
    }
  });
  return (
    <FormSheet title="Revive policy" submitLabel="Revive policy" onClose={onClose} onSubmit={save} submitting={record.isPending} banner={banner}>
      <p className="text-sm text-muted">Record the revival once the insurer has confirmed it, with the insurer's letter.</p>
      <DateField control={control} name="effectiveOn" label="Revival date" max={todayIso()} rules={{ required: 'Give the date' }} />
      <Field label="IC revival letter (required)" htmlFor="revive-letter" error={letterError}>
        <FileDrop
          id="revive-letter"
          value={letter}
          onChange={(f) => { setLetter(f.slice(-1)); setLetterError(undefined); }}
          upload={upload('INSURER_REVIVAL_LETTER')}
          accept="application/pdf,image/jpeg,image/png,image/webp"
          capture="environment"
          maxBytes={20 * 1024 * 1024}
          invalid={!!letterError}
        />
      </Field>
      <Field label="Revival interest (₹)" htmlFor="revive-interest" hint="Optional: the interest the insurer charged." error={errors.interest?.message}>
        <TextInput id="revive-interest" inputMode="decimal" {...register('interest', { validate: (v) => !v.trim() || /^\d+(\.\d{1,2})?$/.test(v.trim().replace(/,/g, '')) || 'Enter an amount, for example 1,250 or 1250.50' })} />
      </Field>
      <Field label="Health declaration" htmlFor="revive-declaration" hint="Optional: if the insurer asked for one." error={declarationError}>
        <FileDrop
          id="revive-declaration"
          value={declaration}
          onChange={(f) => { setDeclaration(f.slice(-1)); setDeclarationError(undefined); }}
          invalid={!!declarationError}
          upload={upload('HEALTH_DECLARATION')}
          accept="application/pdf,image/jpeg,image/png,image/webp"
          capture="environment"
          maxBytes={20 * 1024 * 1024}
        />
      </Field>
      <Field label="Note" htmlFor="revive-note">
        <TextArea id="revive-note" maxLength={1000} {...register('note')} />
      </Field>
    </FormSheet>
  );
}
