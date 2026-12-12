import { Eye, FileUp, Replace, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { date } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { RowActions } from '../../../ui/RowActions';
import { useIsDesktop } from '../../../ui/useIsDesktop';
import { documentTitle, SENSITIVITY, visibleDocuments } from '../documentModel';
import { AttachSheet, SensitivitySheet, SupersedeSheet } from '../sheets/WorkSheets';
import type { Claim, ClaimDocument } from '../types';
import { EvidencePanel, EvidenceSheet } from './EvidencePreview';

/** A sheet holds the id of its row; the row is read from the latest list, so a retry after a 409 uses fresh values. */
type Open = { name: 'attach' } | { name: 'sensitivity'; documentId: string } | { name: 'supersede'; documentId: string };

/** The side-by-side preview needs `md` up, where useIsDesktop says desktop. */
const SPLIT = 'md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]';

/** Everything kept with the claim, as a plain list: bills, reports, the insurer's letters. No checklist, no readiness. */
export function DocumentsTab({ claim }: { claim: Claim }) {
  const wide = useIsDesktop();
  const [sheet, setSheet] = useState<Open>();
  const [preview, setPreview] = useState<ClaimDocument>();
  const [expanded, setExpanded] = useState(false);
  const editable = claim.allowedActions.includes('ADD_DOCUMENT');
  const close = () => setSheet(undefined);

  // The claim carries its documents; every write replaces the claim, so this list is always current.
  const all = claim.documents ?? [];
  const { shown, hidden } = visibleDocuments(all, expanded);
  const documentOf = (id: string) => all.find((d) => d.id === id);

  return (
    <div className={`grid gap-6 ${preview && wide ? SPLIT : ''}`}>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">Keep bills, reports and the insurer’s letters with this record.</p>
          {editable && <Button variant="secondary" onClick={() => setSheet({ name: 'attach' })}><FileUp className="size-4" /> Add document</Button>}
        </div>
        {all.length === 0 ? (
          <p className="text-sm text-muted">No documents added yet.</p>
        ) : (
          <>
            <ul className="divide-y divide-line rounded-xl border border-line" aria-label="Documents">
              {shown.map((d) => (
                <li key={d.id} className={`flex items-center gap-2 px-3 ${preview?.id === d.id ? 'bg-brand-soft' : ''}`}>
                  <button type="button" onClick={() => setPreview(d)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left hover:text-brand">
                    {d.restricted ? <ShieldAlert className="size-4 shrink-0 text-muted" aria-hidden /> : <Eye className="size-4 shrink-0 text-muted" aria-hidden />}
                    <span className="min-w-0">
                      <span className={`block truncate text-sm font-medium ${d.supersededBy ? 'text-muted line-through' : ''}`}>{documentTitle(d)}</span>
                      <span className="block truncate text-xs text-muted">
                        {[!d.restricted && d.fileName ? d.documentTypeLabel : undefined, d.sensitivity !== 'GENERAL' ? SENSITIVITY[d.sensitivity] : undefined,
                          d.supersededBy ? 'Replaced' : undefined, d.addedAt ? `added ${date(d.addedAt)}` : undefined, d.addedByName].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                  {editable && !d.supersededBy && (
                    <RowActions
                      label={documentTitle(d)}
                      actions={[
                        { key: 'preview', label: 'Preview', icon: Eye, onSelect: () => setPreview(d), hidden: d.restricted },
                        { key: 'sensitivity', label: 'Change sensitivity', icon: ShieldAlert, onSelect: () => setSheet({ name: 'sensitivity', documentId: d.id }), hidden: d.restricted },
                        { key: 'replace', label: 'Replace with a newer version', icon: Replace, onSelect: () => setSheet({ name: 'supersede', documentId: d.id }), hidden: d.restricted },
                      ]}
                    />
                  )}
                </li>
              ))}
            </ul>
            {hidden > 0 && !expanded && (
              <button type="button" className="self-start text-sm font-medium text-brand hover:underline" onClick={() => setExpanded(true)}>Show all ({all.length})</button>
            )}
          </>
        )}
      </div>
      {preview && wide && <EvidencePanel document={preview} onClose={() => setPreview(undefined)} />}
      {preview && !wide && <EvidenceSheet document={preview} onClose={() => setPreview(undefined)} />}

      {sheet?.name === 'attach' && <AttachSheet claim={claim} onClose={close} onDone={close} />}
      {sheet?.name === 'sensitivity' && documentOf(sheet.documentId) && <SensitivitySheet claim={claim} document={documentOf(sheet.documentId)!} onClose={close} onDone={close} />}
      {sheet?.name === 'supersede' && documentOf(sheet.documentId) && <SupersedeSheet claim={claim} document={documentOf(sheet.documentId)!} onClose={close} onDone={close} />}
    </div>
  );
}
