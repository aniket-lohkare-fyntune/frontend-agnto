import { Camera, CircleAlert, FileText, ImageIcon, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useController, type Control, type FieldValues, type Path, type RegisterOptions } from 'react-hook-form';
import { problemMessage } from '../lib/api';
import { Button } from './Button';
import { Field } from './Field';
import { describeAccept, fileProblem, formatBytes } from './fileChecks';
import { ProgressBar } from './ProgressBar';
import { useIsWideScreen } from './useIsDesktop';

/** A file the server has accepted; `id` is what the form stores (e.g. a document id). */
export interface UploadedFile {
  id: string;
  name: string;
  contentType?: string;
  size?: number;
  /** Where to view it, when the server gives a URL. */
  url?: string;
}

/** Uploads one file, reporting progress 0–1; aborting the signal cancels it. */
export type UploadFn = (file: File, onProgress: (fraction: number) => void, signal: AbortSignal) => Promise<UploadedFile>;

interface Pending {
  key: string;
  file: File;
  progress: number;
  status: 'uploading' | 'error';
  error?: string;
  controller?: AbortController;
}

export interface FileDropProps {
  value: UploadedFile[] | null | undefined;
  onChange: (files: UploadedFile[]) => void;
  upload: UploadFn;
  /** Accepted types, as for `<input accept>`, e.g. "image/*,application/pdf". Also checked before uploading. */
  accept?: string;
  /** Shows a "Take photo" button on phones that opens the camera (`environment` = rear camera). */
  capture?: boolean | 'environment' | 'user';
  multiple?: boolean;
  maxFiles?: number;
  maxBytes?: number;
  /** Messages for a wrong type or a file over `maxBytes`, instead of the defaults. */
  typeMessage?: string;
  sizeMessage?: string;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  /** Opens a picked file, e.g. in a PdfPreview sheet; otherwise files with a URL open in a new tab. */
  onOpen?: (file: UploadedFile) => void;
  /** Renders a compact upload action and attachment list on wide screens. */
  buttonStyle?: boolean;
  /** Uses a document status row and upload button in the drop zone. */
  documentPrompt?: string;
  /** Reduces the space within the drag-and-drop area. */
  compactDropZone?: boolean;
  /** Keeps the upload action visible but disabled when the form section is read-only. */
  showDisabledUpload?: boolean;
}

let seq = 0;

