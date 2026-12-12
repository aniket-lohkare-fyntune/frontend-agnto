import { useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { LOB_INFO, type Lob } from '../../lib/enums';
import { date, moneyText } from '../../lib/format';
import { applyProblem } from '../../lib/problem';
import { DateField, todayIso } from '../../ui/DateField';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { MoneyField } from '../../ui/NumberField';
import { SelectField } from '../../ui/SelectField';
import { TextArea, TextInput } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { isStale, useCaseOptions } from '../cases/api';
import type { LinkedPolicy } from '../policies/types';
import { cancelDefaults, type CancelPrefill } from './prefill';
import { fetchRefundEstimate, useCaptureServicing, useDecideServicing, useSubmitServicing, useUpdateRefund, useWithdrawServicing } from './api';
import { CHANNEL, KIND, REFUND_STATUS, REQUESTER, type PolicyServicing, type RefundBasis, type RefundStatus, type RequesterKind, type ServicingChannel, type ServicingKind, type ServicingRequest } from './types';

const STALE = 'This request changed while you were here. The latest version is loaded — check it and try again.';
const OWN_REASON = ['FREE_LOOK', 'SURRENDER', 'DISCONTINUANCE'];

/** The kinds a policy can take: surrender for life, discontinuance for a ULIP, free look when its rule has one. */
export function kindsFor(lob: Lob, planTypeCode: string | undefined, servicing?: PolicyServicing): ServicingKind[] {
  const kinds: ServicingKind[] = ['CANCELLATION'];
  if (servicing?.freeLookApplicable) kinds.push('FREE_LOOK');
  if (LOB_INFO[lob]?.group === 'LIFE') kinds.push('SURRENDER');
  if (lob === 'INVESTMENT' && planTypeCode === 'ULIP') kinds.push('DISCONTINUANCE');
  return kinds;
}

interface CaptureValues {
  kind: ServicingKind | '';
  reasonCode: string;
  requesterKind: RequesterKind | '';
  requesterName: string;
  channel: ServicingChannel | '';
  requestedEffectiveOn: string;
  documentReceivedOn: string;
  note: string;
}

/**
 * Takes a cancellation, free-look, surrender or discontinuance request. Saving it does not cancel anything: operations
 * send it to the insurer, and only the insurer's decision ends the cover.
 */
export function CaptureServicingSheet({ policyId, lob, planTypeCode, servicing, dependents, prefill, onSaved, onClose }: { policyId: string; lob: Lob; planTypeCode?: string; servicing?: PolicyServicing; dependents?: LinkedPolicy[]; prefill?: CancelPrefill; onSaved?: () => void; onClose: () => void }) {
  const toast = useToast();
  const capture = useCaptureServicing(policyId);
  const reasons = useCaseOptions('CANCEL_REASON');
  const key = useRef(crypto.randomUUID());
  const [banner, setBanner] = useState<string>();
  const kinds = kindsFor(lob, planTypeCode, servicing);
  const { control, register, handleSubmit, setError, formState } = useForm<CaptureValues>({
    defaultValues: { kind: kinds.length === 1 || prefill ? 'CANCELLATION' : '', requesterKind: 'CUSTOMER', requesterName: '', channel: '', documentReceivedOn: servicing?.documentReceivedOn ?? '', ...cancelDefaults(prefill) },
  });
  const [kind, reason] = useWatch({ control, name: ['kind', 'reasonCode'] });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await capture.mutateAsync({
        key: key.current,
        kind: v.kind as ServicingKind,
        reasonCode: v.kind === 'CANCELLATION' ? v.reasonCode : undefined,
        requesterKind: v.requesterKind as RequesterKind,
        requesterName: v.requesterName.trim() || undefined,
        channel: v.channel as ServicingChannel,
        requestedEffectiveOn: v.requestedEffectiveOn || undefined,
        documentReceivedOn: v.kind === 'FREE_LOOK' ? v.documentReceivedOn || undefined : undefined,
        note: v.note.trim() || undefined,
      });
      toast('Request saved. Send it to the insurer next.');
      onSaved?.();
      onClose();
    } catch (e) {
      if (e instanceof ApiProblem) key.current = crypto.randomUUID();
      if (e instanceof ApiProblem && e.code === 'FREE_LOOK_EXPIRED') setError('documentReceivedOn', { type: 'server', message: problemMessage(e) });
      setBanner(applyProblem(e, setError) ?? problemMessage(e));
    }
  });
  return (
    <FormSheet title="Cancel or exit" submitLabel="Save request" onClose={onClose} onSubmit={submit} submitting={capture.isPending} banner={banner}>
      <p className="text-sm text-muted">This records the customer's request. The policy stays in force until the insurer accepts it.</p>
      {!!dependents?.length && (
        <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          {dependents.map((d) => d.policyNumber ?? 'An own-damage policy').join(', ')} {dependents.length === 1 ? 'relies' : 'rely'} on this policy's third-party cover. Once it is cancelled, the customer needs another third-party policy for {dependents.length === 1 ? 'that own-damage cover' : 'those own-damage covers'}.
        </p>
      )}
      {servicing?.freeLookApplicable && servicing.freeLookEndsOn && (
        <p className="rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand-strong">Free look is open until {date(servicing.freeLookEndsOn)}.</p>
      )}
      <SelectField control={control} name="kind" label="What the customer asks for" rules={{ required: 'Choose one' }} options={kinds.map((k) => ({ value: k, label: KIND[k] }))} />
      {kind === 'CANCELLATION' && (
        <SelectField
          control={control}
          name="reasonCode"
          label="Reason"
          rules={{ required: 'Choose a reason' }}
          placeholder={reasons.isLoading ? 'Loading…' : 'Choose a reason'}
          options={(reasons.data ?? []).filter((r) => !OWN_REASON.includes(r.value) && (r.value !== 'VEHICLE_SOLD' || LOB_INFO[lob]?.group === 'MOTOR'))}
        />
      )}
      {kind === 'FREE_LOOK' && (
        <DateField control={control} name="documentReceivedOn" label="Policy document received on" max={todayIso()} hint="The free-look period runs from this day. Leave blank if unknown; operations will verify it." />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField control={control} name="requesterKind" label="Asked by" rules={{ required: 'Choose who asked' }} options={(Object.keys(REQUESTER) as RequesterKind[]).map((r) => ({ value: r, label: REQUESTER[r] }))} />
        <SelectField control={control} name="channel" label="Received by" rules={{ required: 'Choose how it came in' }} options={(Object.keys(CHANNEL) as ServicingChannel[]).map((c) => ({ value: c, label: CHANNEL[c] }))} />
      </div>
      <Field label="Requester's name" htmlFor="svc-requester" hint="When someone other than the customer asked.">
        <TextInput id="svc-requester" maxLength={200} {...register('requesterName')} />
      </Field>
      <DateField control={control} name="requestedEffectiveOn" label="Cover to end from" hint="Optional: the date the customer asked for. The insurer decides the actual date." />
      <Field label="Note" htmlFor="svc-note" required={kind === 'CANCELLATION' && reason === 'OTHER'} error={formState.errors.note?.message}>
        <TextArea id="svc-note" maxLength={1000} invalid={!!formState.errors.note} {...register('note', { validate: (n) => (kind === 'CANCELLATION' && reason === 'OTHER' && !n.trim() ? 'Add a note' : true) })} />
      </Field>
    </FormSheet>
  );
}

export function SubmitServicingSheet({ r, onClose }: { r: ServicingRequest; onClose: () => void }) {
  const toast = useToast();
  const submit = useSubmitServicing(r.policyId);
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError } = useForm({ defaultValues: { insurerReference: r.insurerReference ?? '' } });
  const save = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await submit.mutateAsync({ id: r.id, version: r.version, insurerReference: v.insurerReference.trim() || undefined });
      toast('Marked as sent to the insurer');
      onClose();
    } catch (e) {
      setBanner(isStale(e) ? STALE : applyProblem(e, setError));
    }
  });
  return (
    <FormSheet title="Sent to the insurer" submitLabel="Save" onClose={onClose} onSubmit={save} submitting={submit.isPending} banner={banner}>
      <Field label="Insurer's reference" htmlFor="svc-ref" hint="Service request or ticket number, if any.">
        <TextInput id="svc-ref" maxLength={100} {...register('insurerReference')} />
      </Field>
    </FormSheet>
  );
}

