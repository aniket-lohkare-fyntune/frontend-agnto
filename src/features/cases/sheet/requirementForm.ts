import { normaliseDecimal } from '../../../lib/format';
import type { UploadedFile } from '../../../ui/FileDrop';
import { uploadWithProgress } from '../../../lib/upload';
import { COUNTER_OFFER, kindItemLink } from '../outcome';
import type { CaseDetail, PendingWith, Requirement, RequirementInput, RequirementStatus } from '../types';
import { itemTitle } from '../../forms/values';
import type { FormDefinition } from '../../forms/types';

/** One requirement as the form keeps it. Money as decimal strings, '' while blank. */
export interface RequirementFormValues {
  kind: string;
  pendingWith: PendingWith | '';
  dueOn: string;
  description: string;
  insuredItemId: string;
  status: RequirementStatus;
  documents: UploadedFile[];
  netPremium: string;
  taxAmount: string;
  loadingPercent: string;
  loadingAmount: string;
  exclusions: string;
}

export const blankRequirement = (): RequirementFormValues => ({
  kind: '',
  pendingWith: '',
  dueOn: '',
  description: '',
  insuredItemId: '',
  status: 'OPEN',
  documents: [],
  netPremium: '',
  taxAmount: '',
  loadingPercent: '',
  loadingAmount: '',
  exclusions: '',
});

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** An existing requirement in form shape (documents are listed separately; new ones are added here). */
export function requirementToForm(r: Requirement): RequirementFormValues {
  const d = r.details ?? {};
  const exclusions = Array.isArray(d.exclusions) ? (d.exclusions as unknown[]).map(String).join('\n') : str(d.exclusions);
  return {
    ...blankRequirement(),
    kind: r.kind,
    pendingWith: r.pendingWith,
    dueOn: r.dueOn ?? '',
    description: r.description ?? '',
    insuredItemId: r.insuredItemId ?? '',
    status: r.status,
    netPremium: str(d.net_premium),
    taxAmount: str(d.tax_amount),
    loadingPercent: str(d.loading_percent),
    loadingAmount: str(d.loading_amount),
    exclusions,
  };
}

const toCents = (v: string) => {
  const n = normaliseDecimal(v, 2);
  if (!n) return 0n;
  const [i, f = ''] = n.split('.');
  return BigInt(i) * 100n + BigInt((f + '00').slice(0, 2));
};

/** net + tax as a decimal string, exact (no floats); '' until both are given. */
export function grossOf(net: string, tax: string): string {
  if (!normaliseDecimal(net) || !normaliseDecimal(tax)) return '';
  const c = toCents(net) + toCents(tax);
  const frac = c % 100n;
  return frac === 0n ? String(c / 100n) : `${c / 100n}.${String(frac).padStart(2, '0')}`;
}

/** The API body of a requirement from the form (counter-offer figures in `details`). */
export function formToRequirement(v: RequirementFormValues): RequirementInput {
  const body: RequirementInput = {
    kind: v.kind,
    pendingWith: v.pendingWith as PendingWith,
    description: v.description.trim() || undefined,
    dueOn: v.dueOn || undefined,
    insuredItemId: kindItemLink(v.kind) !== 'NONE' && v.insuredItemId ? v.insuredItemId : undefined,
    documentIds: v.documents.map((d) => d.id),
  };
  if (v.kind === COUNTER_OFFER) {
    const details: Record<string, unknown> = {
      net_premium: normaliseDecimal(v.netPremium),
      tax_amount: normaliseDecimal(v.taxAmount),
      gross_premium: grossOf(v.netPremium, v.taxAmount),
    };
    if (normaliseDecimal(v.loadingPercent)) details.loading_percent = normaliseDecimal(v.loadingPercent);
    if (normaliseDecimal(v.loadingAmount)) details.loading_amount = normaliseDecimal(v.loadingAmount);
    const ex = v.exclusions.split('\n').map((x) => x.trim()).filter(Boolean);
    if (ex.length) details.exclusions = ex.length === 1 ? ex[0] : ex;
    body.details = details;
  }
  return body;
}

/** Server error paths of a requirement (`dueOn`, `details.net_premium`, `requirements[1].kind`) → form paths. */
export function requirementErrorPath(field: string, prefix: string): string {
  const f = field.replace(/^requirements\[\d+\]\./, '');
  const map: Record<string, string> = {
    'details.net_premium': 'netPremium',
    'details.tax_amount': 'taxAmount',
    'details.gross_premium': 'taxAmount',
    'details.loading_percent': 'loadingPercent',
    'details.loading_amount': 'loadingAmount',
    'details.exclusions': 'exclusions',
    documentIds: 'documents',
  };
  return `${prefix}.${map[f] ?? f}`;
}

/** The index a `requirements[i].x` error belongs to, else 0. */
export const requirementErrorIndex = (field: string) => Number(/^requirements\[(\d+)\]/.exec(field)?.[1] ?? 0);

/** The document type an upload for this kind is filed under (document_type applies to REQUIREMENT). */
const DOC_TYPE: Record<string, string> = {
  COUNTER_OFFER: 'COUNTER_OFFER_LETTER',
  MEDICAL_TEST: 'MEDICAL_REPORT',
  TELE_MER: 'TELE_MER_REPORT',
  INSPECTION: 'INSPECTION_REPORT',
};
export const docTypeFor = (kind: string) => DOC_TYPE[kind] ?? 'OTHER';
export const acceptFor = (kind: string) => (kind === 'TELE_MER' ? 'application/pdf' : 'application/pdf,image/*');

export const uploadRequirementDocument = (kind: string) => (file: File, onProgress: (f: number) => void, signal: AbortSignal) =>
  uploadWithProgress<UploadedFile>('/documents', file, onProgress, { signal, fields: { documentType: docTypeFor(kind) } });

/**
 * Insured items a requirement can name: saved items of the case's repeatable insured-item sections (members),
 * titled as their cards are, and the stored item of a single-item section (a vehicle), titled by its section.
 */
export function insuredItemOptions(def: FormDefinition | undefined, detail: CaseDetail): { value: string; label: string }[] {
  if (!def) return [];
  const out: { value: string; label: string }[] = [];
  for (const s of def.sections) {
    if (s.ownerScope !== 'INSURED_ITEM') continue;
    const stored = detail.sections[s.code];
    if (!s.repeatable) {
      if (stored?.itemId) out.push({ value: stored.itemId, label: s.label });
      continue;
    }
    (stored?.items ?? []).forEach((it, i) => {
      if (it.id) out.push({ value: it.id, label: itemTitle(s, { id: it.id, values: it.values ?? {} }, i) });
    });
  }
  return out;
}
