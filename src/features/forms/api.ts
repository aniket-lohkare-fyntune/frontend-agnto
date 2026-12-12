import { useQuery } from '@tanstack/react-query';
import type { Path, UseFormSetError } from 'react-hook-form';
import { api, ApiProblem, problemMessage } from '../../lib/api';
import { uploadWithProgress } from '../../lib/upload';
import type { OptionPage } from '../../ui/OptionSelect';
import type { FileValue, FormDefinition, FormField, FormStage, FormValues } from './types';
import { serverFieldToPath } from './values';

/** `GET /forms/{lob}?stage=`; the registry changes only with a deploy, so it is cached for the session. */
export function useFormDefinition(lob: string | undefined, stage: FormStage) {
  return useQuery({
    queryKey: ['form', lob, stage],
    queryFn: () => api<FormDefinition>(`/forms/${lob}`, { query: { stage } }),
    enabled: !!lob,
    staleTime: Infinity,
  });
}

/** `GET /options/{source}?q=&parent=` → `{ items: [{ value, label }], freeTextAllowed }`. */
export function fetchOptions(source: string, q: string, parent: string | null, lob?: string | null): Promise<OptionPage> {
  return api<OptionPage>(`/options/${encodeURIComponent(source)}`, { query: { q, parent, lob  } });
}

/** `POST /documents` (multipart: `file`, `documentType`) → the stored document as a FILE value item. */
export function uploadDocument(file: File, onProgress: (fraction: number) => void, signal: AbortSignal, field: FormField): Promise<FileValue> {
  return uploadDocumentType(file,onProgress,signal,field.uiConfig?.documentType);
}

/** Upload without fabricating a registry field (policy-reading and other document-first flows). */
export function uploadDocumentType(file: File, onProgress: (fraction: number) => void, signal: AbortSignal, documentType?: string): Promise<FileValue> {
  return uploadWithProgress<FileValue>('/documents', file, onProgress, { signal, fields: documentType ? { documentType } : {} });
}

/**
 * Puts registry errors (`VEHICLE.engine_number`, `INSURED_MEMBER[1].member_dob`, `INSURED_MEMBER`) on their fields or
 * sections and returns the banner text. Unknown or legacy paths go only to the banner, as the contract says.
 */
export function applyFormProblem(error: unknown, setError: UseFormSetError<FormValues>): string {
  if (!(error instanceof ApiProblem) || !error.errors.length) return problemMessage(error);
  const unplaced: string[] = [];
  for (const { field, message } of error.errors) {
    const path = serverFieldToPath(field);
    if (path === field) unplaced.push(message);
    else setError(path as Path<FormValues>, { type: 'server', message });
  }
  if (unplaced.length === error.errors.length) return unplaced.join(' ');
  return unplaced.length ? `Fix the highlighted fields and try again. ${unplaced.join(' ')}` : 'Fix the highlighted fields and try again.';
}
