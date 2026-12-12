import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { problemMessage } from '../../lib/api';
import { todayIso, DateField } from '../../ui/DateField';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { MoneyField } from '../../ui/NumberField';
import { OptionSelectField, type OptionValue } from '../../ui/OptionSelect';
import { TextArea, TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { useQueryClient } from '@tanstack/react-query';
import { assigneeOptions, endorsementKeys, useAssignEndorsement, useReceiveRefund, useSendEndorsement, useWithdrawEndorsement } from './api';
import { cardProblem, CONFLICT_RETRY, versionAfter } from './model';
import type { EndorsementView } from './types';
import { ApiProblem } from '../../lib/api';

/** What the sheets need of an endorsement: a row of the queue has all of it. */
export interface Target {
  id: string;
  version: number;
  label: string;
  assigneeUserId?: string;
  assigneeName?: string;
}

/** `onConflict` lets a form that holds the endorsement reload itself on a stale version (the sheet then closes). */
interface SheetProps {
  target: Target;
  onClose: () => void;
  onDone?: (v: EndorsementView) => void;
  onConflict?: (e: unknown) => boolean;
}

const problemOf = (e: unknown) => (e instanceof ApiProblem ? cardProblem(e) : undefined);

/** Assign: pick a handler (people who may work endorsements and see the policy); clearing the box unassigns. */
export function AssignEndorsementSheet({ target, onClose, onDone, onConflict }: SheetProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const assign = useAssignEndorsement(target.id);
  const [banner, setBanner] = useState<string>();
  const [version, setVersion] = useState(target.version);
  const { control, handleSubmit, setError } = useForm<{ assignee: OptionValue | null }>({
    defaultValues: { assignee: target.assigneeUserId ? { id: target.assigneeUserId, text: target.assigneeName ?? 'Current handler' } : null },
  });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      const view = await assign.mutateAsync({ version, assigneeUserId: v.assignee?.id });
      toast(v.assignee?.id ? 'Endorsement assigned' : 'Endorsement unassigned');
      onDone?.(view);
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') {
        // The lists are refetched by the write; the next try goes against the version the server just gave.
        if (onConflict?.(e)) {
          onClose();
          return;
        }
        setVersion(versionAfter(e, qc.getQueryData<EndorsementView>(endorsementKeys.one(target.id))?.version ?? version));
        setBanner(CONFLICT_RETRY);
        return;
      }
      const p = problemOf(e);
      if (e instanceof ApiProblem && e.code === 'INVALID_ENDORSEMENT_ASSIGNEE') setError('assignee', { type: 'server', message: e.message });
      else setBanner(p && !p.stale ? p.summary : problemMessage(e));
    }
  });
  return (
    <FormSheet title="Assign endorsement" submitLabel="Save" onClose={onClose} onSubmit={submit} submitting={assign.isPending} banner={banner}>
      <p className="text-sm text-muted">{target.label}</p>
      <OptionSelectField
        control={control}
        name="assignee"
        label="Handler"
        source={`endorsement-handlers-${target.id}`}
        placeholder="Type a name; clear to unassign"
        hint="Only active people who can work endorsements and see this policy are listed."
        fetchOptions={async (q) => ({ items: (await assigneeOptions(target.id, q)).map((u) => ({ value: u.id, label: u.fullName })), freeTextAllowed: false })}
      />
    </FormSheet>
  );
}

/** Withdraw: a lifecycle action with a required note, confirmed in a sheet (no browser dialogs). */
export function WithdrawEndorsementSheet({ target, onClose, onDone, onConflict }: SheetProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const withdraw = useWithdrawEndorsement(target.id);
  const [banner, setBanner] = useState<string>();
  const [version, setVersion] = useState(target.version);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<{ note: string }>({ defaultValues: { note: '' } });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      const view = await withdraw.mutateAsync({ version, note: v.note.trim() });
      toast('Endorsement withdrawn');
      onDone?.(view);
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') {
        // The lists are refetched by the write; the next try goes against the version the server just gave.
        if (onConflict?.(e)) {
          onClose();
          return;
        }
        setVersion(versionAfter(e, qc.getQueryData<EndorsementView>(endorsementKeys.one(target.id))?.version ?? version));
        setBanner(CONFLICT_RETRY);
        return;
      }
      const p = problemOf(e);
      if (p?.fields.note) setError('note', { type: 'server', message: p.fields.note });
      else setBanner(p?.summary ?? problemMessage(e));
    }
  });
  return (
    <FormSheet title="Withdraw endorsement" submitLabel="Withdraw" danger onClose={onClose} onSubmit={submit} submitting={withdraw.isPending} banner={banner}>
      <p className="text-sm text-muted">{target.label}. Nothing changes on the policy. A withdrawn endorsement stays on record and cannot be reopened.</p>
      <Field label="Why is it withdrawn?" htmlFor="withdraw-note" required error={errors.note?.message}>
        <TextArea id="withdraw-note" maxLength={1000} invalid={!!errors.note} {...register('note', { validate: (v) => !!v.trim() || 'Please say why the endorsement is withdrawn.' })} />
      </Field>
    </FormSheet>
  );
}

