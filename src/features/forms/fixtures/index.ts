/**
 * Dev fixtures: `/forms` responses for PRIVATE_CAR and HEALTH proposals exactly as WP4b should return them, plus a fake
 * option source and uploader so the showcase runs without a backend.
 */
import type { OptionPage } from '../../../ui/OptionSelect';
import type { FileValue, FormDefinition, FormValues } from '../types';
import healthJson from './health-proposal.json';
import privateCarJson from './private-car-proposal.json';

export const PRIVATE_CAR_PROPOSAL = privateCarJson as unknown as FormDefinition;
export const HEALTH_PROPOSAL = healthJson as unknown as FormDefinition;

/** What a loaded draft looks like: the proposer pre-filled from the lead party. */
export const SAMPLE_VALUES: Partial<FormValues> = {
  PROPOSER: { values: { proposer_name: 'Priya Sharma', proposer_mobile: '9820012345', proposer_pincode: '400001' } },
};

const LISTS: Record<string, string[]> = {
  NCB_SLAB: ['0%', '20%', '25%', '35%', '45%', '50%'],
  INSURER: ['HDFC ERGO General Insurance', 'ICICI Lombard General Insurance', 'Bajaj Allianz General Insurance', 'Tata AIG General Insurance', 'New India Assurance'],
  OCCUPATION: ['Salaried', 'Self-employed professional', 'Business owner', 'Student', 'Homemaker', 'Retired', 'Agriculture'],
};

/** Vehicle, RTO and financier masters are empty until the mmv import, so they answer "no list, type it". */
const EMPTY_FREE_TEXT = new Set(['VEHICLE_MAKE', 'VEHICLE_MODEL', 'VEHICLE_VARIANT', 'RTO', 'FINANCIER']);

export async function fakeFetchOptions(source: string, q: string, parent: string | null): Promise<OptionPage> {
  await new Promise((r) => setTimeout(r, 300));
  void parent;
  if (EMPTY_FREE_TEXT.has(source)) return { items: [], freeTextAllowed: true };
  const words = q.toLowerCase();
  const items = (LISTS[source] ?? [])
    .filter((l) => l.toLowerCase().includes(words))
    .map((label) => ({ value: label.toUpperCase().replace(/[^A-Z0-9]+/g, '_'), label }));
  return { items, freeTextAllowed: false };
}

/** Pretends to upload in ~1.5 s with progress; any file whose name contains "fail" fails, to show retry. */
export function fakeUpload(file: File, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<FileValue> {
  return new Promise((resolve, reject) => {
    let p = 0;
    const timer = setInterval(() => {
      p = Math.min(1, p + 0.1);
      onProgress(p);
      if (p >= 1) {
        clearInterval(timer);
        if (/fail/i.test(file.name)) reject(new Error('The server refused this file'));
        else resolve({ id: crypto.randomUUID(), name: file.name, contentType: file.type, size: file.size, url: URL.createObjectURL(file) });
      }
    }, 150);
    signal.addEventListener('abort', () => {
      clearInterval(timer);
      reject(new DOMException('Upload cancelled', 'AbortError'));
    });
  });
}

/** A one-page PDF built by hand (no library), for the PdfPreview demo. */
export function samplePdf(): Blob {
  const text = 'brocore sample policy document';
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([body], { type: 'application/pdf' });
}
