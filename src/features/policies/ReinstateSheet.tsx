import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { moneyText, plainDate } from '../../lib/format';
import { uploadWithProgress } from '../../lib/upload';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { DateField, todayIso } from '../../ui/DateField';
import { Field } from '../../ui/Field';
import { FileDrop, type UploadedFile } from '../../ui/FileDrop';
import { FormSheet } from '../../ui/FormSheet';
import { TextArea } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { isStale, newIdempotencyKey } from '../cases/api';
import { policyKeys, reinstatementKey, useReinstatePolicy, useReinstatement } from './api';
import { blockedLine, positiveAmount } from './reinstateText';
import type { PolicyDetail, Reinstatement } from './types';

const DAY = 86400000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY);
const shift = (iso: string, days: number) => fromMs(toMs(iso) + days * DAY);
/** Server field names the form has no input for: they show on the letter drop. */
const LETTER_FIELDS = ['approvalDocumentId', 'documentId'];

interface FormValues {
  reinstatedOn: string;
  coverStartsOn: string;
  coverEndsOn: string;
  note: string;
}

/**
 * The reinstatement entry point of a cancelled policy: while premium is overdue a dialog sends the user to the
 * payments; otherwise the reinstatement sheet.
 */
export function ReinstateFlow({ p, onClose, onGoToPayment }: { p: PolicyDetail; onClose: () => void; onGoToPayment: () => void }) {
  const view = useReinstatement(p.id);
  const r = view.data ?? p.reinstatement ?? undefined;
  // Set when the server says premium is pending (the 422 race); the amount only when it sent one.
  const [raced, setRaced] = useState<{ amount?: number }>();
  if (!r) return null;
  const known = raced?.amount ?? positiveAmount(r.overdueAmount);
  if (raced || known)
    return (
      <ConfirmDialog
        open
        title="Payment is pending"
        onClose={onClose}
        actions={
          <>
            <Button variant="secondary" onClick={onClose}>Close</Button>
            <Button onClick={() => { onClose(); onGoToPayment(); }}>Go to payment</Button>
          </>
        }
      >
        {known ? `Please complete the overdue payment of ${moneyText(String(known))} before you reinstate this policy.` : 'Please complete the overdue payment before you reinstate this policy.'}
      </ConfirmDialog>
    );
  return <ReinstateSheet p={p} r={r} onClose={onClose} onPending={(amount) => setRaced({ amount })} />;
}