interface DecisionValues {
  decision: 'ACCEPTED' | 'REJECTED' | '';
  effectiveOn: string;
  refundBasis: RefundBasis | '';
  confirmedAmount: string;
  insurerReference: string;
  note: string;
}

const BASES: { value: RefundBasis; label: string }[] = [
  { value: 'INSURER_QUOTED', label: 'Amount stated by the insurer' },
  { value: 'PRO_RATA', label: 'Pro-rata (exact days)' },
  { value: 'SHORT_PERIOD', label: 'Short-period scale' },
  { value: 'FREE_LOOK', label: 'Free-look return' },
  { value: 'NONE', label: 'No refund' },
];

export function DecideServicingSheet({ r, onClose }: { r: ServicingRequest; onClose: () => void }) {
  const toast = useToast();
  const decide = useDecideServicing(r.policyId);
  const [banner, setBanner] = useState<string>();
  // undefined: not asked; null: asked, no premium paid to work from.
  const [estimate, setEstimate] = useState<number | null>();
  const bases = r.refundBases ? BASES.filter((b) => r.refundBases!.includes(b.value)) : BASES;
  const { control, register, handleSubmit, setError, formState } = useForm<DecisionValues>({
    defaultValues: { decision: '', effectiveOn: r.requestedEffectiveOn ?? '', refundBasis: r.kind === 'FREE_LOOK' ? 'FREE_LOOK' : '', confirmedAmount: '', insurerReference: r.insurerReference ?? '', note: '' },
  });
  const [decision, effectiveOn, basis] = useWatch({ control, name: ['decision', 'effectiveOn', 'refundBasis'] });
  const showEstimate = () => {
    if (!effectiveOn) return;
    fetchRefundEstimate(r.policyId, effectiveOn).then((e) => setEstimate(e.estimatedAmount ?? null), () => setEstimate(undefined));
  };
  const save = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await decide.mutateAsync({
        id: r.id,
        version: r.version,
        decision: v.decision as 'ACCEPTED' | 'REJECTED',
        effectiveOn: v.decision === 'ACCEPTED' ? v.effectiveOn : undefined,
        refundBasis: v.decision === 'ACCEPTED' ? (v.refundBasis as RefundBasis) : undefined,
        confirmedAmount: v.decision === 'ACCEPTED' && v.confirmedAmount ? v.confirmedAmount : undefined,
        insurerReference: v.insurerReference.trim() || undefined,
        note: v.note.trim() || undefined,
      });
      toast(v.decision === 'REJECTED' ? 'Rejection recorded' : v.effectiveOn > todayIso() ? `Cancellation scheduled for ${date(v.effectiveOn)}` : 'Policy cancelled');
      onClose();
    } catch (e) {
      setBanner(isStale(e) ? STALE : applyProblem(e, setError));
    }
  });
  return (
    <FormSheet title="Insurer's decision" submitLabel="Record decision" danger={decision === 'ACCEPTED'} onClose={onClose} onSubmit={save} submitting={decide.isPending} banner={banner}>
      <SelectField control={control} name="decision" label="Decision" rules={{ required: 'Choose the decision' }} options={[{ value: 'ACCEPTED', label: 'Accepted' }, { value: 'REJECTED', label: 'Rejected' }]} />
      {decision === 'ACCEPTED' && (
        <>
          <DateField control={control} name="effectiveOn" label="Cover ends from" rules={{ required: 'Give the first day without cover' }} hint="The first day without cover, as the insurer's letter states. A future date is applied on that day." />
          <SelectField control={control} name="refundBasis" label="Refund basis" rules={{ required: 'Choose the refund basis' }} options={bases} />
          {basis === 'PRO_RATA' && (
            <p className="text-sm text-muted">
              <button type="button" className="font-medium text-brand hover:underline" onClick={showEstimate}>Estimate the pro-rata refund</button>
              {estimate != null && <> · about {moneyText(String(estimate))} on the premium paid; the insurer's figure decides.</>}
              {estimate === null && <> · no premium payment is recorded on this policy, so there is nothing to estimate from.</>}
            </p>
          )}
          {basis !== 'NONE' && <MoneyField control={control} name="confirmedAmount" label="Refund stated by the insurer" hint="Optional. Leave blank until the insurer confirms the amount." />}
        </>
      )}
      <Field label="Insurer's reference" htmlFor="dec-ref">
        <TextInput id="dec-ref" maxLength={100} {...register('insurerReference')} />
      </Field>
      <Field label="Note" htmlFor="dec-note" required={decision === 'REJECTED'} error={formState.errors.note?.message}>
        <TextArea id="dec-note" maxLength={1000} invalid={!!formState.errors.note} {...register('note', { validate: (n) => (decision === 'REJECTED' && !n.trim() ? "Give the insurer's reason" : true) })} />
      </Field>
    </FormSheet>
  );
}

