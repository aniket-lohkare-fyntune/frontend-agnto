import { Radio, RadioGroup } from '@headlessui/react';
import { useEffect, useState } from 'react';
import { ApiProblem, problemMessage } from '../../../lib/api';
import { Alert } from '../../../ui/Alert';
import { Button } from '../../../ui/Button';
import { DateInput, todayIso } from '../../../ui/DateField';
import { Field } from '../../../ui/Field';
import { FileDrop, type UploadedFile } from '../../../ui/FileDrop';
import { TextArea, TextInput } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { useDecide, useSendEndorsement, useWithdrawEndorsement } from '../api';
import { cardProblem, decisionBody, decisionFields, decisionProblems, splitDecisionErrors, STATUS_LABEL } from '../model';
import { DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES, DOCUMENT_TOO_BIG, DOCUMENT_WRONG_TYPE } from '../model';
import { Card, useCardContext } from './CardShell';
import { uploadEndorsementFile } from './DocumentsCard';

type Choice = 'KEEP' | 'WITH_INSURER' | 'APPROVED' | 'REJECTED' | 'WITHDRAW';

/**
 * Where the endorsement stands, and the next step: send to the insurer (a date, may be back-dated), record the insurer's
 * approval (number, effective and issued dates, the letter) or rejection (its reason), or withdraw. `beforeAction` saves
 * every card with unsaved edits first, so the decision is made on what the screen shows.
 */