export function ReinstateSheet({ p, r, onClose, onPending }: { p: PolicyDetail; r: Reinstatement; onClose: () => void; onPending: (amount?: number) => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const reinstate = useReinstatePolicy(p.id);
  // One Idempotency-Key per opening; a new one once the server has answered and the body changed.
  const attempt = useRef({ key: newIdempotencyKey(), body: '', answered: false });
  const [letter, setLetter] = useState<UploadedFile[]>([]);
  const [letterError, setLetterError] = useState<string>();
  const [banner, setBanner] = useState<string>();
  const today = todayIso();
  const originalStart = p.coverStartsOn;
  const originalEnd = p.coverEndsOn;
  const term = originalStart && originalEnd ? daysBetween(originalStart, originalEnd) : undefined;
  const { control, handleSubmit, setError, clearErrors, setValue, register, getValues } = useForm<FormValues>({
    defaultValues: { reinstatedOn: today, coverStartsOn: originalStart ?? '', coverEndsOn: originalEnd ?? '', note: '' },
  });
  const [startValue] = useWatch({ control, name: ['coverStartsOn'] });
  const last = r.lastPayment;

  // Moving the start moves the end by the same number of days.
  const prevStart = useRef(originalStart ?? '');
  useEffect(() => {
    const prev = prevStart.current;
    if (!startValue || !ISO.test(startValue) || startValue === prev) return;
    prevStart.current = startValue;
    const end = getValues('coverEndsOn');
    if (prev && ISO.test(prev) && end && ISO.test(end)) setValue('coverEndsOn', shift(end, daysBetween(prev, startValue)));
  }, [startValue, getValues, setValue]);

  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: policyKeys.detail(p.id) }), qc.invalidateQueries({ queryKey: reinstatementKey(p.id) })]);

  const save = handleSubmit(async (v) => {
    clearErrors();
    setBanner(undefined);
    setLetterError(undefined);
    let bad = false;
    if (!letter[0]) {
      setLetterError('Upload the insurer’s approval letter');
      bad = true;
    }
    if (v.coverStartsOn && v.coverEndsOn) {
      if (v.coverEndsOn <= v.coverStartsOn) {
        setError('coverEndsOn', { type: 'validate', message: 'The cover end must be after its start' });
        bad = true;
      } else if (term != null && daysBetween(v.coverStartsOn, v.coverEndsOn) > term) {
        setError('coverEndsOn', { type: 'validate', message: `The cover can run at most ${term + 1} days (the original term) from its start` });
        bad = true;
      }
    }
    if (bad) return;
    const changed = v.coverStartsOn !== originalStart || v.coverEndsOn !== originalEnd;
    const body = {
      version: r.version,
      reinstatedOn: v.reinstatedOn,
      approvalDocumentId: letter[0].id,
      ...(changed ? { coverStartsOn: v.coverStartsOn || undefined, coverEndsOn: v.coverEndsOn || undefined } : {}),
      note: v.note.trim() || undefined,
    };
    const json = JSON.stringify(body);
    if (attempt.current.answered && attempt.current.body !== json) attempt.current = { key: newIdempotencyKey(), body: '', answered: false };
    attempt.current.body = json;
    try {
      await reinstate.mutateAsync({ key: attempt.current.key, body });
      toast('Policy reinstated');
      onClose();
    } catch (e) {
      attempt.current.answered = e instanceof ApiProblem;
      if (!(e instanceof ApiProblem)) {
        setBanner(problemMessage(e));
      } else if (e.code === 'POLICY_ALREADY_RENEWED_OR_REINSTATED') {
        toast('This policy was already renewed or reinstated', 'error');
        await refresh();
        onClose();
      } else if (isStale(e)) {
        // The latest version loads into this sheet; the uploaded letter stays.
        setBanner('The policy changed while you were here. The latest is loaded — check it and try again.');
        void refresh();
      } else if (e.code === 'REINSTATE_PAYMENT_PENDING') {
        void refresh();
        onPending(positiveAmount(e.body.overdueAmount));
      } else if (e.code === 'REINSTATEMENT_NOT_AVAILABLE') {
        const blockedBy = Array.isArray(e.body.blockedBy) ? (e.body.blockedBy as string[]) : undefined;
        setBanner(blockedLine(blockedBy, r.windowEndsOn) ?? 'This policy can’t be reinstated now.');
        void refresh();
      } else {
        // Field errors go next to their inputs; names the form has no input for show on the letter drop.
        let shown = false;
        for (const fe of e.errors) {
          if (LETTER_FIELDS.includes(fe.field)) setLetterError(fe.message);
          else if (['reinstatedOn', 'coverStartsOn', 'coverEndsOn', 'note'].includes(fe.field)) setError(fe.field as keyof FormValues, { type: 'server', message: fe.message });
          else continue;
          shown = true;
        }
        setBanner(shown ? 'Fix the highlighted fields and try again.' : problemMessage(e));
      }
    }
  });

  return (
    <FormSheet title={`Reinstate policy ${p.policy?.policyNumber ?? p.caseReference}`} submitLabel="Reinstate policy" onClose={onClose} onSubmit={save} submitting={reinstate.isPending} banner={banner}>
      <section className="flex flex-col gap-1 rounded-xl bg-rail px-4 py-3 text-sm">
        {last ? (
          <>
            <p className="flex items-center gap-2">
              <span className="text-muted">Payment status</span>
              <Badge tone="success">Paid</Badge>
            </p>
            <p className="text-muted">
              {[last.paymentModeLabel ?? last.paymentModeCode, last.externalReference && `ref ${last.externalReference}`, last.paidOn && plainDate(last.paidOn)].filter(Boolean).join(' · ')}
            </p>
          </>
        ) : (
          <p className="text-muted">Nothing overdue</p>
        )}
      </section>
      <Field label="IC approval letter (required)" htmlFor="reinstate-letter" error={letterError}>
        <FileDrop
          id="reinstate-letter"
          value={letter}
          onChange={(f) => {
            setLetter(f.slice(-1));
            setLetterError(undefined);
          }}
          upload={(file, onProgress, signal) => uploadWithProgress<UploadedFile>('/documents', file, onProgress, { signal, fields: { documentType: 'INSURER_REINSTATEMENT_LETTER' } })}
          accept="application/pdf,image/jpeg,image/png,image/webp"
          capture="environment"
          maxBytes={20 * 1024 * 1024}
          invalid={!!letterError}
        />
      </Field>
      <DateField control={control} name="reinstatedOn" label="Reinstatement date" min={r.cancelledOn} max={today} rules={{ required: 'Give the date' }} />
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField control={control} name="coverStartsOn" label="Cover start" min={originalStart} rules={{ required: 'Give the date' }} />
        <DateField control={control} name="coverEndsOn" label="Cover end" min={startValue || undefined} rules={{ required: 'Give the date' }} />
      </div>
      {(r.draftsToDiscard.length > 0 || r.renewalImpact) && (
        <ul className="flex flex-col gap-1 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn" aria-label="What reinstating does">
          {r.draftsToDiscard.map((d) => (
            <li key={d.caseId}>Draft proposal {d.caseReference} will be {d.action === 'DELETE' ? 'discarded' : 'withdrawn'}</li>
          ))}
          {r.renewalImpact && <li>{r.renewalImpact}</li>}
        </ul>
      )}
      <Field label="Note" htmlFor="reinstate-note">
        <TextArea id="reinstate-note" maxLength={1000} {...register('note')} />
      </Field>
    </FormSheet>
  );
}
