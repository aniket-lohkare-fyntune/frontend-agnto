import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { PERMS, useAuth } from '../../../lib/auth';
import { applyProblem } from '../../../lib/problem';
import { Field } from '../../../ui/Field';
import { FileDrop, type UploadedFile } from '../../../ui/FileDrop';
import { FormSheet } from '../../../ui/FormSheet';
import { SearchSelectField } from '../../../ui/SearchSelect';
import { SelectField } from '../../../ui/SelectField';
import { TextArea, TextInput } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { uploadDocumentType } from '../../forms/api';
import { isStale, useAttachDocument, useClaimDocumentTypes, useSupersedeDocument, useUpdateDocument } from '../api';
import { acceptFor, documentTitle, isLowering, sensitivityChoices, SENSITIVITY } from '../documentModel';
import type { Claim, ClaimDocument, DocumentSensitivity } from '../types';
import { STALE } from './ClaimSheets';

interface SheetProps {
  claim: Claim;
  onClose: () => void;
  onDone: () => void;
}

const bannerOf = (e: unknown, apply: () => string | undefined) => (isStale(e) ? STALE : apply());
const trimmed = (v?: string) => (v && v.trim() ? v.trim() : undefined);
const required = (message: string) => (v: string) => !!v.trim() || message;
const sensitivityOptions = (choices: DocumentSensitivity[]) => choices.map((value) => ({ value, label: SENSITIVITY[value] }));

/**
 * A form whose defaults come from a row: when the row's version changes (a 409 reloaded it), the form is reset from the
 * fresh row, so a resubmit never writes back what someone else changed. The banner explaining the reload stays.
 */
export function useFreshDefaults<T extends object>(reset: (values: T) => void, defaults: T, version: number) {
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    reset(defaults);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

/** The file picker's accept list for a kind of document (its accepted MIME types). */
function useAccept(claim: Claim) {
  const types = useClaimDocumentTypes(claim);
  return (code?: string) => acceptFor(types.data, code);
}

/** The default class of a document type (General when the list does not say). */
function useTypeDefault(claim: Claim) {
  const types = useClaimDocumentTypes(claim);
  return (code?: string): DocumentSensitivity => (types.data ?? []).find((t) => t.code === code)?.defaultSensitivity ?? 'GENERAL';
}

/* ---- documents ---- */

/** Uploads a file of the claim's type list; the form keeps the uploaded document. */
function useUpload(documentType?: string) {
  return (file: File, onProgress: (f: number) => void, signal: AbortSignal) => uploadDocumentType(file, onProgress, signal, documentType);
}

const SENSITIVITY_HINT = 'Medical, legal and bank documents open only for people allowed to see sensitive claim documents.';

/** The reason a lowering to General needs (claim:manage; logged and audited). */
function LowerReason({ error, field }: { error?: string; field: ReturnType<ReturnType<typeof useForm<{ reason: string }>>['register']> }) {
  return (
    <Field label="Why it needs less protection" htmlFor="doc-reason" required error={error}>
      <TextArea id="doc-reason" maxLength={500} invalid={!!error} {...field} />
    </Field>
  );
}

/** Document types as grouped options: the ones suggested for the claim first (the server sends them that way), then the rest. */
export function useTypeOptions(claim: Claim) {
  const types = useClaimDocumentTypes(claim);
  return (types.data ?? []).map((t) => ({ value: t.code, label: t.label, group: t.suggested ? 'Suggested for this claim' : 'Other document types' }));
}

/**
 * Adds a file to the claim. The kind of document is chosen first: the upload carries it, and it sets the default
 * sensitivity. Nothing here is a requirement; the claim just keeps its papers.
 */
export function AttachSheet({ claim, onClose, onDone }: SheetProps) {
  const toast = useToast();
  const attach = useAttachDocument(claim.id);
  const types = useTypeOptions(claim);
  const typeDefault = useTypeDefault(claim);
  const accept = useAccept(claim);
  const [banner, setBanner] = useState<string>();
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const { control, register, handleSubmit, setError, formState } = useForm({
    defaultValues: { documentType: '', sensitivity: '' as DocumentSensitivity | '', reason: '', note: '' },
  });
  const [documentType, sensitivity] = useWatch({ control, name: ['documentType', 'sensitivity'] });
  const upload = useUpload(documentType || undefined);
  // A file uploaded as another kind is dropped when the kind changes; it is uploaded again with the new one.
  useEffect(() => setFiles([]), [documentType]);
  const fallback = typeDefault(documentType);
  const lowering = isLowering(fallback, sensitivity || undefined);
  const lower = claim.allowedActions.includes('LOWER_DOCUMENT_SENSITIVITY');
  const sensitive = useAuth().can(PERMS.claimSensitive);
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    if (!files.length) return setBanner('Add the file first.');
    try {
      await attach.mutateAsync({
        version: claim.version, documentId: files[0].id,
        // The default needs no saying; only a different class is sent.
        sensitivity: v.sensitivity && v.sensitivity !== fallback ? v.sensitivity : undefined,
        note: trimmed(v.note), reason: lowering ? trimmed(v.reason) : undefined,
      });
      toast('Document added to the claim');
      onDone();
    } catch (e) {
      setBanner(bannerOf(e, () => applyProblem(e, setError)));
    }
  });
  return (
    <FormSheet title="Add document" submitLabel="Add" onClose={onClose} onSubmit={submit} submitting={attach.isPending} submitDisabled={!files.length} banner={banner}>
      <SearchSelectField control={control} name="documentType" label="Kind of document" placeholder="Search the kind of document" rules={{ required: 'Choose the kind of document' }}
        options={types} hint="Choose it before adding the file; it decides how closely the file is guarded." />
      <FileDrop value={files} onChange={setFiles} upload={upload} accept={accept(documentType || undefined)} capture="environment" multiple={false} disabled={!documentType} />
      <SelectField control={control} name="sensitivity" label="Sensitivity" placeholder={`${SENSITIVITY[fallback]} (the default for this kind)`}
        options={sensitivityOptions(sensitivityChoices(fallback, lower, sensitive))} hint={SENSITIVITY_HINT} />
      {lowering && <LowerReason error={formState.errors.reason?.message} field={register('reason', { validate: (n) => !lowering || !!n.trim() || 'Say why' })} />}
      <Field label="Note" htmlFor="doc-note">
        <TextInput id="doc-note" maxLength={500} {...register('note')} />
      </Field>
    </FormSheet>
  );
}

