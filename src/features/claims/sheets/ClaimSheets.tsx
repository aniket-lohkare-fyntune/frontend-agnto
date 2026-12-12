import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { api, ApiProblem, problemMessage, type Page } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { applyProblem } from '../../../lib/problem';
import { optionsOf } from '../../../lib/enums';
import { DateTimeField } from '../../../ui/DateTimeField';
import { Field } from '../../../ui/Field';
import { FormSheet } from '../../../ui/FormSheet';
import { OptionSelect, OptionSelectField, type OptionValue } from '../../../ui/OptionSelect';
import { SelectField } from '../../../ui/SelectField';
import { TextArea, TextInput } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { fetchAssignees, isStale, linkClaimPolicy, storeClaim, useAssignClaim, useDismissDuplicate, useLinkClaim, useLogContact, useSetNextAction, useUnlinkClaim } from '../api';
import { coverText } from '../ClaimBits';
import { PolicyPicker } from '../PolicyPicker';
import { CONTACT_AUDIENCE, CONTACT_CHANNEL, LINK_KIND } from '../labels';
import type { Claim, ClaimContactAudience, ClaimContactChannel, ClaimDuplicate, ClaimLink, ClaimLinkKind, ClaimRow } from '../types';

export const STALE = 'This claim changed while you were here. The latest version is loaded — check it and try again.';
const bannerOf = (e: unknown, apply: () => string | undefined) => (isStale(e) ? STALE : apply());

/** The sheets the claim page can open, and the ones a list row or deep link (`?do=`) may start. */
export type ClaimSheetName = 'assign' | 'next' | 'contact' | 'link';
export const QUICK_CLAIM_SHEETS: ClaimSheetName[] = ['assign', 'next', 'contact', 'link'];

interface SheetProps {
  claim: Claim;
  onClose: () => void;
  /** Called after a save; the page decides where to go (back to the list when the sheet was opened from a row). */
  onDone: () => void;
}

export function AssignSheet({ claim, onClose, onDone }: SheetProps) {
  const toast = useToast();
  const { me } = useAuth();
  const assign = useAssignClaim(claim.id);
  const [banner, setBanner] = useState<string>();
  const canPick = claim.allowedActions.includes('ASSIGN');
  const { control, handleSubmit, setError, setValue } = useForm<{ assignee: OptionValue | null }>({
    defaultValues: { assignee: claim.handlerUserId ? { id: claim.handlerUserId, text: claim.handlerName ?? 'Current handler' } : null },
  });
  const send = async (assigneeUserId: string | undefined) => {
    setBanner(undefined);
    try {
      await assign.mutateAsync({ version: claim.version, assigneeUserId });
      toast(assigneeUserId ? 'Claim assigned' : 'Claim unassigned');
      onDone();
    } catch (e) {
      if (e instanceof ApiProblem && e.code === 'INVALID_CLAIM_ASSIGNEE') setError('assignee', { type: 'server', message: problemMessage(e) });
      else setBanner(bannerOf(e, () => problemMessage(e)));
    }
  };
  const submit = handleSubmit((v) => send(canPick ? v.assignee?.id : me?.user.id));
  return (
    <FormSheet title="Assign claim" submitLabel={canPick ? 'Save' : 'Take this claim'} onClose={onClose} onSubmit={submit} submitting={assign.isPending} banner={banner}>
      {canPick ? (
        <>
          <OptionSelectField
            control={control}
            name="assignee"
            label="Handler"
            source="claim-handlers"
            placeholder="Type a name; clear to unassign"
            hint="Only active people who can handle claims and are within your reach are listed."
            fetchOptions={async (q) => ({ items: (await fetchAssignees(q)).map((u) => ({ value: u.id, label: u.fullName })), freeTextAllowed: false })}
          />
          {claim.allowedActions.includes('ASSIGN_TO_ME') && me && (
            <button type="button" className="self-start text-sm font-medium text-brand hover:underline"
              onClick={() => setValue('assignee', { id: me.user.id, text: me.user.fullName })}>
              Assign to me
            </button>
          )}
        </>
      ) : (
        <p className="text-sm text-muted">You will become the handler of {claim.reference}.</p>
      )}
    </FormSheet>
  );
}