/** Send to the insurer on a date (today by default, may be back-dated). */
export function SendEndorsementSheet({ target, onClose, onDone, onConflict }: SheetProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const send = useSendEndorsement(target.id);
  const [banner, setBanner] = useState<string>();
  const [version, setVersion] = useState(target.version);
  const { control, handleSubmit, setError } = useForm<{ on: string }>({ defaultValues: { on: todayIso() } });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      const view = await send.mutateAsync({ version, withInsurerOn: v.on });
      toast('Marked as with the insurer');
      onDone?.(view);
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') {
        // The lists are refetched by the write; the next try goes against the version the server just gave.
        if (onConflict?.(e)) {
          onClose();
          return;
        }
        setVersion(versionAfter(e, qc.getQueryData<EndorsementView>(endorsementKeys.one(target.id))?.version ?? version));
        setBanner(CONFLICT_RETRY);
        return;
      }
      const p = problemOf(e);
      if (p?.fields.withInsurerOn) setError('on', { type: 'server', message: p.fields.withInsurerOn });
      else setBanner(p?.summary ?? problemMessage(e));
    }
  });
  return (
    <FormSheet title="Send to the insurer" submitLabel="Mark as with insurer" onClose={onClose} onSubmit={submit} submitting={send.isPending} banner={banner}>
      <p className="text-sm text-muted">{target.label}</p>
      <DateField control={control} name="on" label="Sent to the insurer on" max="today" rules={{ required: 'Enter the date it was sent' }} hint="Back-date it if it was sent earlier." />
    </FormSheet>
  );
}

/** A refund the customer has received: EXPECTED becomes RECEIVED. */
export function RefundSheet({ endorsement, onClose }: { endorsement: EndorsementView; onClose: () => void }) {
  const toast = useToast();
  const receive = useReceiveRefund(endorsement.id);
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, formState: { errors } } = useForm<{ receivedOn: string; amount: string; reference: string }>({
    defaultValues: { receivedOn: todayIso(), amount: endorsement.refund?.amount != null ? String(endorsement.refund.amount) : '', reference: '' },
  });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await receive.mutateAsync({
        version: endorsement.version, status: 'RECEIVED', receivedOn: v.receivedOn,
        ...(v.amount ? { amount: Number(v.amount.replace(/,/g, '')) } : {}),
        ...(v.reference.trim() ? { reference: v.reference.trim() } : {}),
      });
      toast('Refund recorded as received');
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') {
        // The write stored the fresh endorsement, so the next try uses its version.
        setBanner(CONFLICT_RETRY);
        return;
      }
      const p = problemOf(e);
      if (p && Object.keys(p.fields).length) {
        for (const [field, message] of Object.entries(p.fields)) if (field === 'receivedOn' || field === 'amount' || field === 'reference') setError(field, { type: 'server', message });
        setBanner(p.summary);
      } else setBanner(p?.summary ?? problemMessage(e));
    }
  });
  return (
    <FormSheet title="Refund received" submitLabel="Save" onClose={onClose} onSubmit={submit} submitting={receive.isPending} banner={banner}>
      <p className="text-sm text-muted">Record that the customer has received the refund the insurer approved.</p>
      <DateField control={control} name="receivedOn" label="Received on" max="today" rules={{ required: 'Enter the date the customer received the refund.' }} />
      <MoneyField control={control} name="amount" label="Amount received" hint="Leave as the expected refund unless the customer received a different amount." />
      <Field label="Reference (optional)" htmlFor="refund-reference" error={errors.reference?.message} hint="The insurer's or the bank's reference.">
        <TextInput id="refund-reference" maxLength={100} invalid={!!errors.reference} {...register('reference')} />
      </Field>
    </FormSheet>
  );
}
