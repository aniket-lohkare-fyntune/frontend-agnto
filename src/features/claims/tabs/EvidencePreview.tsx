import { Lock, X } from 'lucide-react';
import { problemMessage } from '../../../lib/api';
import { Alert } from '../../../ui/Alert';
import { PdfPreview } from '../../../ui/PdfPreview';
import { Sheet } from '../../../ui/Sheet';
import { PageSpinner } from '../../../ui/Spinner';
import { useDocumentUrl } from '../../cases/api';
import type { ClaimDocument } from '../types';
import { documentTitle, SENSITIVITY } from '../documentModel';

/** The file itself (fetched with the session, shown as an object URL); a restricted document is never fetched. */
function EvidenceBody({ document, className }: { document: ClaimDocument; className?: string }) {
  const file = useDocumentUrl(document.restricted ? undefined : document.documentId);
  if (document.restricted)
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-line bg-rail p-8 text-center text-sm text-muted">
        <Lock className="size-6" aria-hidden />
        <p className="font-medium text-ink">Restricted document</p>
        <p>Only people allowed to see sensitive claim documents can open it.</p>
      </div>
    );
  if (file.error) return <Alert>{problemMessage(file.error)}</Alert>;
  // Before the first fetch starts the hook has neither a URL nor an error: still loading.
  if (file.loading || !file.url) return <PageSpinner />;
  return <PdfPreview url={file.url} contentType={document.contentType ?? file.type} name={document.fileName} className={className} />;
}

function Caption({ document }: { document: ClaimDocument }) {
  return (
    <p className="text-sm text-muted">
      {[document.documentTypeLabel && !document.restricted ? document.documentTypeLabel : undefined, SENSITIVITY[document.sensitivity],
        document.addedByName && `added by ${document.addedByName}`, document.supersededBy && 'replaced by a newer version'].filter(Boolean).join(' · ')}
    </p>
  );
}

/** Desktop: the evidence beside the checklist, sticky while the list scrolls. */
export function EvidencePanel({ document, onClose }: { document: ClaimDocument; onClose: () => void }) {
  return (
    <aside aria-label="Document preview" className="sticky top-4 flex min-w-0 flex-col gap-3 self-start rounded-xl border border-line p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate font-semibold">{documentTitle(document)}</h3>
          <Caption document={document} />
        </div>
        <button type="button" onClick={onClose} aria-label="Close preview" className="grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-rail hover:text-ink">
          <X className="size-4" />
        </button>
      </div>
      <EvidenceBody document={document} className="h-[65vh]" />
    </aside>
  );
}

/** Phone: the evidence full screen. */
export function EvidenceSheet({ document, onClose }: { document: ClaimDocument; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={documentTitle(document)}>
      <div className="flex flex-col gap-3">
        <Caption document={document} />
        <EvidenceBody document={document} />
      </div>
    </Sheet>
  );
}