export function WithdrawServicingSheet({ r, onClose }: { r: ServicingRequest; onClose: () => void }) {
  const toast = useToast();
  const withdraw = useWithdrawServicing(r.policyId);
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit } = useForm({ defaultValues: { note: '' } });
  const save = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await withdraw.mutateAsync({ id: r.id, version: r.version, note: v.note.trim() || undefined });
      toast('Request withdrawn');
      onClose();
    } catch (e) {
      setBanner(isStale(e) ? STALE : problemMessage(e));
    }
  });
  return (
    <FormSheet title="Withdraw request" submitLabel="Withdraw" danger onClose={onClose} onSubmit={save} submitting={withdraw.isPending} banner={banner}>
      <p className="text-sm text-muted">The customer no longer wants it. The policy stays as it is.</p>
      <Field label="Why" htmlFor="wd-note">
        <TextArea id="wd-note" maxLength={1000} {...register('note')} />
      </Field>
    </FormSheet>
  );
}

interface RefundValues {
  status: RefundStatus;
  basis: RefundBasis;
  estimatedAmount: string;
  confirmedAmount: string;
  confirmedOn: string;
  paidAmount: string;
  paidOn: string;
  paymentReference: string;
  note: string;
}

const str = (n?: number) => (n == null ? '' : String(n));