export function StatusCard({ beforeAction }: { beforeAction: () => Promise<boolean> }) {
  const ctx = useCardContext();
  const e = ctx.endorsement;
  const toast = useToast();
  const send = useSendEndorsement(e.id);
  const decide = useDecide(e.id);
  const withdraw = useWithdrawEndorsement(e.id);
  const [choice, setChoice] = useState<Choice>('KEEP');
  const [sentOn, setSentOn] = useState(e.withInsurerOn ?? todayIso());
  const [number, setNumber] = useState('');
  const [effectiveOn, setEffectiveOn] = useState('');
  const [issuedOn, setIssuedOn] = useState('');
  const [letter, setLetter] = useState<UploadedFile[]>(() => (e.documents.letterDocumentId ? [{ id: e.documents.letterDocumentId, name: e.documents.letterName ?? 'Endorsement letter' }] : []));
  // The letter follows the endorsement: a save on the Documents card (or a reload) that changes it changes it here.
  const savedLetter = e.documents.letterDocumentId;
  useEffect(() => {
    setLetter((now) => (now[0]?.id === savedLetter ? now : savedLetter ? [{ id: savedLetter, name: e.documents.letterName ?? 'Endorsement letter' }] : []));
  }, [savedLetter]); // eslint-disable-line react-hooks/exhaustive-deps
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string>();
  const [busy, setBusy] = useState(false);
  const draft = e.status === 'DRAFT';
  const options: [Choice, string][] = [
    ['KEEP', draft ? 'Keep as draft' : STATUS_LABEL[e.status]],
    ...(draft ? ([['WITH_INSURER', 'Sent to the insurer']] as [Choice, string][]) : []),
    ['APPROVED', 'Approved by the insurer'],
    ['REJECTED', 'Rejected by the insurer'],
    ['WITHDRAW', 'Withdraw'],
  ];

  const fail = (err: unknown, map: (p: ReturnType<typeof cardProblem>) => Record<string, string> = (p) => p.fields) => {
    if (ctx.onConflict(err)) return;
    if (err instanceof ApiProblem) {
      const p = cardProblem(err);
      const { own, byCard, messages } = splitDecisionErrors(map(p));
      setErrors(own);
      // What the status card does not render goes to the card that owns the field, and into the banner.
      for (const [card, fields] of Object.entries(byCard)) {
        const n = Object.keys(fields).length;
        ctx.showProblem(card, { ...p, fields, summary: `${n} ${n === 1 ? 'field needs' : 'fields need'} fixing.` });
      }
      setBanner(messages.length ? messages.join(' ') : Object.keys(own).length ? 'Fix the highlighted fields and try again.' : p.summary);
    } else setBanner(problemMessage(err));
    setTimeout(() => document.querySelector('#card-status [aria-invalid="true"], #card-status [role="alert"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 0);
  };

  const run = async () => {
    setBanner(undefined);
    setErrors({});
    if (choice === 'KEEP') return;
    const form = { decision: choice === 'REJECTED' ? ('REJECTED' as const) : ('APPROVED' as const), endorsementNumber: number, effectiveOn, issuedOn, letterDocumentId: letter[0]?.id, rejectionReason: reason };
    if (choice === 'APPROVED' || choice === 'REJECTED') {
      // The letter is checked after the cards are saved (the Documents card may hold it); the rest can be checked now.
      const { letter: _skip, ...found } = decisionProblems(form, { policy: e.policy, documents: { ...e.documents, letterDocumentId: e.documents.letterDocumentId ?? letter[0]?.id } });
      if (Object.keys(found).length) {
        setErrors(found);
        setTimeout(() => document.querySelector('#card-status [aria-invalid="true"], #card-status [role="alert"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 0);
        return;
      }
    }
    if (choice === 'WITHDRAW' && !note.trim()) {
      setErrors({ note: 'Please say why the endorsement is withdrawn.' });
      return;
    }
    setBusy(true);
    try {
      // Withdrawing needs no card saved: it ends the endorsement.
      if (choice !== 'WITHDRAW' && !(await beforeAction())) return;
      // Both versions ride on the decision: this form's (never a newer one it has not shown) and the policy's.
      const now = { ...ctx.latest(), version: ctx.version() };
      if (choice === 'APPROVED') {
        const found = decisionProblems(form, { policy: now.policy, documents: { ...now.documents, letterDocumentId: now.documents.letterDocumentId ?? letter[0]?.id } });
        if (found.letter) {
          setErrors({ letter: found.letter });
          setTimeout(() => document.querySelector('#card-status [aria-invalid="true"], #card-status [role="alert"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 0);
          return;
        }
      }
      if (choice === 'WITH_INSURER') {
        await send.mutateAsync({ version: now.version, withInsurerOn: sentOn });
        toast('Marked as with the insurer');
      } else if (choice === 'WITHDRAW') {
        await withdraw.mutateAsync({ version: now.version, note: note.trim() });
        toast('Endorsement withdrawn');
      } else {
        await decide.mutateAsync(decisionBody(now, form));
        toast(choice === 'APPROVED' ? 'Endorsement approved and applied to the policy' : 'Rejection recorded');
      }
    } catch (err) {
      fail(err, (p) => decisionFields(p, e.documents.slots));
    } finally {
      setBusy(false);
    }
  };

  const label = { KEEP: 'Nothing to record', WITH_INSURER: 'Mark as with insurer', APPROVED: 'Record approval', REJECTED: 'Record rejection', WITHDRAW: 'Withdraw endorsement' }[choice];
  return (
    <Card id="status" title="Status" hint={`Now: ${STATUS_LABEL[e.status]}${e.withInsurerOn ? `, with the insurer since ${e.withInsurerOn}` : ''}. Saving this step also saves any card you edited.`}>
      <RadioGroup value={choice} onChange={setChoice} aria-label="Status" className="grid gap-2 md:grid-cols-3">
        {options.map(([value, text]) => (
          <Radio key={value} value={value} className="flex min-h-12 cursor-pointer items-center justify-center rounded-lg border border-line px-3 text-center text-sm data-checked:border-brand data-checked:bg-brand-soft data-checked:text-brand-strong data-focus:ring-2 data-focus:ring-brand">{text}</Radio>
        ))}
      </RadioGroup>
      {choice === 'WITH_INSURER' && (
        <Field label="Sent to the insurer on" htmlFor="status-sent" required error={errors.withInsurerOn} hint="Back-date it if it was sent earlier.">
          <DateInput id="status-sent" value={sentOn} max={todayIso()} invalid={!!errors.withInsurerOn} onChange={setSentOn} />
        </Field>
      )}
      {choice === 'APPROVED' && (
        <div className="flex flex-col gap-4">
          <Field label="Endorsement number" htmlFor="status-number" required error={errors.endorsementNumber} hint="As printed on the insurer's letter.">
            <TextInput id="status-number" maxLength={60} value={number} invalid={!!errors.endorsementNumber} onChange={(ev) => setNumber(ev.target.value)} />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Effective from" htmlFor="status-effective" required error={errors.effectiveOn} hint="Within the policy period.">
              <DateInput id="status-effective" value={effectiveOn} min={e.policy.coverStartsOn} max={e.policy.coverEndsOn} invalid={!!errors.effectiveOn} onChange={setEffectiveOn} />
            </Field>
            <Field label="Issued on" htmlFor="status-issued" required error={errors.issuedOn}>
              <DateInput id="status-issued" value={issuedOn} max={todayIso()} invalid={!!errors.issuedOn} onChange={setIssuedOn} />
            </Field>
          </div>
          <Field label="Endorsement letter" htmlFor="status-letter" required error={errors.letter} hint="Already uploaded in Documents? It shows here.">
            <FileDrop id="status-letter" value={letter} onChange={setLetter} upload={uploadEndorsementFile('ENDORSEMENT_LETTER')} multiple={false} maxFiles={1} capture="environment"
              invalid={!!errors.letter} accept={DOCUMENT_ACCEPT} maxBytes={DOCUMENT_MAX_BYTES} sizeMessage={DOCUMENT_TOO_BIG} typeMessage={DOCUMENT_WRONG_TYPE} />
          </Field>
          <Alert tone="info">Approving applies the changes to the policy and records any premium. This cannot be undone; later mistakes are fixed by correcting the details.</Alert>
        </div>
      )}
      {choice === 'REJECTED' && (
        <Field label="Reason given by the insurer" htmlFor="status-reason" required error={errors.rejectionReason}>
          <TextArea id="status-reason" maxLength={1000} value={reason} invalid={!!errors.rejectionReason} onChange={(ev) => setReason(ev.target.value)} />
        </Field>
      )}
      {choice === 'WITHDRAW' && (
        <Field label="Why is it withdrawn?" htmlFor="status-note" required error={errors.note ?? errors.status}>
          <TextArea id="status-note" maxLength={1000} value={note} invalid={!!errors.note} onChange={(ev) => setNote(ev.target.value)} />
        </Field>
      )}
      {errors.documents && <Alert>{errors.documents} Add it in Documents above.</Alert>}
      {banner && <Alert>{banner}</Alert>}
      {choice !== 'KEEP' && (
        <div className="flex justify-end border-t border-line pt-4">
          <Button variant={choice === 'WITHDRAW' ? 'danger' : 'primary'} loading={busy} disabled={ctx.busy && !busy} onClick={() => void run()}>{label}</Button>
        </div>
      )}
    </Card>
  );
}
