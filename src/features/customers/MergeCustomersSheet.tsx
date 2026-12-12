import { useMutation, useQuery } from '@tanstack/react-query';
import { GENDER, type Gender } from '../../lib/enums';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiProblem, problemMessage, type Page } from '../../lib/api';
import { formatAddress } from '../../lib/geo';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { Select } from '../../ui/SelectField';
import { TextArea } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { useParty } from '../leads/api';
import type { PartyDetail } from '../leads/types';
import { useCustomerMutation, type Candidate, type MergeCommand, type MergePreview } from './api';
import { CustomerPicker, PageControls } from './CustomerControls';

const LABELS: Record<string, string> = { firstName: 'First name', middleName: 'Middle name', lastName: 'Last name', gender: 'Gender', dateOfBirth: 'Date of birth', pan: 'PAN', ckycNumber: 'CKYC number', legalName: 'Company name', gstin: 'GSTIN', cin: 'CIN', preferredLanguage: 'Preferred language' };
const RECORD_LABELS: Record<string, string> = { 'insurance_record.proposer_party_id': 'Proposer policies and proposals', 'insurance_record.referred_by_party_id': 'Policy and proposal referrals', 'person_detail.party_id': 'Insured member records', 'nominee.nominee_party_id': 'Nominee records', 'nominee.appointee_party_id': 'Appointee records', 'lead.party_id': 'Leads', 'lead.referred_by_party_id': 'Lead referrals', 'lead_capture.party_id': 'Lead captures', 'party_document.party_id': 'Customer documents' };
const valueText = (value: unknown, key?: string) => value === null || value === undefined || value === '' ? 'Not on file'
  : key === 'gender' ? GENDER[value as Gender] ?? String(value) : String(value);