/** The refund the insurer pays the customer: we record what it confirmed and paid, never pay it ourselves. */
export function RefundSheet({ r, onClose }: { r: ServicingRequest; onClose: () => void }) {
  const toast = useToast();
  const update = useUpdateRefund(r.policyId);
  const f = r.refund!;
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError } = useForm<RefundValues>({
    defaultValues: { status: f.status, basis: f.basis, estimatedAmount: str(f.estimatedAmount), confirmedAmount: str(f.confirmedAmount), confirmedOn: f.confirmedOn ?? '', paidAmount: str(f.paidAmount), paidOn: f.paidOn ?? '', paymentReference: f.paymentReference ?? '', note: f.note ?? '' },
  });
  const status = useWatch({ control, name: 'status' });
  const confirmed = status === 'CONFIRMED' || status === 'PAID';
  const save = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await update.mutateAsync({
        id: r.id,
        version: f.version,
        status: v.status,
        basis: v.basis,
        estimatedAmount: v.estimatedAmount || undefined,
        confirmedAmount: confirmed ? v.confirmedAmount || undefined : v.confirmedAmount || undefined,
        confirmedOn: v.confirmedOn || undefined,
        paidAmount: v.status === 'PAID' ? v.paidAmount || undefined : undefined,
        paidOn: v.status === 'PAID' ? v.paidOn || undefined : undefined,
        paymentReference: v.paymentReference.trim() || undefined,
        note: v.note.trim() || undefined,
      });
      toast('Refund updated');
      onClose();
    } catch (e) {
      setBanner(isStale(e) ? STALE : applyProblem(e, setError));
    }
  });
  return (
    <FormSheet title="Refund" submitLabel="Save refund" onClose={onClose} onSubmit={save} submitting={update.isPending} banner={banner}>
      <p className="text-sm text-muted">The insurer pays the customer directly. Record what it confirmed and paid.</p>
      <SelectField control={control} name="status" label="Status" rules={{ required: 'Choose a status' }} options={(Object.keys(REFUND_STATUS) as RefundStatus[]).map((s) => ({ value: s, label: REFUND_STATUS[s] }))} />
      <SelectField control={control} name="basis" label="Basis" rules={{ required: 'Choose a basis' }} options={BASES} />
      <MoneyField control={control} name="estimatedAmount" label="Estimate" />
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField control={control} name="confirmedAmount" label="Confirmed by the insurer" rules={confirmed ? { required: 'Give the confirmed amount' } : undefined} />
        <DateField control={control} name="confirmedOn" label="Confirmed on" max={todayIso()} rules={confirmed ? { required: 'Give the date' } : undefined} />
      </div>
      {status === 'PAID' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField control={control} name="paidAmount" label="Paid to the customer" rules={{ required: 'Give the amount paid' }} />
          <DateField control={control} name="paidOn" label="Paid on" max={todayIso()} rules={{ required: 'Give the date' }} />
        </div>
      )}
      <Field label="Payment reference" htmlFor="rf-ref">
        <TextInput id="rf-ref" maxLength={100} {...register('paymentReference')} />
      </Field>
      <Field label="Note" htmlFor="rf-note">
        <TextArea id="rf-note" maxLength={1000} {...register('note')} />
      </Field>
    </FormSheet>
  );
}
