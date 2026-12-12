import { ImageUp, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Button } from './Button';
import { fileProblem } from './fileChecks';

export { useObjectUrl } from './fileChecks';

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** Why a file can't be a logo, or undefined when it can. The server checks again by content. */
export function logoProblem(file: File): string | undefined {
  return fileProblem(file, {
    accept: LOGO_TYPES.join(','),
    maxBytes: LOGO_MAX_BYTES,
    typeMessage: 'Choose a PNG, JPEG or WebP image',
    sizeMessage: 'The logo must be 2 MB or smaller',
  });
}

interface LogoPickerProps {
  /** The logo shown now: a server URL, or nothing. */
  url?: string;
  /** Called with a file that passed the type and size checks. */
  onPick: (file: File) => void;
  onRemove?: () => void;
  busy?: boolean;
  disabled?: boolean;
}

/** Preview plus choose / remove buttons. A picked file previews locally until the parent saves it. */
export function LogoPicker({ url, onPick, onRemove, busy, disabled }: LogoPickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [error, setError] = useState<string>();

  return (
    <div>
      <div className="flex items-center gap-4">
        <span className="grid h-16 w-32 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-rail">
          {url ? <img src={url} alt="Logo" className="max-h-full max-w-full object-contain p-2" /> : <ImageUp className="size-6 text-muted" />}
        </span>
        {!disabled && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" loading={busy} onClick={() => input.current?.click()}>
              {url ? 'Change' : 'Upload logo'}
            </Button>
            {url && onRemove && (
              <Button variant="ghost" disabled={busy} onClick={onRemove} aria-label="Remove logo">
                <Trash2 className="size-4" /> Remove
              </Button>
            )}
          </div>
        )}
      </div>
      <input
        ref={input}
        id={id}
        type="file"
        accept={LOGO_TYPES.join(',')}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const problem = logoProblem(file);
          setError(problem);
          if (!problem) onPick(file);
        }}
      />
      <p className={`mt-2 text-[13px] ${error ? 'text-danger' : 'text-muted'}`}>{error ?? 'PNG, JPEG or WebP, up to 2 MB. Shown on the sign-in page and in the app.'}</p>
    </div>
  );
}

/** Multipart body with the logo as the `file` part. */
export const logoForm = (file: File) => {
  const form = new FormData();
  form.append('file', file);
  return form;
};