export function MergeCustomersSheet({ customer, onClose }: { customer?: PartyDetail; onClose: () => void }) {
  const [primary, setPrimary] = useState<{ id?: string; text?: string } | null>(customer ? { id: customer.id, text: customer.displayName } : null);
  const [other, setOther] = useState<{ id?: string; text?: string } | null>(null);
  const [preview, setPreview] = useState<MergePreview>();
  const [sources, setSources] = useState<Record<string, string>>({});
  const [mobile, setMobile] = useState<string | null>(null), [email, setEmail] = useState<string | null>(null), [address, setAddress] = useState<string | null>(null);
  const [reason, setReason] = useState(''); const [banner, setBanner] = useState<string>();
  const [confirm, setConfirm] = useState(false), [discard, setDiscard] = useState(false), [unknown, setUnknown] = useState(false);
  const [suggestions, setSuggestions] = useState(false), [candidatePage, setCandidatePage] = useState(0), [candidateStatus, setCandidateStatus] = useState('OPEN');
  const candidates = useQuery({ queryKey: ['customers', 'duplicates', candidateStatus, candidatePage], queryFn: () => api<Page<Candidate>>('/parties/match-candidates', { query: { status: candidateStatus, page: candidatePage, size: 10 } }), enabled: suggestions && !preview });
  const primaryParty = useParty(primary?.id);
  const navigate = useNavigate(); const toast = useToast();
  const attempt = useRef<{ key: string; body: MergeCommand } | undefined>(undefined);
  const preparation = useMutation({ mutationFn: (pair: { primaryId: string; otherId: string }) => api<MergePreview>('/parties/merge-preview', { method: 'POST', body: pair }) });
  const execution = useCustomerMutation(({ body, key }: { body: MergeCommand; key: string }) => api<{ survivorId: string }>('/parties/merges', { method: 'POST', body, headers: { 'Idempotency-Key': key } }));
  const pending = preparation.isPending || execution.isPending;
  const close = () => { if (pending) return; if (preview || other || reason) setDiscard(true); else onClose(); };
  const prepare = async () => {
    if (pending) return;
    if (!primary?.id || !other?.id) { setBanner('Choose two customers to compare.'); return; }
    setBanner(undefined);
    try {
      const result = await preparation.mutateAsync({ primaryId: primary.id, otherId: other.id });
      setPreview(result); setSources({}); setMobile(null); setEmail(null); setAddress(null); attempt.current = undefined;
    } catch (error) { setBanner(problemMessage(error)); }
  };
  const command = (): MergeCommand | undefined => {
    if (!preview) return;
    if (!reason.trim()) { setBanner('Enter a reason confirming why these records represent the same customer.'); return; }
    const missing = preview.fields.find(field => field.conflict && !field.locked && !sources[field.key]);
    if (missing) { setBanner(`Choose which ${LABELS[missing.key] ?? missing.key} to keep.`); return; }
    for (const type of ['MOBILE', 'EMAIL']) {
      const choices = preview.contacts.filter(c => c.type === type);
      if (new Set(choices.filter(c => c.primary).map(c => c.value)).size > 1 && !(type === 'MOBILE' ? mobile : email)) { setBanner(`Choose the primary ${type.toLowerCase()}.`); return; }
    }
    if (preview.addresses.filter(a => a.primary).length > 1 && !address) { setBanner('Choose the primary address.'); return; }
    return { primaryId: preview.primary.id, otherId: preview.other.id, version: preview.version, sources, primaryMobileId: mobile ?? undefined, primaryEmailId: email ?? undefined, primaryAddressId: address ?? undefined, reason: reason.trim() };
  };
  const submit = () => { setBanner(undefined); if (unknown || command()) setConfirm(true); };
  const merge = async () => {
    if (execution.isPending) return;
    const body = unknown ? attempt.current?.body : command(); if (!body) return;
    if (!attempt.current || JSON.stringify(attempt.current.body) !== JSON.stringify(body)) attempt.current = { key: crypto.randomUUID(), body };
    setBanner(undefined);
    try {
      const result = await execution.mutateAsync(attempt.current) as { survivorId: string };
      toast('Customers merged'); onClose(); navigate(`/customers/${result.survivorId}`, { replace: true });
    } catch (error) {
      setConfirm(false); setBanner(problemMessage(error));
      if (!(error instanceof ApiProblem) || error.status >= 500) { setUnknown(true); setBanner('The merge result is unknown. Retry the same merge to retrieve its outcome.'); }
    }
  };
  return <>
    <FormSheet title="Merge customers" submitLabel={!preview ? 'Compare customers' : unknown ? 'Retry same merge' : 'Review merge'} wide="xl" onClose={close} onSubmit={!preview ? prepare : submit} submitting={pending} submitDisabled={!!preview?.blockers.length} banner={banner}>
      {!preview ? <>
        <p className="text-sm text-muted">Choose the primary customer whose ID will remain, then compare the duplicate before merging.</p>
        <CustomerPicker id="merge-primary" label="Primary customer to keep" value={primary} onChange={value => { setPrimary(value); setOther(null); }} />
        <CustomerPicker key={primary?.id} id="merge-other" label="Duplicate customer" value={other} onChange={setOther} type={primaryParty.data?.type} exclude={primary?.id} />
        <Button variant="ghost" onClick={() => setSuggestions(v => !v)} aria-expanded={suggestions}>Browse duplicate suggestions</Button>
        {suggestions && <section className="rounded-xl border border-line p-4"><Field label="Suggestion status" htmlFor="candidate-status"><Select id="candidate-status" value={candidateStatus} onChange={v => { setCandidateStatus(v ?? 'OPEN'); setCandidatePage(0); }} options={[{ value: 'OPEN', label: 'Awaiting review' }, { value: 'CONFIRMED', label: 'Confirmed duplicates' }]} /></Field>
          {candidates.isLoading && <p role="status" className="mt-3 text-sm text-muted">Loading suggestions…</p>}{candidates.error && <Alert>{problemMessage(candidates.error)} <Button variant="secondary" onClick={() => candidates.refetch()}>Try again</Button></Alert>}
          {candidates.data?.content.length === 0 && <p className="mt-3 text-sm text-muted">No duplicate suggestions in this view.</p>}
          <ul className="mt-3 divide-y divide-line">{candidates.data?.content.map(c => <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span>{c.partyA.displayName} / {c.partyB.displayName}<span className="block text-xs text-muted">Matched on {c.matchedOn.join(', ')}</span></span><Button variant="secondary" onClick={() => { setPrimary({ id: c.partyA.id, text: c.partyA.displayName }); setOther({ id: c.partyB.id, text: c.partyB.displayName }); }}>Compare this pair</Button></li>)}</ul>{candidates.data && <PageControls {...candidates.data} page={candidatePage} onChange={setCandidatePage} />}
        </section>}
      </> : <>
        <div className="rounded-xl border border-line p-4"><p className="font-semibold">Keep {preview.primary.displayName}</p><p className="mt-1 text-sm text-muted">Merge {preview.other.displayName} into this customer. Policy documents and issued identity snapshots retain their original contents.</p></div>
        {preview.blockers.map(blocker => <Alert key={blocker}>{blocker}</Alert>)}
        {!unknown && <Button variant="secondary" className="self-start" onClick={() => { setPreview(undefined); setBanner(undefined); }}>Change customers or primary record</Button>}
        {!unknown && <Button variant="ghost" className="self-start" loading={preparation.isPending} onClick={prepare}>Refresh comparison</Button>}
        <fieldset disabled={unknown || pending} className="flex flex-col gap-4"><legend className="mb-3 font-semibold">Choose details to keep</legend>
          {preview.fields.map(field => <fieldset key={field.key} className="rounded-lg border border-line p-3"><legend className="px-1 text-sm font-medium">{LABELS[field.key] ?? field.key}{field.conflict ? ' · Different values' : ''}{field.locked ? ' · Verified, locked' : ''}</legend>
            {field.locked || !field.conflict ? <p className="text-sm">{valueText(field.locked || field.primaryValue != null ? field.primaryValue : field.otherValue, field.key)}</p> : <div className="grid gap-2 md:grid-cols-2">{[{ id: preview.primary.id, name: 'Primary', value: field.primaryValue }, { id: preview.other.id, name: 'Duplicate', value: field.otherValue }].map(source => <label key={source.id} className="flex cursor-pointer items-start gap-2 rounded-lg bg-rail p-3 text-sm"><input type="radio" name={`merge-${field.key}`} value={source.id} className="mt-1" checked={sources[field.key] === source.id} onChange={() => setSources(previous => ({ ...previous, [field.key]: source.id }))} /><span><span className="block text-xs text-muted">{source.name}</span>{valueText(source.value, field.key)}</span></label>)}</div>}
          </fieldset>)}
          {(['MOBILE', 'EMAIL'] as const).map(type => { const options = preview.contacts.filter(c => c.type === type).map(c => ({ value: c.id, label: `${c.value} · ${c.partyId === preview.primary.id ? 'Primary customer' : 'Duplicate'}` })); return options.length > 0 && <Field key={type} label={`Primary ${type.toLowerCase()}`} htmlFor={`merge-${type}`} hint="All distinct contact details will be retained."><Select id={`merge-${type}`} value={type === 'MOBILE' ? mobile : email} onChange={type === 'MOBILE' ? setMobile : setEmail} options={options} placeholder="Keep current primary unless values conflict" /></Field>; })}
          {preview.addresses.length > 0 && <Field label="Primary address" htmlFor="merge-address" hint="All distinct addresses will be retained."><Select id="merge-address" value={address} onChange={setAddress} options={preview.addresses.map(a => ({ value: a.id, label: formatAddress(a) ?? a.line1 }))} placeholder="Choose an address if both customers have one" /></Field>}
          <Field label="Reason for merging" htmlFor="merge-reason" required><TextArea id="merge-reason" className="resize-none" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></Field>
        </fieldset>
        <section><h3 className="font-semibold">Records affected</h3><ul className="mt-2 space-y-1 text-sm text-muted">{Object.entries(preview.affectedRecords).filter(([, count]) => count > 0).map(([key, count]) => <li key={key}>{RECORD_LABELS[key] ?? 'Related records'}: {count}</li>)}</ul><p className="mt-2 text-sm text-muted">{preview.endingRelationships.length} duplicate or self relationship{preview.endingRelationships.length === 1 ? '' : 's'} will end. Other active relationships move to the primary customer.</p></section>
      </>}
    </FormSheet>
    <ConfirmDialog open={confirm} title="Merge these customers permanently?" onClose={() => { if (!execution.isPending) setConfirm(false); }} actions={<><Button variant="secondary" disabled={execution.isPending} onClick={() => setConfirm(false)}>Back to review</Button><Button variant="danger" loading={execution.isPending} onClick={merge}>Merge customers</Button></>}>{preview && <p>{preview.other.displayName} will be merged into {preview.primary.displayName}. The duplicate record will be retired. This action cannot be undone.</p>}</ConfirmDialog>
    <ConfirmDialog open={discard} title="Close merge review?" onClose={() => setDiscard(false)} actions={<><Button variant="secondary" onClick={() => setDiscard(false)}>Keep reviewing</Button><Button variant="danger" onClick={onClose}>Close review</Button></>}>{unknown ? 'The previous result is unknown. Retry the same merge before closing to retrieve its outcome.' : 'Your merge selections have not been applied.'}</ConfirmDialog>
  </>;
}