export function NextActionSheet({ claim, onClose, onDone }: SheetProps) {
  const toast = useToast();
  const set = useSetNextAction(claim.id);
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError } = useForm({
    defaultValues: { nextAction: claim.nextAction ?? '', dueAt: claim.nextActionDueAt ?? '' },
  });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await set.mutateAsync({ version: claim.version, nextAction: v.nextAction.trim() || undefined, dueAt: v.dueAt || undefined });
      toast('Next action saved');
      onDone();
    } catch (e) {
      setBanner(bannerOf(e, () => applyProblem(e, setError)));
    }
  });
  return (
    <FormSheet title="Set next action" submitLabel="Save" onClose={onClose} onSubmit={submit} submitting={set.isPending} banner={banner}>
      <Field label="Next action" htmlFor="claim-next" hint="For example: collect the RC copy, chase the insurer for the survey.">
        <TextInput id="claim-next" maxLength={300} {...register('nextAction')} />
      </Field>
      <DateTimeField control={control} name="dueAt" label="Due" hint="India time." />
    </FormSheet>
  );
}

export function ContactSheet({ claim, onClose, onDone }: SheetProps) {
  const toast = useToast();
  const log = useLogContact(claim.id);
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, formState } = useForm({
    defaultValues: { channel: '' as ClaimContactChannel | '', audience: '' as ClaimContactAudience | '', note: '' },
  });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await log.mutateAsync({ channel: v.channel, audience: v.audience, note: v.note.trim() });
      toast('Contact logged');
      onDone();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });
  return (
    <FormSheet title="Log contact" submitLabel="Log contact" onClose={onClose} onSubmit={submit} submitting={log.isPending} banner={banner}>
      <p className="text-sm text-muted">A timeline note of who was told or asked what. Nothing is sent.</p>
      <SelectField control={control} name="audience" label="Spoke to" rules={{ required: 'Choose who you contacted' }} options={optionsOf(CONTACT_AUDIENCE)} />
      <SelectField control={control} name="channel" label="How" rules={{ required: 'Choose how' }} options={optionsOf(CONTACT_CHANNEL)} />
      <Field label="Note" htmlFor="contact-note" required error={formState.errors.note?.message}>
        <TextArea id="contact-note" maxLength={1000} invalid={!!formState.errors.note} {...register('note', { validate: (n) => !!n.trim() || 'Write what was said' })} />
      </Field>
    </FormSheet>
  );
}

const LINK_KINDS = (Object.keys(LINK_KIND) as ClaimLinkKind[]).map((value) => ({ value, label: LINK_KIND[value] }));

/** Links another claim of yours (found by its number): the same incident, a duplicate, or a supplementary claim. */
export function LinkSheet({ claim, onClose, onDone, initial }: SheetProps & { initial?: { id: string; text: string; kind?: ClaimLinkKind } }) {
  const toast = useToast();
  const link = useLinkClaim(claim.id);
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, setError, formState } = useForm<{ other: OptionValue | null; kind: ClaimLinkKind; reason: string }>({
    defaultValues: { other: initial ?? null, kind: initial?.kind ?? 'SAME_INCIDENT', reason: '' },
  });
  const other = useController({ control, name: 'other', rules: { validate: (v) => !!v?.id || 'Choose the claim to link' } });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await link.mutateAsync({ version: claim.version, linkedClaimId: v.other!.id!, kind: v.kind, reason: v.reason.trim() });
      toast('Claims linked');
      onDone();
    } catch (e) {
      setBanner(bannerOf(e, () => applyProblem(e, setError, (f) => (f === 'linkedClaimId' ? 'other' : f))));
    }
  });
  return (
    <FormSheet title="Link claim" submitLabel="Link" onClose={onClose} onSubmit={submit} submitting={link.isPending} banner={banner}>
      <Field label="Other claim" htmlFor="link-other" required error={other.fieldState.error?.message}>
        <OptionSelect
          id="link-other"
          source={`claim-search:${claim.id}`}
          value={other.field.value}
          onChange={other.field.onChange}
          invalid={!!other.fieldState.error}
          clearable
          placeholder="Type a claim number, policy number or customer"
          fetchOptions={async (q) => {
            const found = await api<Page<ClaimRow>>('/claims', { query: { q, view: 'ALL', size: 10 } });
            return {
              items: found.content.filter((c) => c.id !== claim.id && c.intakeState === 'COMPLETE')
                .map((c) => ({ value: c.id, label: `${c.reference} · ${c.customerName ?? 'Customer not known'} · ${coverText(c)}` })),
              freeTextAllowed: false,
            };
          }}
        />
      </Field>
      <SelectField control={control} name="kind" label="How they relate" rules={{ required: true }} options={LINK_KINDS}
        hint="Same incident: for example own damage and third party of one accident. Duplicate of: the same episode reported twice. Supplementary: a further claim on the same episode, such as pre or post hospitalisation." />
      <Field label="Why" htmlFor="link-reason" required error={formState.errors.reason?.message}>
        <TextArea id="link-reason" maxLength={500} invalid={!!formState.errors.reason} {...register('reason', { validate: (n) => !!n.trim() || 'Say why they belong together' })} />
      </Field>
    </FormSheet>
  );
}

