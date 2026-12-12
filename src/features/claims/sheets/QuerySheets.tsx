import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { plainDate } from '../../../lib/format';
import { applyProblem } from '../../../lib/problem';
import { DateField, todayIso } from '../../../ui/DateField';
import { Field } from '../../../ui/Field';
import { FormSheet } from '../../../ui/FormSheet';
import { SearchInput } from '../../../ui/SearchInput';
import { TextArea, TextInput } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { isStale, useClaimDocumentTypes, useRaiseQuery, useResolveQuery } from '../api';
import { askedLine, raiseProblem, splitTypes } from '../insurerModel';
import { claimStatusName, isEnded } from '../labels';
import type { Claim, ClaimDocumentType, ClaimQuery } from '../types';
import { LetterPicker, noLetters, useAttachLetters, type LetterState } from './LetterPicker';
import { STALE } from './ClaimSheets';

const STALE_KEPT = `${STALE} Your entries are kept.`;
const SHOWN = 8;

/**
 * Picks the document types the insurer asked for: the ones suggested for this claim first, then every other claim
 * type (a long list, so it is searchable and capped with "Show all").
 */
function DocumentTypePicker({ claim, value, onChange }: { claim: Claim; value: string[]; onChange: (codes: string[]) => void }) {
  const types = useClaimDocumentTypes(claim);
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const { suggested, others } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (types.data ?? []).filter((t) => !needle || t.label.toLowerCase().includes(needle) || t.code.toLowerCase().includes(needle));
    return splitTypes(list);
  }, [types.data, q]);
  const toggle = (code: string, on: boolean) => onChange(on ? [...value, code] : value.filter((c) => c !== code));
  const row = (t: ClaimDocumentType) => (
    <label key={t.code} className="flex min-h-11 items-center gap-3 rounded-lg px-2 hover:bg-rail">
      <input type="checkbox" className="size-5 shrink-0" checked={value.includes(t.code)} onChange={(e) => toggle(t.code, e.target.checked)} />
      <span className="min-w-0 text-sm">{t.label}</span>
    </label>
  );
  // Ticked ones stay listed even when they would fall under "Show all".
  const visibleOthers = all || q ? others : others.filter((t, i) => i < SHOWN || value.includes(t.code));
  return (
    <fieldset className="flex flex-col gap-2" aria-label="Documents asked for">
      <legend className="mb-1 text-sm font-medium">Documents asked for{value.length ? ` (${value.length})` : ''}</legend>
      {types.isLoading && <p className="text-sm text-muted">Loading document types…</p>}
      {types.isError && <p className="text-sm text-danger">The document types could not be loaded. Write what was asked below.</p>}
      <SearchInput label="Search document types" placeholder="Search document types" clearLabel="Clear search" value={q} onChange={setQ} onSearch={setQ} />
      {suggested.length > 0 && (
        <div>
          <p className="mb-1 text-[13px] text-muted">Suggested for this claim</p>
          {suggested.map(row)}
        </div>
      )}
      {others.length > 0 && (
        <div>
          <p className="mb-1 text-[13px] text-muted">{suggested.length ? 'Other document types' : 'Document types'}</p>
          {visibleOthers.map(row)}
          {!q && others.length > visibleOthers.length && (
            <button type="button" className="mt-1 text-sm font-medium text-brand hover:underline" onClick={() => setAll(true)}>Show all ({others.length})</button>
          )}
        </div>
      )}
      {!types.isLoading && !suggested.length && !others.length && <p className="text-sm text-muted">{q ? 'No document type matches.' : 'No document types to choose from.'}</p>}
    </fieldset>
  );
}

interface RaiseValues { raisedOn: string; insurerRef: string; askedText: string; note: string; expectedBy: string }

