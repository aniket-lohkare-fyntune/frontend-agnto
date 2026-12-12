import { UserRoundSearch } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { Alert } from '../../../ui/Alert';
import { Button } from '../../../ui/Button';
import { DateInput, todayIso } from '../../../ui/DateField';
import { Field } from '../../../ui/Field';
import { TextInput } from '../../../ui/TextInput';
import { usePartySearch } from '../../leads/api';
import { blankSpoc, lateTransfer, ownerOf, proposerInput, transferLock, type Owner } from '../model';
import type { FormLock } from '../types';
import { Card, CardFooter, useCardContext, useCardHandle, useCardSaver } from './CardShell';

/** Motor only: who the vehicle was sold to. Pick an existing customer or enter a new person or company, and the RC transfer date. */
export function TransferCard({ locks = [] }: { locks?: FormLock[] }) {
  const { endorsement } = useCardContext();
  const saver = useCardSaver();
  const [owner, setOwner] = useState<Owner>(() => ownerOf(endorsement.transfer));
  const [saved, setSaved] = useState(() => JSON.stringify(ownerOf(endorsement.transfer)));
  const [local, setLocal] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const [text, setText] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setText(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const found = usePartySearch(text);
  const t = endorsement.transfer;
  const lock = transferLock(locks);
  const dirty = () => !lock && JSON.stringify(owner) !== saved;
  const set = (patch: Partial<Owner>) => { setOwner((o) => ({ ...o, ...patch })); setLocal({}); saver.setSaved(false); };
  const setSpoc = (patch: Partial<Owner['person']['spoc']>) => setPerson({ spoc: { ...owner.person.spoc, ...patch } });
  const setPerson = (patch: Partial<Owner['person']>) => set({ person: { ...owner.person, ...patch } });
  const late = lateTransfer(owner.rcTransferOn, todayIso());

  const save = async () => {
    if (lock) return false;
    const errors: Record<string, string> = {};
    if (owner.mode !== 'none') {
      if (!owner.rcTransferOn) errors.rcTransferOn = 'Please enter the RC transfer date.';
      if (owner.mode === 'existing' && !owner.party) errors.newProposerPartyId = 'Pick the new owner or enter their details.';
      if (owner.mode === 'new') {
        const p = owner.person;
        if (p.type === 'PERSON' ? !p.firstName.trim() : !p.legalName.trim()) errors.name = 'Enter the new owner’s name.';
        if (!p.mobile.trim() && !p.email.trim()) errors.mobile = 'Enter a mobile number or an email address.';
      }
    }
    setLocal(errors);
    if (Object.keys(errors).length) return false;
    const ok = await saver.run((version) => ({
      version,
      card: 'TRANSFER',
      ...(owner.mode === 'existing' && owner.party ? { newProposerPartyId: owner.party.id, rcTransferOn: owner.rcTransferOn } : {}),
      ...(owner.mode === 'new' ? { newProposer: proposerInput(owner.person), rcTransferOn: owner.rcTransferOn } : {}),
    }));
    if (ok) setSaved(JSON.stringify(owner));
    return ok;
  };
  useCardHandle('transfer', { dirty, save, showProblem: saver.setProblem });

  const errors = { ...saver.fields, ...local };
  const matches = saver.problem?.code === 'OWNER_ALREADY_A_CUSTOMER' ? saver.problem.matches : undefined;
  const count = Object.keys(errors).length;
  const nameError = errors.name ?? errors['newProposer.firstName'] ?? errors['newProposer.legalName'];
  const mobileError = errors.mobile ?? errors['newProposer.mobile'];
  const partyError = errors.newProposerPartyId;
  return (
    <Card id="transfer" title="Transfer of ownership" hint="Only when the vehicle was sold. The old owner stays in the history." saved={saver.saved && !dirty()}>
      <p className="text-sm text-muted">Current owner: <span className="font-medium text-ink">{t?.currentProposerName ?? endorsement.policy.customerName}</span></p>
      {lock && <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden /> Being changed in another endorsement: {lock.reason}</p>}
      <fieldset disabled={!!lock} className="contents">
      <div role="group" aria-label="Transfer" className="flex flex-wrap gap-2">
        {([['none', 'No transfer'], ['existing', 'Existing customer'], ['new', 'New person or company']] as const).map(([mode, label]) => (
          <button key={mode} type="button" aria-pressed={owner.mode === mode} onClick={() => set({ mode })}
            className={`h-10 rounded-full px-4 text-sm font-medium ${owner.mode === mode ? 'bg-brand text-brand-ink' : 'bg-rail hover:bg-line'}`}>{label}</button>
        ))}
      </div>
      {owner.mode === 'existing' && (
        <div className="flex flex-col gap-3">
          {owner.party ? (
            <p className="flex items-center gap-2 rounded-lg bg-rail px-3 py-2 text-sm"><UserRoundSearch className="size-4 text-muted" aria-hidden /> New owner: <span className="font-semibold">{owner.party.name}</span>
              <button type="button" className="ml-auto font-medium text-brand hover:underline" onClick={() => set({ party: undefined })}>Change</button></p>
          ) : (
            <Field label="Find the new owner" htmlFor="transfer-search" error={errors.newProposerPartyId} hint="Search by name or mobile number (at least 2 characters).">
              <TextInput id="transfer-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} invalid={!!errors.newProposerPartyId} autoComplete="off" />
            </Field>
          )}
          {owner.party && partyError && <p role="alert" className="text-[13px] text-danger">{partyError}</p>}
          {!owner.party && text.length >= 2 && (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {(found.data ?? []).map((p) => (
                <li key={p.id}>
                  <button type="button" className="flex min-h-12 w-full flex-col items-start px-3 py-2 text-left hover:bg-rail" onClick={() => set({ party: { id: p.id, name: p.displayName } })}>
                    <span className="font-medium">{p.displayName}</span>
                    <span className="text-sm text-muted">{p.mobile ?? p.email ?? '—'}</span>
                  </button>
                </li>
              ))}
              {found.isSuccess && !found.data.length && <li className="px-3 py-3 text-sm text-muted">No customer matches. Enter them as a new person or company.</li>}
            </ul>
          )}
        </div>
      )}
      {owner.mode === 'new' && (
        <div className="flex flex-col gap-4">
          <div role="group" aria-label="Type of owner" className="grid grid-cols-2 gap-3">
            {(['PERSON', 'ORGANISATION'] as const).map((type) => (
              <button key={type} type="button" aria-pressed={owner.person.type === type} onClick={() => setPerson({ type, extra: {}, spoc: blankSpoc() })}
                className={`h-12 rounded-lg border text-[15px] ${owner.person.type === type ? 'border-brand bg-brand-soft text-brand-strong' : 'border-line'}`}>{type === 'PERSON' ? 'Individual' : 'Company'}</button>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {owner.person.type === 'PERSON' ? (
              <>
                <Field label="First name" htmlFor="transfer-first" required error={nameError}><TextInput id="transfer-first" value={owner.person.firstName} invalid={!!nameError} onChange={(e) => setPerson({ firstName: e.target.value })} /></Field>
                <Field label="Last name" htmlFor="transfer-last"><TextInput id="transfer-last" value={owner.person.lastName} onChange={(e) => setPerson({ lastName: e.target.value })} /></Field>
              </>
            ) : (
              <Field label="Company name" htmlFor="transfer-legal" required error={nameError} className="md:col-span-2"><TextInput id="transfer-legal" value={owner.person.legalName} invalid={!!nameError} onChange={(e) => setPerson({ legalName: e.target.value })} /></Field>
            )}
            <Field label="Mobile" htmlFor="transfer-mobile" error={mobileError}><TextInput id="transfer-mobile" inputMode="tel" maxLength={10} value={owner.person.mobile} invalid={!!mobileError} onChange={(e) => setPerson({ mobile: e.target.value })} /></Field>
            <Field label="Email" htmlFor="transfer-email" error={errors['newProposer.email']}><TextInput id="transfer-email" inputMode="email" value={owner.person.email} invalid={!!errors['newProposer.email']} onChange={(e) => setPerson({ email: e.target.value })} /></Field>
            <Field label="PAN (optional)" htmlFor="transfer-pan" error={errors['newProposer.pan']}><TextInput id="transfer-pan" value={owner.person.pan} maxLength={10} className="uppercase" invalid={!!errors['newProposer.pan']} onChange={(e) => setPerson({ pan: e.target.value })} /></Field>
          </div>
          {owner.person.type === 'ORGANISATION' && (
            <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-3">
              <legend className="px-1 text-sm font-medium">Contact person (optional)</legend>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="First name" htmlFor="transfer-spoc-first" error={errors['newProposer.spoc.firstName']}><TextInput id="transfer-spoc-first" value={owner.person.spoc.firstName} invalid={!!errors['newProposer.spoc.firstName']} onChange={(e) => setSpoc({ firstName: e.target.value })} /></Field>
                <Field label="Last name" htmlFor="transfer-spoc-last" error={errors['newProposer.spoc.lastName']}><TextInput id="transfer-spoc-last" value={owner.person.spoc.lastName} invalid={!!errors['newProposer.spoc.lastName']} onChange={(e) => setSpoc({ lastName: e.target.value })} /></Field>
                <Field label="Mobile" htmlFor="transfer-spoc-mobile" error={errors['newProposer.spoc.mobile']}><TextInput id="transfer-spoc-mobile" inputMode="tel" maxLength={10} value={owner.person.spoc.mobile} invalid={!!errors['newProposer.spoc.mobile']} onChange={(e) => setSpoc({ mobile: e.target.value })} /></Field>
                <Field label="Email" htmlFor="transfer-spoc-email" error={errors['newProposer.spoc.email']}><TextInput id="transfer-spoc-email" inputMode="email" value={owner.person.spoc.email} invalid={!!errors['newProposer.spoc.email']} onChange={(e) => setSpoc({ email: e.target.value })} /></Field>
                <Field label="PAN (optional)" htmlFor="transfer-spoc-pan" error={errors['newProposer.spoc.pan']}><TextInput id="transfer-spoc-pan" value={owner.person.spoc.pan} maxLength={10} className="uppercase" invalid={!!errors['newProposer.spoc.pan']} onChange={(e) => setSpoc({ pan: e.target.value })} /></Field>
              </div>
            </fieldset>
          )}
          {errors.newProposer && <p role="alert" className="text-[13px] text-danger">{errors.newProposer}</p>}
          <p className="text-[13px] text-muted">The customer is created when the insurer approves the endorsement.</p>
        </div>
      )}
      {matches && (
        <Alert>
          <div className="flex flex-col gap-2">
            <p>The new owner is already a customer. Pick the existing customer instead.</p>
            {matches.map((m, i) => m.partyId ? (
              <Button key={i} variant="secondary" className="self-start" onClick={() => set({ mode: 'existing', party: { id: m.partyId as string, name: m.name ?? 'Existing customer' } })}>Use {m.name ?? 'this customer'}{m.matchedOn?.length ? ` (same ${m.matchedOn.join(' and ').toLowerCase()})` : ''}</Button>
            ) : <p key={i} className="text-sm">A customer you cannot see already has this {(m.matchedOn ?? ['detail']).join(' and ').toLowerCase()}. Ask someone who can see them.</p>)}
          </div>
        </Alert>
      )}
      {owner.mode !== 'none' && (
        <Field label="RC transfer date" htmlFor="transfer-date" required error={errors.rcTransferOn}>
          <DateInput id="transfer-date" value={owner.rcTransferOn} max={todayIso()} invalid={!!errors.rcTransferOn} onChange={(v) => set({ rcTransferOn: v })} />
        </Field>
      )}
      </fieldset>
      {late && <Alert tone="info">The RC was transferred more than 14 days ago. Check the insurer accepts a late transfer.</Alert>}
      <CardFooter onSave={() => void save()} saving={saver.saving} disabled={!!lock} summary={matches ? undefined : partyError && owner.party ? partyError : count ? `${count} ${count === 1 ? 'field needs' : 'fields need'} fixing.` : saver.problem?.summary} />
    </Card>
  );
}