/** Drag-and-drop, browse or camera; each file uploads on its own with progress, and failed ones can be retried. */
export function FileDrop({
  value, onChange, upload, accept, capture, multiple = true, maxFiles, maxBytes, typeMessage, sizeMessage,
  disabled, invalid, id, onOpen, buttonStyle = false, compactDropZone = false, documentPrompt, showDisabledUpload = false,
}: FileDropProps) {
  const isWideScreen = useIsWideScreen();
  const compactStyle = buttonStyle && (isWideScreen || (disabled && showDisabledUpload));
  const done = value ?? [];
  const [pending, setPending] = useState<Pending[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  // Screen readers hear each upload start, finish or fail (not every percent).
  const [announce, setAnnounce] = useState('');
  const browse = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const hintId = useId();
  // Uploads finish independently; read the latest list rather than the one captured when they started.
  const latest = useRef(done);
  latest.current = done;
  const limit = multiple ? (maxFiles ?? Infinity) : 1;

  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  useEffect(() => () => pendingRef.current.forEach((p) => p.controller?.abort()), []);

  const patch = (key: string, change: Partial<Pending>) => setPending((ps) => ps.map((p) => (p.key === key ? { ...p, ...change } : p)));

  const start = (item: Pending) => {
    const controller = new AbortController();
    patch(item.key, { status: 'uploading', progress: 0, error: undefined, controller });
    setAnnounce(`Uploading ${item.file.name}`);
    upload(item.file, (f) => patch(item.key, { progress: f }), controller.signal)
      .then((result) => {
        setAnnounce(`${item.file.name} uploaded`);
        setPending((ps) => ps.filter((p) => p.key !== item.key));
        const next = multiple ? [...latest.current, result] : [result];
        latest.current = next;
        onChange(next);
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setAnnounce(`${item.file.name} didn’t upload: ${problemMessage(e)}`);
        patch(item.key, { status: 'error', error: problemMessage(e), controller: undefined });
      });
  };

  const add = (files: File[]) => {
    if (disabled || !files.length) return;
    const room = limit - latest.current.length - pending.length;
    const errs: string[] = [];
    const accepted: Pending[] = [];
    for (const file of files) {
      const problem = fileProblem(file, { accept, maxBytes, typeMessage, sizeMessage });
      if (problem) errs.push(`${file.name}: ${problem}`);
      else if (accepted.length >= room) errs.push(limit === 1 ? 'Only one file can be added' : `${file.name}: you can add up to ${limit} files`);
      else accepted.push({ key: `f${++seq}`, file, progress: 0, status: 'uploading' });
    }
    setProblems(errs);
    if (!accepted.length) return;
    setPending((ps) => [...ps, ...accepted]);
    accepted.forEach(start);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    add([...e.dataTransfer.files]);
  };

  const full = latest.current.length + pending.length >= limit;
  const rules = [accept ? describeAccept(accept) : undefined, maxBytes ? `up to ${formatBytes(maxBytes)}` : undefined].filter(Boolean).join(', ');
  const dropZoneLayout = documentPrompt
    ? 'flex-wrap items-center justify-between gap-3 bg-canvas px-4 py-3'
    : 'flex-col items-center border-dashed text-center';
  const dropZoneSpacing = documentPrompt ? '' : compactDropZone ? 'gap-2 px-3 py-2' : 'gap-3 px-4 py-5';

  return (
    <div className="flex min-w-0 w-full flex-col gap-3">
      <p aria-live="polite" className="sr-only">
        {announce}
      </p>
      {(!disabled || showDisabledUpload) && !full && compactStyle && (
        <div className="flex min-w-0 w-full flex-col gap-2">
          <Button
            id={id}
            variant="secondary"
            className="h-11 w-full"
            aria-describedby={hintId}
            disabled={disabled}
            onClick={() => browse.current?.click()}
          >
            <Upload className="size-4" aria-hidden /> Upload file
          </Button>
          {capture && (
            <Button variant="secondary" className="h-11 w-full md:hidden" disabled={disabled} onClick={() => camera.current?.click()}>
              <Camera className="size-4" aria-hidden /> Take photo
            </Button>
          )}
          {rules && (
            <p id={hintId} className="text-[13px] text-muted">
              {rules[0].toUpperCase() + rules.slice(1)}
            </p>
          )}
          <input
            ref={browse}
            type="file"
            accept={accept}
            multiple={multiple}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              add([...(e.target.files ?? [])]);
              e.target.value = '';
            }}
          />
          {capture && (
            <input
              ref={camera}
              type="file"
              accept="image/*"
              capture={capture === true ? 'environment' : capture}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                add([...(e.target.files ?? [])]);
                e.target.value = '';
              }}
            />
          )}
        </div>
      )}
      {!disabled && !full && !compactStyle && (
        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={onDrop}
          className={`flex rounded-xl border transition-colors ${dropZoneLayout} ${dropZoneSpacing} ${
            dragging ? 'border-brand bg-brand-soft' : invalid ? 'border-danger' : 'border-line'
          }`}
        >
          {documentPrompt ? (
            <div className="flex min-w-0 items-center gap-3">
              <FileText className="size-5 shrink-0 text-muted" aria-hidden />
              <div>
                <p className="text-sm font-medium text-brand">No document uploaded</p>
                <p id={hintId} className="text-xs text-muted">{documentPrompt}</p>
              </div>
            </div>
          ) : (
            <>
              <Upload className="size-6 text-muted" aria-hidden />
              <p className="text-sm">
                <span className="hidden md:inline">Drag {multiple ? 'files' : 'a file'} here, or </span>
                <span className="md:hidden">Add {multiple ? 'files' : 'a file'} from your phone</span>
              </p>
            </>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            <Button id={id} variant="secondary" className="h-11" aria-describedby={hintId} onClick={() => browse.current?.click()}>
              {documentPrompt ? 'Upload document' : 'Browse files'}
            </Button>
            {capture && (
              <Button variant="secondary" className="h-11 md:hidden" onClick={() => camera.current?.click()}>
                <Camera className="size-4" /> Take photo
              </Button>
            )}
          </div>
          {rules && !documentPrompt && (
            <p id={hintId} className="text-[13px] text-muted">
              {rules[0].toUpperCase() + rules.slice(1)}
            </p>
          )}
          <input
            ref={browse}
            type="file"
            accept={accept}
            multiple={multiple}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              add([...(e.target.files ?? [])]);
              e.target.value = '';
            }}
          />
          {capture && (
            <input
              ref={camera}
              type="file"
              accept="image/*"
              capture={capture === true ? 'environment' : capture}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                add([...(e.target.files ?? [])]);
                e.target.value = '';
              }}
            />
          )}
        </div>
      )}

      {problems.length > 0 && (
        <ul role="alert" className="text-[13px] text-danger">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      {compactStyle && done.length > 0 && (
        <ul className="flex min-w-0 flex-col gap-2" aria-label="Uploaded files">
          {done.map((file) => (
            <li key={file.id} className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-line bg-canvas p-2 sm:gap-3 sm:p-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-rail sm:size-12">
                <FileIcon type={file.contentType} />
              </span>
              <div className="min-w-0 flex-1">
                {onOpen || file.url ? (
                  <button
                    type="button"
                    title={file.name}
                    className="block max-w-full truncate text-left text-sm font-medium text-brand hover:underline"
                    onClick={() => (onOpen ? onOpen(file) : window.open(file.url, '_blank', 'noopener'))}
                  >
                    {file.name}
                  </button>
                ) : (
                  <p className="truncate text-sm font-medium text-ink" title={file.name}>
                    {file.name}
                  </p>
                )}
                <p className="text-[13px] text-muted">
                  {file.size !== undefined ? `${formatBytes(file.size)} · ` : ''}Uploaded
                </p>
              </div>
              {!disabled && (
                <IconButton label={`Remove ${file.name}`} onClick={() => onChange(latest.current.filter((item) => item.id !== file.id))}>
                  <Trash2 className="size-4" />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}
      {(done.length > 0 || pending.length > 0) && !(compactStyle && done.length > 0) && (
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line" aria-label="Files">
          {done.map((f) => (
            <li key={f.id} className="flex min-h-14 items-center gap-3 py-1 pr-1 pl-3">
              <FileIcon type={f.contentType} />
              <div className="min-w-0 flex-1">
                {onOpen || f.url ? (
                  <button
                    type="button"
                    className="block max-w-full truncate text-left font-medium text-brand hover:underline"
                    onClick={() => (onOpen ? onOpen(f) : window.open(f.url, '_blank', 'noopener'))}
                  >
                    {f.name}
                  </button>
                ) : (
                  <p className="truncate font-medium">{f.name}</p>
                )}
                {f.size !== undefined && <p className="text-[13px] text-muted">{formatBytes(f.size)}</p>}
              </div>
              {!disabled && (
                <IconButton label={`Remove ${f.name}`} onClick={() => onChange(latest.current.filter((x) => x.id !== f.id))}>
                  <X className="size-4" />
                </IconButton>
              )}
            </li>
          ))}
          {pending.map((p) => (
            <li key={p.key} className="flex min-h-14 items-center gap-3 py-1 pr-1 pl-3">
              {p.status === 'error' ? <CircleAlert className="size-5 shrink-0 text-danger" aria-hidden /> : <FileIcon type={p.file.type} />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.file.name}</p>
                {p.status === 'uploading' ? (
                  <ProgressBar value={Math.round(p.progress * 100)} label={`Uploading ${p.file.name}`} valueText={`${Math.round(p.progress * 100)}%`} className="mt-1" />
                ) : (
                  <p className="text-[13px] text-danger">{p.error}</p>
                )}
              </div>
              {p.status === 'error' && (
                <IconButton label={`Retry ${p.file.name}`} onClick={() => start(p)}>
                  <RotateCcw className="size-4" />
                </IconButton>
              )}
              <IconButton
                label={p.status === 'uploading' ? `Cancel ${p.file.name}` : `Remove ${p.file.name}`}
                onClick={() => {
                  p.controller?.abort();
                  setPending((ps) => ps.filter((x) => x.key !== p.key));
                }}
              >
                <X className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FileIcon({ type }: { type?: string }) {
  const Icon = type?.startsWith('image/') ? ImageIcon : FileText;
  return <Icon className="size-5 shrink-0 text-muted" aria-hidden />;
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-rail hover:text-ink">
      {children}
    </button>
  );
}

interface FileDropFieldProps<T extends FieldValues> extends Omit<FileDropProps, 'value' | 'onChange' | 'invalid' | 'id'> {
  control: Control<T>;
  name: Path<T>;
  label: string;
  rules?: RegisterOptions<T, Path<T>>;
  hint?: string;
  className?: string;
}

/** A labelled FileDrop bound to react-hook-form; the form value is an array of UploadedFile. */
export function FileDropField<T extends FieldValues>({ control, name, label, rules, hint, className, ...drop }: FileDropFieldProps<T>) {
  const { field, fieldState } = useController({ control, name, rules });
  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={fieldState.error?.message} hint={hint} className={className}>
      <FileDrop {...drop} id={name} value={field.value} onChange={field.onChange} invalid={!!fieldState.error} />
    </Field>
  );
}
