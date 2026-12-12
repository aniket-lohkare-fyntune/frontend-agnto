import { useRef, useState } from 'react';
import { Field } from '../../../ui/Field';
import { FileDrop, type UploadedFile } from '../../../ui/FileDrop';
import { SearchSelect } from '../../../ui/SearchSelect';
import { uploadDocumentType } from '../../forms/api';
import { useAttachDocument } from '../api';
import { documentTitle, SENSITIVITY } from '../documentModel';
import { letterChoices } from '../insurerModel';
import type { Claim } from '../types';
import { useTypeOptions } from './WorkSheets';

/** Letters shown before "Show all": a claim with many documents stays usable. */
const SHOWN = 8;

export interface LetterState {
  /** Documents already on the claim that are ticked (`ClaimDocument.documentId`). */
  picked: string[];
  /** Files uploaded in the sheet; they are put on the claim when the sheet is saved. */
  uploads: UploadedFile[];
}
export const noLetters: LetterState = { picked: [], uploads: [] };

/**
 * The insurer's letters for an update or a query's answer: tick documents already on the claim, or upload new ones
 * (kept with the claim when the form is saved). Nothing here is required.
 */
export function LetterPicker({ claim, label, state, onChange, defaultType, error }: {
  claim: Claim; label: string; state: LetterState; onChange: (s: LetterState) => void; defaultType?: string; error?: string;
}) {
  const types = useTypeOptions(claim);
  const [type, setType] = useState<string | null>(null);
  const kind = type ?? (types.some((t) => t.value === defaultType) ? defaultType! : null);
  const [all, setAll] = useState(false);
  const docs = letterChoices(claim.documents);
  const shown = all ? docs : docs.slice(0, SHOWN);
  const upload = (file: File, onProgress: (f: number) => void, signal: AbortSignal) => uploadDocumentType(file, onProgress, signal, kind ?? undefined);
  const toggle = (id: string, on: boolean) => onChange({ ...state, picked: on ? [...state.picked, id] : state.picked.filter((x) => x !== id) });
  return (
    <fieldset className="flex flex-col gap-3" aria-label={label}>
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      {docs.length > 0 ? (
        <div className="flex flex-col gap-1">
          {shown.map((d) => (
            <label key={d.id} className="flex min-h-11 items-center gap-3 rounded-lg px-2 hover:bg-rail">
              <input type="checkbox" className="size-5 shrink-0" checked={state.picked.includes(d.documentId)} onChange={(e) => toggle(d.documentId, e.target.checked)} />
              <span className="min-w-0 truncate text-sm">{documentTitle(d)}</span>
              {d.documentTypeLabel && d.fileName && <span className="ml-auto hidden shrink-0 text-xs text-muted sm:block">{d.documentTypeLabel}</span>}
              {d.sensitivity !== 'GENERAL' && <span className="shrink-0 text-xs text-muted">{SENSITIVITY[d.sensitivity]}</span>}
            </label>
          ))}
          {docs.length > SHOWN && (
            <button type="button" className="self-start text-sm font-medium text-brand hover:underline" onClick={() => setAll((v) => !v)}>
              {all ? 'Show fewer' : `Show all (${docs.length})`}
            </button>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted">No documents on the claim yet. Upload the letter below.</p>
      )}
      <Field label="Upload a letter" htmlFor="letter-type" hint="Choose the kind of document, then add the file. It is kept with the claim’s documents when you save.">
        <div className="flex flex-col gap-3">
          <SearchSelect id="letter-type" value={kind} onChange={setType} options={types} placeholder="Search the kind of document" />
          <FileDrop value={state.uploads} onChange={(uploads) => onChange({ ...state, uploads })} upload={upload} accept="application/pdf,image/*" capture="environment" disabled={!kind} />
        </div>
      </Field>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
    </fieldset>
  );
}

/**
 * Puts uploaded letters on the claim (each is a version-checked write) before the save that names them; a retry after a
 * conflict does not attach them twice. Resolves with the version the save must use.
 */
export function useAttachLetters(claim: Claim) {
  const attach = useAttachDocument(claim.id);
  const done = useRef(new Set<string>());
  return async (uploads: UploadedFile[]): Promise<number> => {
    let version = claim.version;
    for (const f of uploads) {
      if (done.current.has(f.id)) continue;
      const next = await attach.mutateAsync({ version, documentId: f.id });
      done.current.add(f.id);
      version = next.version;
    }
    return version;
  };
}