/** Says a suggested duplicate is a different episode; it is not suggested again. */
export function DismissSheet({ claim, other, onClose, onDone }: SheetProps & { other: ClaimDuplicate }) {
  const toast = useToast();
  const dismiss = useDismissDuplicate(claim.id, other.claimId);
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm({ defaultValues: { reason: '' } });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await dismiss.mutateAsync({ version: claim.version, reason: v.reason.trim() });
      toast('Marked as a different event');
      onDone();
    } catch (e) {
      setBanner(bannerOf(e, () => applyProblem(e, setError)));
    }
  });
  return (
    <FormSheet title={`Different event from ${other.reference}`} submitLabel="Dismiss" onClose={onClose} onSubmit={submit} submitting={dismiss.isPending} banner={banner}>
      <p className="text-sm text-muted">{other.reference} will not be suggested again for this claim.</p>
      <Field label="Why it is a different event" htmlFor="dismiss-reason" required error={formState.errors.reason?.message}>
        <TextArea id="dismiss-reason" maxLength={500} invalid={!!formState.errors.reason} {...register('reason', { validate: (n) => !!n.trim() || 'Say why' })} />
      </Field>
    </FormSheet>
  );
}

/** Links a claim reported without a policy to its policy (the policy's LOB must match). */
export function LinkPolicySheet({ claim, onClose, onDone }: SheetProps) {
  const toast = useToast();
  const qc = useQueryClient();
  const [banner, setBanner] = useState<string>();
  const [busy, setBusy] = useState(false);
  const pick = async (policyId: string) => {
    setBanner(undefined);
    setBusy(true);
    try {
      storeClaim(qc, await linkClaimPolicy(claim.id, claim.version, policyId));
      toast('Policy linked');
      onDone();
    } catch (e) {
      if (isStale(e)) void qc.invalidateQueries({ queryKey: ['claims', 'one', claim.id] });
      setBanner(bannerOf(e, () => problemMessage(e)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormSheet title="Link policy" submitLabel="Close" onClose={onClose} onSubmit={onClose} submitting={busy} banner={banner}>
      <p className="text-sm text-muted">Choose the policy this claim is about. The policy’s cover is then shown with the claim.</p>
      <PolicyPicker lob={claim.lob} onPick={(p) => void pick(p.id)} />
    </FormSheet>
  );
}

/** Removes a link between two claims. */
export function UnlinkDialog({ claim, link, onClose, onDone }: SheetProps & { link: ClaimLink }) {
  const toast = useToast();
  const unlink = useUnlinkClaim(claim.id, link.id);
  const [banner, setBanner] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm({ defaultValues: { reason: '' } });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await unlink.mutateAsync({ version: claim.version, reason: v.reason.trim() });
      toast('Claims unlinked');
      onDone();
    } catch (e) {
      setBanner(bannerOf(e, () => applyProblem(e, setError)));
    }
  });
  return (
    <FormSheet title={`Unlink ${link.reference ?? 'this claim'}`} submitLabel="Unlink" danger onClose={onClose} onSubmit={submit} submitting={unlink.isPending} banner={banner}>
      <p className="text-sm text-muted">The two claims stop being shown as related. Neither claim’s status changes, and your reason is kept on this claim’s activity.</p>
      <Field label="Why they are not related" htmlFor="unlink-reason" required error={formState.errors.reason?.message}>
        <TextArea id="unlink-reason" maxLength={500} invalid={!!formState.errors.reason} {...register('reason', { validate: (n) => !!n.trim() || 'Say why the link is removed' })} />
      </Field>
    </FormSheet>
  );
}