/** Changes a document's sensitivity (lowering is claim:manage, with a reason). */
export function SensitivitySheet({ claim, document, onClose, onDone }: SheetProps & { document: ClaimDocument }) {
  const toast = useToast();
  const update = useUpdateDocument(claim.id, document.id);
  const [banner, setBanner] = useState<string>();
  const defaults = { sensitivity: document.sensitivity as DocumentSensitivity | '', reason: '' };
  const { control, register, handleSubmit, setError, formState, reset } = useForm({ defaultValues: defaults });
  useFreshDefaults(reset, defaults, document.version);
  const { can } = useAuth();
  const sensitivity = useWatch({ control, name: 'sensitivity' });
  const lowering = isLowering(document.sensitivity, sensitivity || undefined);
  const unchanged = !sensitivity || sensitivity === document.sensitivity;
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    if (unchanged) return onClose();
    try {
      await update.mutateAsync({ version: claim.version, sensitivity: v.sensitivity as DocumentSensitivity, reason: lowering ? trimmed(v.reason) : undefined });
      toast('Sensitivity changed');
      onDone();
    } catch (e) {
      setBanner(bannerOf(e, () => applyProblem(e, setError)));
    }
  });
  return (
    <FormSheet title={`Sensitivity · ${documentTitle(document)}`} submitLabel="Save" onClose={onClose} onSubmit={submit} submitting={update.isPending}
      submitDisabled={unchanged} banner={banner}>
      <p className="text-sm text-muted">Now {SENSITIVITY[document.sensitivity].toLowerCase()}.{lowering && ' Lowering it is logged and audited.'}</p>
      <SelectField control={control} name="sensitivity" label="Sensitivity" hint={SENSITIVITY_HINT}
        options={sensitivityOptions(sensitivityChoices(document.sensitivity, claim.allowedActions.includes('LOWER_DOCUMENT_SENSITIVITY'), can(PERMS.claimSensitive)))} />
      {lowering && <LowerReason error={formState.errors.reason?.message} field={register('reason', { validate: required('Say why') })} />}
    </FormSheet>
  );
}

/** Replaces a document by a newer file; the old one stays listed (and in anything it was sent with). */
export function SupersedeSheet({ claim, document, onClose, onDone }: SheetProps & { document: ClaimDocument }) {
  const toast = useToast();
  const supersede = useSupersedeDocument(claim.id, document.id);
  const [banner, setBanner] = useState<string>();
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const upload = useUpload(document.documentTypeCode);
  const accept = useAccept(claim);
  const { register, handleSubmit, setError } = useForm({ defaultValues: { note: '' } });
  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    if (!files.length) return setBanner('Add the newer file first.');
    try {
      await supersede.mutateAsync({ version: claim.version, documentId: files[0].id, note: trimmed(v.note) });
      toast('Document replaced');
      onDone();
    } catch (e) {
      setBanner(bannerOf(e, () => applyProblem(e, setError)));
    }
  });
  return (
    <FormSheet title={`Replace ${documentTitle(document)}`} submitLabel="Replace" onClose={onClose} onSubmit={submit} submitting={supersede.isPending}
      submitDisabled={!files.length} banner={banner}>
      <p className="text-sm text-muted">The newer version is guarded at least as closely as this one.</p>
      <FileDrop value={files} onChange={setFiles} upload={upload} accept={accept(document.documentTypeCode)} capture="environment" multiple={false} />
      <Field label="What changed" htmlFor="sup-note">
        <TextInput id="sup-note" maxLength={500} {...register('note')} />
      </Field>
    </FormSheet>
  );
}
