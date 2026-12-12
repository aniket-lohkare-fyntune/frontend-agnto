import { date } from '../../lib/format';
import type { FieldValue, FileValue, FormField, ReferenceValue } from '../forms/types';
import { isBlank, isMultiReference, referenceKey, referenceLabels } from '../forms/values';

/** A value as History and the correction summary print it: a label, a date, Yes/No, file names, or a dash. */
export function displayValue(v: unknown): string {
  if (isBlank(v)) return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}$/.test(v) ? date(v) : v;
  if (Array.isArray(v)) {
    // A multi-select is a list of references: its labels. A file list shows names.
    if (v.every((x) => x && typeof x === 'object' && !('name' in x))) return referenceLabels(v) || '—';
    return v.map((f) => (f as FileValue)?.name ?? 'file').join(', ');
  }
  const r = v as ReferenceValue;
  return r.text ?? r.id ?? '—';
}

/** Whether two values of a field are the same as the server would compare them. */
export function sameValue(f: FormField, a: FieldValue | undefined, b: FieldValue | undefined): boolean {
  if (f.valueType === 'BOOLEAN' && f.uiConfig?.widget !== 'radio') return (a === true) === (b === true);
  if (isBlank(a) && isBlank(b)) return true;
  if (isBlank(a) || isBlank(b)) return false;
  switch (f.valueType) {
    case 'REFERENCE': {
      if (isMultiReference(f) || Array.isArray(a) || Array.isArray(b)) {
        // Order does not matter: two picks are the same set of ids (else texts).
        const keys = (v: unknown) => [...new Set((Array.isArray(v) ? v : [v]).map((x) => referenceKey(x as ReferenceValue)).filter(Boolean))].sort().join('|');
        return keys(a) === keys(b);
      }
      const x = a as ReferenceValue;
      const y = b as ReferenceValue;
      return x.id || y.id ? x.id === y.id : (x.text ?? '').trim() === (y.text ?? '').trim();
    }
    case 'FILE':
      return (a as FileValue[]).map((f) => f.id).join() === (b as FileValue[]).map((f) => f.id).join();
    case 'INTEGER':
    case 'DECIMAL':
    case 'PERCENT':
      return Number(a) === Number(b);
    default:
      return typeof a === 'string' && typeof b === 'string' ? a.trim() === b.trim() : a === b;
  }
}

/** The value as sent: blanks as null, references trimmed, text trimmed. */
export function wireValue(f: FormField, v: FieldValue | undefined): FieldValue {
  if (f.valueType === 'BOOLEAN' && f.uiConfig?.widget !== 'radio') return v === true;
  if (isBlank(v)) return null;
  if (isMultiReference(f)) {
    const seen = new Set<string>();
    const list = (Array.isArray(v) ? (v as ReferenceValue[]) : [v as ReferenceValue])
      .filter((r) => !isBlank(r))
      .map((r): ReferenceValue => (r.id ? { id: r.id, text: r.text } : { text: (r.text ?? '').trim() }))
      .filter((r) => !seen.has(referenceKey(r)) && !!seen.add(referenceKey(r)));
    return list.length ? list : null;
  }
  if (f.valueType === 'REFERENCE') {
    const r = v as ReferenceValue;
    return r.id ? { id: r.id, text: r.text } : { text: (r.text ?? '').trim() };
  }
  return typeof v === 'string' ? v.trim() : (v ?? null);
}
