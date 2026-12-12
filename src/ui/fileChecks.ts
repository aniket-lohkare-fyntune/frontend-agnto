import { useEffect, useState } from 'react';

/** Client-side checks for a picked file. The server always checks again, by content. */
export interface FileRule {
  /** Same syntax as the input's `accept`: MIME types (`image/png`), wildcards (`image/*`) and extensions (`.pdf`). */
  accept?: string;
  maxBytes?: number;
  /** Message when the type is wrong; defaults to "Choose a <accepted types> file". */
  typeMessage?: string;
  /** Message when too big; defaults to "Files must be <size> or smaller". */
  sizeMessage?: string;
}

/** Whether a file matches an `accept` string. An empty accept takes anything. */
export function matchesAccept(file: File, accept?: string): boolean {
  const tokens = (accept ?? '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (!tokens.length) return true;
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return tokens.some((t) => (t.startsWith('.') ? name.endsWith(t) : t.endsWith('/*') ? type.startsWith(t.slice(0, -1)) : type === t));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}

/** Plain-language list of accepted types: "image/*,application/pdf" → "image or PDF". */
export function describeAccept(accept?: string): string {
  const names = (accept ?? '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .map((t) => {
      if (t === 'image/*') return 'image';
      if (t === 'application/pdf' || t === '.pdf') return 'PDF';
      if (t.startsWith('.')) return t.slice(1).toUpperCase();
      const sub = t.split('/')[1] ?? t;
      return sub === 'jpeg' ? 'JPEG' : sub.toUpperCase();
    });
  const unique = [...new Set(names)];
  if (unique.length <= 1) return unique[0] ?? 'file';
  return `${unique.slice(0, -1).join(', ')} or ${unique[unique.length - 1]}`;
}

/** Why a file breaks the rule, or undefined when it passes. */
export function fileProblem(file: File, rule: FileRule): string | undefined {
  if (!matchesAccept(file, rule.accept)) return rule.typeMessage ?? `Choose a ${describeAccept(rule.accept)} file`;
  if (rule.maxBytes !== undefined && file.size > rule.maxBytes) return rule.sizeMessage ?? `Files must be ${formatBytes(rule.maxBytes)} or smaller`;
  return undefined;
}

/** A local preview URL for a picked file, released when the file changes or the component unmounts. */
export function useObjectUrl(file?: File | Blob | null) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) return setUrl(undefined);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}
