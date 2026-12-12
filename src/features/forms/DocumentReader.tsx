import { useEffect, useRef, useState } from 'react';
import { Check, Circle, ScanText } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api, ApiProblem, problemMessage } from '../../lib/api';
import { LOB, type Lob } from '../../lib/enums';
import { Button } from '../../ui/Button';
import { Alert } from '../../ui/Alert';
import { FileDrop } from '../../ui/FileDrop';
import { ProgressBar } from '../../ui/ProgressBar';
import { Spinner } from '../../ui/Spinner';
import { uploadDocumentType } from './api';
import type { FileValue } from './types';
import {
  extractionCounts,
  extractionErrorMessage,
  extractionReady,
  extractionRevision,
  extractionRunning,
  hasExtractionProgress,
  plural,
  readingStatus,
  readingStep,
  type ExtractionView,
  type ReadingStep,
} from './extraction';

const STEPS: { step: Exclude<ReadingStep, 'done'>; label: string }[] = [
  { step: 'detect', label: 'Identify policy type' },
  { step: 'read', label: 'Extract details' },
  { step: 'check', label: 'Check suggestions' },
];

/** Document ownership lives with the consumer, independently of form-definition/LOB changes. */
export function DocumentReader({ value, onChange, onResult, onOpen, lob, autoRead, onReadingChange }: {
  value?: FileValue;
  onChange: (file: FileValue | undefined) => void;
  onResult: (result: ExtractionView | undefined) => void;
  onOpen: (file: FileValue) => void;
  lob?: Lob;
  autoRead?: boolean;
  onReadingChange: (reading: boolean) => void;
}) {
  const [job, setJob] = useState<string>();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string>();
  const generation = useRef(0);
  const attempt = useRef<{ document: string; key: string; answered: boolean } | undefined>(undefined);
  const latest = useRef(value?.id);
  latest.current = value?.id;
  const published = useRef<string | undefined>(undefined);
  const callback = useRef(onResult);
  callback.current = onResult;
  useEffect(() => () => { generation.current += 1; }, []);

  // A copy that already has a reading (e.g. the sheet was reopened with it) resumes that reading.
  const resume = useQuery({
    queryKey: ['document-extraction-latest', value?.id],
    enabled: !autoRead && !!value && !job && !starting,
    retry: false,
    queryFn: () => api<ExtractionView>(`/document-extractions?documentId=${value!.id}`).catch(e => {
      if (e instanceof ApiProblem && e.status === 404) return null;
      throw e;
    }),
  });
  useEffect(() => {
    if (!autoRead && resume.data && resume.data.documentId === latest.current && !job) setJob(resume.data.id);
  }, [autoRead, resume.data, job]);

  const query = useQuery({
    queryKey: ['document-extraction', job],
    enabled: !!job,
    queryFn: () => api<ExtractionView>(`/document-extractions/${job}`),
    retry: (count, error) => count < 2 && (!(error instanceof ApiProblem) || error.status >= 500 || error.status === 429),
    refetchInterval: q => {
      const failed = q.state.error instanceof ApiProblem && q.state.error.status < 500 && q.state.error.status !== 429;
      return !failed && (!q.state.data || extractionRunning(q.state.data.status)) ? 2000 : false;
    },
  });
  const result = query.data;
  useEffect(() => {
    if (!result || result.documentId !== latest.current) return;
    const revision = extractionRevision(result);
    if (hasExtractionProgress(result) && published.current !== revision) {
      published.current = revision;
      callback.current(result);
    } else if (result.status === 'FAILED' && published.current && published.current !== revision) {
      // Only retract suggestions already applied; a reading that never suggested anything leaves the form alone.
      published.current = revision;
      callback.current(result);
    } else if (result.status === 'DISCARDED' && published.current) {
      published.current = undefined;
      callback.current(undefined);
    }
  }, [result]);

  async function begin(file: FileValue) {
    const turn = ++generation.current;
    setStarting(true);
    setError(undefined);
    onResult(undefined);
    published.current = undefined;
    if (!attempt.current || attempt.current.document !== file.id || attempt.current.answered)
      attempt.current = { document: file.id, key: crypto.randomUUID(), answered: false };
    const request = attempt.current;
    try {
      const next = await api<ExtractionView>('/document-extractions', {
        method: 'POST',
        body: { documentId: file.id, purpose: 'POLICY_COPY', lob },
        headers: { 'Idempotency-Key': request.key },
      });
      request.answered = true;
      if (turn === generation.current && latest.current === file.id) setJob(next.id);
      else await api(`/document-extractions/${next.id}/discard`, { method: 'POST' });
    } catch (e) {
      if (e instanceof ApiProblem) request.answered = true;
      if (turn === generation.current) setError(problemMessage(e));
    } finally {
      if (turn === generation.current) setStarting(false);
    }
  }

  async function manual() {
    ++generation.current;
    setStarting(false);
    onResult(undefined);
    published.current = undefined;
    const old = job;
    setJob(undefined);
    if (old) try { await api(`/document-extractions/${old}/discard`, { method: 'POST' }); } catch (e) { setError(problemMessage(e)); }
  }

  const pending = starting || (!!job && !result && !query.error);
  const busy = pending || extractionRunning(result?.status);
  useEffect(() => onReadingChange(busy), [busy, onReadingChange]);
  const step = readingStep(result);
  const activeStep = Math.max(0, STEPS.findIndex((item) => item.step === step));
  const progress = Math.round((activeStep / STEPS.length) * 100);
  const failed = result?.status === 'FAILED';
  const collapsed = !busy && !!result && extractionReady(result.status) && step === 'done';
  const filled = collapsed ? extractionCounts(result!).filled : 0;
  const mismatch = collapsed && !!result!.lob && !!lob && result!.lob !== lob;

  return (
    <section className="mb-5 flex flex-col gap-3 rounded-xl border border-line bg-rail p-4" aria-labelledby="policy-copy-reader">
      <div>
        <h3 id="policy-copy-reader" className="font-semibold">Start from the policy copy</h3>
        <p className="mt-1 text-sm text-muted">{autoRead ? 'Upload your policy document to get suggested details to review before booking.' : 'Upload once. Review suggested details and their evidence before booking. You can also enter everything manually.'}</p>
      </div>
      <FileDrop value={value ? [value] : []} multiple={false} maxBytes={20 * 1024 * 1024}
        documentPrompt={autoRead ? 'PDF, JPG, PNG or WebP, up to 20 MB' : undefined}
        accept="application/pdf,image/jpeg,image/png,image/webp" onOpen={onOpen}
        upload={(file, progress, signal) => uploadDocumentType(file, progress, signal, 'POLICY_DOCUMENT')}
        onChange={files => {
          const file = files[0];
          void manual();
          latest.current = file?.id;
          onChange(file);
          setError(undefined);
          if (autoRead && file) void begin(file);
        }} />
      {autoRead && !value && <p className="text-xs text-muted">OCR starts automatically after upload.</p>}
      {busy ? (
        <div className="rounded-xl border border-line bg-canvas p-3 sm:p-4">
          <div role="status" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <ScanText className="size-4 text-brand" aria-hidden /> Reading your policy
              </p>
              <p className="text-xs font-medium text-brand">Step {activeStep + 1} of {STEPS.length}</p>
            </div>
            <p className="mt-1 text-sm text-muted">{readingStatus(result, pending, !!value)}</p>
          </div>
          <ProgressBar className="mt-3" value={progress} label="OCR steps completed" valueText={`${progress}%`} />
          <ol className="mt-3 grid grid-cols-3 gap-2" aria-label="Reading progress">
            {STEPS.map(({ step: key, label }, index) => {
              const done = index < activeStep;
              const current = index === activeStep;
              return (
                <li key={key} aria-current={current ? 'step' : undefined}
                  className={`rounded-md border-t-2 px-1.5 py-2 text-xs sm:px-2 ${
                    current ? 'border-brand bg-brand-soft font-semibold text-brand-strong'
                      : done ? 'border-brand text-brand' : 'border-line text-muted'
                  }`}>
                  <span className="flex items-start gap-1.5">
                    {done ? <Check className="mt-0.5 size-3 shrink-0" aria-hidden />
                      : current ? <Spinner className="mt-0.5 size-3 shrink-0 motion-reduce:animate-none" />
                        : <Circle className="mt-0.5 size-3 shrink-0" aria-hidden />}
                    <span>{label}</span>
                    <span className="sr-only">{done ? ' (complete)' : current ? ' (in progress)' : ' (waiting)'}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <div role="status" aria-live="polite" className={autoRead && !value ? 'sr-only' : 'min-h-6 text-sm'}>
          {collapsed
            ? <><span className="font-medium text-brand"><span aria-hidden="true">✓ </span>Read{mismatch ? ` as ${LOB[result!.lob!] ?? result!.lob}` : ''}</span>
              {!mismatch && <> · {plural(filled, 'detail')} filled</>}</>
            : readingStatus(result, pending, !!value)}
        </div>
      )}
      {collapsed && <ProgressBar value={100} label="OCR steps completed" valueText="100%" tone="success" />}
      {(error || query.error || failed) && (
        <Alert>{error ?? (query.error ? problemMessage(query.error) : extractionErrorMessage(result!, l => LOB[l] ?? l))}</Alert>
      )}
      {value && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => void begin(value)}>{failed ? 'Retry reading' : collapsed ? 'Read again' : 'Read policy copy'}</Button>
          <Button variant="ghost" onClick={() => void manual()}>Continue manually</Button>
        </div>
      )}
    </section>
  );
}
