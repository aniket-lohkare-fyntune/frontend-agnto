import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FileText, Paperclip, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api, problemMessage } from '../../lib/api';
import { date } from '../../lib/format';
import { uploadWithProgress } from '../../lib/upload';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { EmptyState } from '../../ui/EmptyState';
import { FileDrop, type UploadedFile } from '../../ui/FileDrop';
import { formatBytes } from '../../ui/fileChecks';
import { RowActions } from '../../ui/RowActions';
import { Select } from '../../ui/SelectField';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { useToast } from '../../ui/Toast';
import { openDocument } from '../cases/api';

/** A document attached to a customer or a lead. `id` is the link (what remove takes), `documentId` the file. */
export interface LinkedDocument {
  id: string;
  documentId: string;
  name: string;
  contentType: string;
  size: number;
  documentType?: string | null;
  uploadedBy: string;
  uploadedAt: string;
}

/** The document types offered for a customer or a lead (document_type rows that apply to a proposer). */
export const PARTY_DOCUMENT_TYPES: { value: string; label: string }[] = [
  { value: 'PAN_CARD', label: 'PAN card' },
  { value: 'AADHAAR_CARD', label: 'Aadhaar card (masked)' },
  { value: 'PASSPORT', label: 'Passport' },
  { value: 'DRIVING_LICENCE', label: 'Driving licence' },
  { value: 'VOTER_ID', label: 'Voter ID card' },
  { value: 'PHOTOGRAPH', label: 'Photograph' },
  { value: 'ADDRESS_PROOF', label: 'Address proof' },
  { value: 'INCOME_PROOF', label: 'Income proof' },
  { value: 'CERTIFICATE_OF_INCORPORATION', label: 'Certificate of incorporation' },
  { value: 'GST_CERTIFICATE', label: 'GST registration certificate' },
  { value: 'BOARD_RESOLUTION', label: 'Board resolution or authorisation letter' },
  { value: 'MSME_CERTIFICATE', label: 'MSME (Udyam) certificate' },
  { value: 'OTHER', label: 'Other document' },
];
const TYPE_LABEL = new Map(PARTY_DOCUMENT_TYPES.map((t) => [t.value, t.label]));

/** Rows shown before "Show all": a customer can hold dozens of KYC files. */
const CAP = 10;

/**
 * The documents of a customer (`/customers/:id`) or a lead (`/leads/:id`): the list with type, size and date, a "⋯" per
 * row (open, remove) and an "Add a document" sheet. `path` is the API base without `/documents`.
 */
export function RecordDocuments({ path, canEdit }: { path: string; canEdit: boolean }) {
  const toast = useToast();
  const client = useQueryClient();
  const key = ['documents', path];
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => api<LinkedDocument[]>(`${path}/documents`, { signal }) });
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<LinkedDocument>();
  const [all, setAll] = useState(false);
  const remove = useMutation({
    mutationFn: (d: LinkedDocument) => api<void>(`${path}/documents/${d.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast('Document removed');
      setRemoving(undefined);
      return client.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast(problemMessage(e), 'error'),
  });
  const open = (d: LinkedDocument) => openDocument(d.documentId).catch((e) => toast(problemMessage(e), 'error'));

  if (query.isLoading) return <PageSpinner />;
  if (query.error)
    return (
      <Alert>
        {problemMessage(query.error)} <Button variant="secondary" onClick={() => query.refetch()}>Try again</Button>
      </Alert>
    );
  const docs = query.data ?? [];
  const shown = all ? docs : docs.slice(0, CAP);

  return (
    <section aria-labelledby="record-documents" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="record-documents" className="flex items-center gap-2 font-semibold">
          <Paperclip className="size-4" aria-hidden /> Documents{docs.length > 0 && <span className="text-sm font-normal text-muted">({docs.length})</span>}
        </h2>
        {canEdit && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Add a document
          </Button>
        )}
      </div>
      {docs.length === 0 ? (
        <EmptyState icon={FileText} title="No documents yet">
          {canEdit ? 'Add KYC copies, address or income proofs, or any other file.' : 'Nothing has been attached here.'}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((d) => (
            <li key={d.id} className="flex min-h-14 items-center gap-3 py-2">
              <FileText className="size-5 shrink-0 text-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <button type="button" onClick={() => open(d)} className="block min-h-11 max-w-full truncate text-left font-medium text-brand hover:underline md:min-h-0">
                  {d.name}
                </button>
                <p className="text-[13px] text-muted">
                  {[d.documentType ? (TYPE_LABEL.get(d.documentType) ?? d.documentType) : 'Document', formatBytes(d.size), date(d.uploadedAt)].join(' · ')}
                </p>
              </div>
              <RowActions
                label={d.name}
                actions={[
                  { key: 'open', label: 'Open', icon: ExternalLink, onSelect: () => void open(d) },
                  { key: 'remove', label: 'Remove', icon: Trash2, danger: true, hidden: !canEdit, onSelect: () => setRemoving(d) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {docs.length > CAP && (
        <Button variant="ghost" className="self-start" onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${docs.length}`}
        </Button>
      )}
      {adding && <AddDocumentSheet path={path} onClose={() => { setAdding(false); void client.invalidateQueries({ queryKey: key }); }} />}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(undefined)}
        title="Remove this document?"
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={() => setRemoving(undefined)}>Keep it</Button>
            <Button variant="danger" size="lg" loading={remove.isPending} onClick={() => removing && remove.mutate(removing)}>Remove</Button>
          </>
        }
      >
        {removing?.name} will no longer be listed here.
      </ConfirmDialog>
    </section>
  );
}

/** Pick a type, then add files: each upload attaches straight away, so the sheet can stay open for the next one. */
function AddDocumentSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const toast = useToast();
  const [type, setType] = useState<string | null>(null);
  const [picked, setPicked] = useState<UploadedFile[]>([]);
  return (
    <Sheet open onClose={onClose} title="Add a document" narrow>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="document-type" className="text-sm font-medium">Type</label>
          <Select id="document-type" value={type} onChange={setType} options={PARTY_DOCUMENT_TYPES} placeholder="Choose a type (optional)" clearable />
        </div>
        <FileDrop
          id="record-document-add"
          value={picked}
          onChange={(files) => {
            // Removing a finished upload detaches it again (the file's id here is the link id).
            const removed = picked.filter((p) => !files.some((f) => f.id === p.id));
            setPicked(files);
            for (const r of removed)
              api<void>(`${path}/documents/${r.id}`, { method: 'DELETE' }).catch((e) => {
                toast(problemMessage(e), 'error');
                setPicked((cur) => (cur.some((c) => c.id === r.id) ? cur : [...cur, r]));
              });
          }}
          upload={async (file, onProgress, signal) => {
            const added = await uploadWithProgress<{ id: string; documentId: string; name: string; contentType: string; size: number }>(`${path}/documents`, file, onProgress, {
              signal,
              fields: type ? { documentType: type } : {},
            });
            toast('Document added');
            return { id: added.id, name: added.name, contentType: added.contentType, size: added.size };
          }}
          accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
          capture="environment"
          maxBytes={20 * 1024 * 1024}
          multiple
        />
        <Button size="lg" onClick={onClose}>Done</Button>
      </div>
    </Sheet>
  );
}
