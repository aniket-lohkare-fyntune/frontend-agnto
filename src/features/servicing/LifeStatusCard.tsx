import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { date, dateTime, moneyText, plainDate } from '../../lib/format';
import { openDocument } from '../cases/api';
import { applyProblem } from '../../lib/problem';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DateField, todayIso } from '../../ui/DateField';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { SelectField } from '../../ui/SelectField';
import { Spinner } from '../../ui/Spinner';
import { TextArea, TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { isStale } from '../cases/api';
import { useLifeStatus, useRecordLifeStatus } from './api';
import { RevivePolicySheet } from './RevivePolicySheet';
import { lifeStatusDefaults, type LifeStatusPrefill } from './prefill';
import { LIFE_STATUS, LIFE_STATUS_OK, type LifePolicyStatus, type LifeStatus } from './types';

/**
 * A life policy's status as the insurer states it. Premiums continue on the same policy; a premium past grace is only
 * a possible lapse until the insurer confirms it.
 */
export function LifeStatusCard({ policyId }: { policyId: string }) {
  const { can } = useAuth();
  const life = useLifeStatus(policyId, true);
  const toast = useToast();
  const [recording, setRecording] = useState(false);
  const [reviving, setReviving] = useState(false);
  if (life.isLoading) return <Spinner className="size-5 text-muted" aria-label="Loading life status" />;
  if (life.error || !life.data) return <Alert>{problemMessage(life.error)}</Alert>;
  const l = life.data;
  const rv = l.revival;
  const revivable = ['LAPSED', 'PAID_UP', 'DISCONTINUED'].includes(l.current) && !!rv && !rv.blockedBy.includes('NOT_APPLICABLE');
  const periodOver = revivable && rv.blockedBy.includes('PERIOD_OVER');
  const duesPending = revivable && rv.blockedBy.includes('DUES_PENDING');
  const openDoc = (id: string) => openDocument(id).catch((e) => toast(problemMessage(e), 'error'));
  return (
    <section aria-labelledby="life-status" className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <header className="flex flex-wrap items-center gap-2">
        <h3 id="life-status" className="font-semibold">Life policy status</h3>
        <Badge tone={LIFE_STATUS_OK.includes(l.current) ? 'success' : l.current === 'LAPSED' ? 'danger' : 'warn'}>{LIFE_STATUS[l.current]}</Badge>
        {l.since && <span className="text-sm text-muted">since {date(l.since)}</span>}
      </header>
      {l.possibleLapse && (
        <p role="status" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          Possible lapse: the premium due {date(l.overdueSince)} is past its grace period. Confirm the policy's status with the insurer.
        </p>
      )}
      {revivable && (
        <div className="flex flex-col gap-2 rounded-lg border border-line p-3 text-sm">
          {rv.overdueCount > 0 && <p className="font-medium text-danger">{rv.overdueCount} {rv.overdueCount === 1 ? 'premium' : 'premiums'} overdue{rv.overdueAmount ? ` · ${moneyText(String(rv.overdueAmount))}` : ''}</p>}
          {rv.overdueDues.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Overdue premiums">
                <thead className="text-[13px] text-muted">
                  <tr><th scope="col" className="py-1 pr-3 font-medium">Due date</th><th scope="col" className="py-1 pr-3 font-medium">Amount</th><th scope="col" className="py-1 font-medium">Status</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rv.overdueDues.map((d) => (
                    <tr key={d.dueId}>
                      <td className="py-1.5 pr-3 tabular-nums">{plainDate(d.dueOn)}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{moneyText(String(d.outstandingAmount))}</td>
                      <td className="py-1.5"><Badge tone="danger">Overdue</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {periodOver ? (
            <p className="text-muted">Revival period ended on {plainDate(rv.revivalEndsOn)}</p>
          ) : (
            <>
              {can(PERMS.servicingDecide) && (
                <div>
                  <Button disabled={duesPending} onClick={() => setReviving(true)}>Revive policy</Button>
                </div>
              )}
              {duesPending && <p className="text-muted">Available after all overdue premiums are paid{rv.revivalEndsOn ? `, until ${plainDate(rv.revivalEndsOn)}` : ''}.</p>}
            </>
          )}
        </div>
      )}
      {l.history.length > 0 && (
        <ol className="flex flex-col gap-2 border-l border-line pl-4 text-sm">
          {l.history.map((h) => (
            <li key={h.id}>
              <p className="font-medium">{LIFE_STATUS[h.status]} from {date(h.effectiveOn)}</p>
              {h.note && <p className="text-muted">{h.note}</p>}
              {h.revivalInterestAmount != null && <p className="text-muted">Revival interest {moneyText(String(h.revivalInterestAmount))}</p>}
              {h.healthDeclarationDocumentId && (
                <button type="button" onClick={() => void openDoc(h.healthDeclarationDocumentId!)} className="inline-flex min-h-11 items-center font-semibold text-brand hover:underline">Health declaration</button>
              )}
              <p className="text-[13px] text-muted">{[h.insurerReference, h.actorName, dateTime(h.occurredAt)].filter(Boolean).join(' · ')}</p>
            </li>
          ))}
        </ol>
      )}
      {can(PERMS.servicingDecide) && l.allowedNext.length > 0 && (
        <div>
          <Button variant="secondary" onClick={() => setRecording(true)}>Record insurer status</Button>
        </div>
      )}
      {reviving && <RevivePolicySheet policyId={policyId} life={l} onClose={() => setReviving(false)} />}
      {recording && <RecordLifeStatusSheet policyId={policyId} life={l} onClose={() => setRecording(false)} />}
    </section>
  );
}

export function RecordLifeStatusSheet({ policyId, life, prefill, onSaved, onClose }: { policyId: string; life: LifeStatus; prefill?: LifeStatusPrefill; onSaved?: () => void; onClose: () => void }) {
  const toast = useToast();
  const record = useRecordLifeStatus(policyId);
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError } = useForm({ defaultValues: lifeStatusDefaults(prefill, todayIso()) as { status: LifePolicyStatus | ''; effectiveOn: string; insurerReference: string; note: string } });
  const choices = [...new Set([...life.allowedNext, ...(prefill?.status ? [prefill.status as LifePolicyStatus] : [])])];
  const save = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await record.mutateAsync({ expectedCurrent: prefill?.expectedCurrent ?? life.current, status: v.status, effectiveOn: v.effectiveOn, insurerReference: v.insurerReference.trim() || undefined, note: v.note.trim() || undefined });
      toast(`Recorded: ${LIFE_STATUS[v.status as LifePolicyStatus]}`);
      onSaved?.();
      onClose();
    } catch (e) {
      setBanner(isStale(e) ? 'The status changed while you were here. The latest is loaded — check it and try again.' : applyProblem(e, setError));
    }
  });
  return (
    <FormSheet title="Record insurer status" submitLabel="Save status" onClose={onClose} onSubmit={save} submitting={record.isPending} banner={banner}>
      <p className="text-sm text-muted">Use the insurer's letter or portal. Surrender is recorded through a surrender request.</p>
      <SelectField control={control} name="status" label="Status" rules={{ required: 'Choose the status' }} options={choices.map((s) => ({ value: s, label: LIFE_STATUS[s] }))} />
      <DateField control={control} name="effectiveOn" label="Effective from" max={todayIso()} rules={{ required: 'Give the date' }} />
      <Field label="Insurer's reference" htmlFor="ls-ref">
        <TextInput id="ls-ref" maxLength={100} {...register('insurerReference')} />
      </Field>
      <Field label="Note" htmlFor="ls-note">
        <TextArea id="ls-note" maxLength={1000} {...register('note')} />
      </Field>
    </FormSheet>
  );
}
