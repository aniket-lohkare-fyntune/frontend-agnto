import type { ClaimDocument, DocumentSensitivity } from './types';

/** Pure rules of the claim's documents (a plain list: no requirements, no readiness). */

export const SENSITIVITY: Record<DocumentSensitivity, string> = { GENERAL: 'General', MEDICAL: 'Medical', LEGAL: 'Legal', BANK: 'Bank' };
export const RESTRICTED = 'Restricted document';
export const DOCUMENTS_SHOWN = 20;

/** Current versions before superseded ones, at most 20 unless expanded. */
export function visibleDocuments(docs: ClaimDocument[], expanded: boolean): { shown: ClaimDocument[]; hidden: number } {
  const ordered = [...docs].sort((a, b) => Number(!!a.supersededBy) - Number(!!b.supersededBy));
  const shown = expanded ? ordered : ordered.slice(0, DOCUMENTS_SHOWN);
  return { shown, hidden: ordered.length - shown.length };
}

/** A document's name for a list: the file name, its type, or "Restricted document" when redacted. */
export function documentTitle(d: Pick<ClaimDocument, 'restricted' | 'fileName' | 'documentTypeLabel'>): string {
  if (d.restricted) return RESTRICTED;
  return d.fileName ?? d.documentTypeLabel ?? 'Document';
}

/** Lowering = a protected class (medical, legal, bank) to General; it needs claim:manage and a reason. */
export const isLowering = (from: DocumentSensitivity | undefined, to: DocumentSensitivity | undefined) =>
  !!from && from !== 'GENERAL' && to === 'GENERAL';

/**
 * The classes a viewer may pick for a document whose class (or default) is {@code current}. Anyone may raise a General
 * one. Moving between medical, legal and bank needs claim:sensitive, and lowering to General also claim:manage, so
 * without claim:sensitive a protected document keeps its class.
 */
export function sensitivityChoices(current: DocumentSensitivity, canLower: boolean, canSensitive: boolean): DocumentSensitivity[] {
  const all: DocumentSensitivity[] = ['GENERAL', 'MEDICAL', 'LEGAL', 'BANK'];
  if (current === 'GENERAL') return all;
  if (!canSensitive) return [current];
  return all.filter((s) => s !== 'GENERAL' || canLower);
}

/** What a file picker accepts when nothing is known about the kind of document. */
export const DEFAULT_ACCEPT = 'application/pdf,image/*';

/**
 * The file picker's accept list for a kind of document, from the type's accepted MIME types (a stock or wage register
 * may be a spreadsheet); the default when the kind or its list is unknown.
 */
export function acceptFor(types: { code: string; acceptedMime?: string[] }[] | undefined, code?: string): string {
  const mime = (types ?? []).find((t) => t.code === code)?.acceptedMime;
  return mime && mime.length ? mime.join(',') : DEFAULT_ACCEPT;
}