/** Records a query the insurer raised: what it asked for (document types and/or words), when, and by when it must be answered. */
export function RaiseQuerySheet({ claim, onClose, onDone }: { claim: Claim; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const raise = useRaiseQuery(claim.id);
  const [banner, setBanner] = useState<string>();
  const [codes, setCodes] = useState<string[]>([]);
  const [asked, setAsked] = useState<string>();
  const { control, register, handleSubmit, setError, formState: { errors } } = useForm<RaiseValues>({
    defaultValues: { raisedOn: todayIso(), insurerRef: '', askedText: '', note: '', expectedBy: '' },
  });
  const raisedOn = useWatch({ control, name: 'raisedOn' });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    const problem = raiseProblem(codes, v.askedText);
    setAsked(problem);
    if (problem) return;
    try {
      await raise.mutateAsync({
        version: claim.version, raisedOn: v.raisedOn, insurerRef: v.insurerRef.trim() || undefined, documentsAsked: codes.length ? codes : undefined,
        askedText: v.askedText.trim() || undefined, note: v.note.trim() || undefined, expectedBy: v.expectedBy || undefined,
      });
      toast('Query recorded');
      onDone();
    } catch (e) {
      setBanner(isStale(e) ? STALE_KEPT : applyProblem(e, setError));
    }
  });
  return (
    <FormSheet title="Raise insurer query" submitLabel="Record query" onClose={onClose} onSubmit={submit} submitting={raise.isPending} banner={banner}>
      <p className="text-sm text-muted">Record the query the insurer or TPA raised. {isEnded(claim.status) && claim.status
          ? `Status stays ${claimStatusName(claim.status, claim.route)}; the query is tracked separately.`
          : 'The claim shows as Query raised until it is resolved.'}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField control={control} name="raisedOn" label="Raised on" max="today" rules={{ required: 'Enter the date the query was raised' }} />
        <DateField control={control} name="expectedBy" label="Expected by (optional)" min={raisedOn || undefined} />
      </div>
      <Field label="Insurer’s query reference (optional)" htmlFor="query-ref">
        <TextInput id="query-ref" maxLength={100} {...register('insurerRef')} />
      </Field>
      <DocumentTypePicker claim={claim} value={codes} onChange={setCodes} />
      <Field label="What else was asked" htmlFor="query-asked" error={asked} hint="Use the insurer’s words when it asked for information rather than documents.">
        <TextArea id="query-asked" rows={3} maxLength={1000} invalid={!!asked} {...register('askedText')} />
      </Field>
      <Field label="Note (optional)" htmlFor="query-note" error={errors.note?.message}>
        <TextArea id="query-note" rows={2} maxLength={1000} {...register('note')} />
      </Field>
    </FormSheet>
  );
}

interface ResolveValues { resolvedOn: string; note: string }

/** Closes a query once the reply has gone: the date, the letter(s) from the claim's documents (or uploaded now), a note. */
export function ResolveQuerySheet({ claim, query, onClose, onDone }: { claim: Claim; query: ClaimQuery; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const resolve = useResolveQuery(claim.id, query.id);
  const attachLetters = useAttachLetters(claim);
  const [banner, setBanner] = useState<string>();
  const [letters, setLetters] = useState<LetterState>(noLetters);
  const { control, register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<ResolveValues>({ defaultValues: { resolvedOn: todayIso(), note: '' } });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      const version = await attachLetters(letters.uploads);
      const ids = [...letters.picked, ...letters.uploads.map((f) => f.id)];
      await resolve.mutateAsync({ version, resolvedOn: v.resolvedOn, documentIds: ids.length ? ids : undefined, note: v.note.trim() });
      toast('Query resolved');
      onDone();
    } catch (e) {
      setBanner(isStale(e) ? STALE_KEPT : applyProblem(e, setError));
    }
  });
  return (
    <FormSheet title="Resolve query" submitLabel="Resolve query" onClose={onClose} onSubmit={submit} submitting={resolve.isPending || isSubmitting} banner={banner}>
      <p className="text-sm text-muted">Asked{query.raisedOn ? ` on ${plainDate(query.raisedOn)}` : ''}: {askedLine(query) || 'no details recorded'}.</p>
      <DateField control={control} name="resolvedOn" label="Resolved on" min={query.raisedOn} max="today" rules={{ required: 'Enter the date it was resolved' }} />
      <LetterPicker claim={claim} label="Reply letter or documents" state={letters} onChange={setLetters} defaultType="OTHER" />
      <Field label="Note" htmlFor="resolve-note" required error={errors.note?.message} hint="What was sent or said in reply.">
        <TextArea id="resolve-note" rows={3} maxLength={1000} invalid={!!errors.note} {...register('note', { validate: (v) => !!v.trim() || 'Write what was sent in reply' })} />
      </Field>
    </FormSheet>
  );
}
