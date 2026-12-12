import { useEffect, useState } from 'react';
import { uploadWithProgress } from '../../../lib/upload';
import { Badge } from '../../../ui/Badge';
import { FileDrop, type UploadedFile, type UploadFn } from '../../../ui/FileDrop';
import { documentProblems, DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES, DOCUMENT_TOO_BIG, DOCUMENT_WRONG_TYPE, documentsCard } from '../model';
import type { EndorsementView } from '../types';
import { Card, CardFooter, useCardContext, useCardHandle, useCardSaver } from './CardShell';

/** Uploads one file as the endorsement's letter or as a supporting document (the type the server expects for each). */
export const uploadEndorsementFile = (type: 'ENDORSEMENT_LETTER' | 'ENDORSEMENT_SUPPORTING'): UploadFn =>
  (file, onProgress, signal) => uploadWithProgress<UploadedFile>('/documents', file, onProgress, { signal, fields: { documentType: type } });

interface Draft {
  letter: UploadedFile[];
  /** By slot name. */
  slots: Record<string, UploadedFile[]>;
  supporting: UploadedFile[];
}

const file = (a?: { documentId: string; name?: string }): UploadedFile[] => (a ? [{ id: a.documentId, name: a.name ?? 'File' }] : []);

function draftOf(e: EndorsementView): Draft {
  return {
    letter: e.documents.letterDocumentId ? [{ id: e.documents.letterDocumentId, name: e.documents.letterName ?? 'Endorsement letter' }] : [],
    slots: Object.fromEntries(e.documents.slots.map((s) => [s.name, file(s.attached)])),
    supporting: e.documents.supporting.map((a) => ({ id: a.documentId, name: a.name ?? 'File' })),
  };
}

const rules = { accept: DOCUMENT_ACCEPT, maxBytes: DOCUMENT_MAX_BYTES, sizeMessage: DOCUMENT_TOO_BIG, typeMessage: DOCUMENT_WRONG_TYPE };

/** The letter, the documents the reasons ask for (merged by name, mandatory marked) and any other supporting files. */
export function DocumentsCard() {
  const { endorsement } = useCardContext();
  const saver = useCardSaver();
  const [draft, setDraft] = useState<Draft>(() => draftOf(endorsement));
  const [saved, setSaved] = useState(() => JSON.stringify(draftOf(endorsement)));
  const [local, setLocal] = useState<string>();
  const slots = endorsement.documents.slots;
  // Slots the saved reasons add later join the draft (and what counts as saved) without touching what was typed.
  const slotNames = slots.map((s) => s.name).join('|');
  useEffect(() => {
    const added = Object.fromEntries(slots.filter((s) => !(s.name in draft.slots)).map((s) => [s.name, file(s.attached)]));
    if (!Object.keys(added).length) return;
    setDraft((d) => ({ ...d, slots: { ...added, ...d.slots } }));
    setSaved((j) => {
      const o = JSON.parse(j) as Draft;
      return JSON.stringify({ ...o, slots: { ...added, ...o.slots } });
    });
  }, [slotNames]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = () => JSON.stringify(draft) !== saved;
  const edit = (patch: Partial<Draft>) => { setDraft((d) => ({ ...d, ...patch })); setLocal(undefined); saver.setSaved(false); };

  const save = async () => {
    const missing = slots.filter((s) => s.mandatory && !draft.slots[s.name]?.length);
    if (missing.length) {
      setLocal(`Please upload the ${missing.map((m) => m.name).join(', ')}.`);
      return false;
    }
    const ok = await saver.run((version) =>
      documentsCard(
        version,
        slots.map((s) => ({ reasonDocumentIds: s.reasonDocumentIds, documentId: draft.slots[s.name]?.[0]?.id })),
        draft.supporting.map((f) => f.id),
        draft.letter[0]?.id,
      ));
    if (ok) setSaved(JSON.stringify(draft));
    return ok;
  };
  useCardHandle('documents', { dirty, save, showProblem: saver.setProblem });

  const docs = documentProblems(saver.fields, slots);
  const summary = local ?? docs.other[0] ?? (Object.keys(docs.slots).length || docs.letter ? undefined : saver.problem?.summary);
  return (
    <Card id="documents" title="Documents" hint="PDF, JPG or PNG, up to 5 MB each. The letter is needed before the insurer's approval can be recorded." saved={saver.saved && !dirty()}>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">Insurer&apos;s endorsement letter</p>
        <FileDrop value={draft.letter} onChange={(f) => edit({ letter: f })} upload={uploadEndorsementFile('ENDORSEMENT_LETTER')} multiple={false} maxFiles={1} capture="environment" invalid={!!docs.letter} {...rules} />
        {docs.letter && <p role="alert" className="text-[13px] text-danger">{docs.letter}</p>}
      </div>
      {slots.map((s) => (
        <div key={s.name} className="flex flex-col gap-1.5">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {s.name} {s.mandatory ? <Badge tone="danger">Required</Badge> : <Badge>Optional</Badge>}
          </p>
          {s.reasons.length > 0 && <p className="text-[13px] text-muted">Asked for by: {s.reasons.join(', ')}</p>}
          <FileDrop value={draft.slots[s.name]} onChange={(f) => edit({ slots: { ...draft.slots, [s.name]: f } })} upload={uploadEndorsementFile('ENDORSEMENT_SUPPORTING')} multiple={false} maxFiles={1} capture="environment" invalid={!!docs.slots[s.name]} {...rules} />
          {docs.slots[s.name] && <p role="alert" className="text-[13px] text-danger">{docs.slots[s.name]}</p>}
        </div>
      ))}
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">Other supporting documents (optional)</p>
        <FileDrop value={draft.supporting} onChange={(f) => edit({ supporting: f })} upload={uploadEndorsementFile('ENDORSEMENT_SUPPORTING')} maxFiles={10} capture="environment" {...rules} />
      </div>
      <CardFooter onSave={() => void save()} saving={saver.saving} summary={summary} />
    </Card>
  );
}
