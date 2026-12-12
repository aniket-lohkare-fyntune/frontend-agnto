import { CircleAlert, CloudOff, CloudUpload, Check } from 'lucide-react';
import { time } from '../lib/format';
import { Spinner } from './Spinner';

export type SaveState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; at: string | Date }
  | { status: 'error'; message?: string }
  | { status: 'offline' };

interface SaveIndicatorProps {
  state: SaveState;
  onRetry?: () => void;
  className?: string;
}

/** Autosave status: Saving…, Saved 4:31 pm, "Couldn't save · Retry", or offline. Announced politely to screen readers. */
export function SaveIndicator({ state, onRetry, className = '' }: SaveIndicatorProps) {
  return (
    <div role="status" aria-live="polite" className={`flex min-h-11 items-center gap-1.5 text-[13px] ${className}`}>
      {state.status === 'idle' && (
        <span className="flex items-center gap-1.5 text-muted">
          <CloudUpload className="size-4" aria-hidden /> Changes save automatically
        </span>
      )}
      {state.status === 'saving' && (
        <span className="flex items-center gap-1.5 text-muted">
          <Spinner className="size-3.5" /> Saving…
        </span>
      )}
      {state.status === 'saved' && (
        <span className="flex items-center gap-1.5 text-stage-done">
          <Check className="size-4" aria-hidden /> Saved {time(typeof state.at === 'string' ? state.at : state.at.toISOString())}
        </span>
      )}
      {state.status === 'error' && (
        <>
          <span className="flex items-center gap-1.5 text-danger">
            <CircleAlert className="size-4" aria-hidden /> {state.message ?? 'Couldn’t save'}
          </span>
          {onRetry && (
            <button type="button" onClick={onRetry} className="-my-2 h-11 rounded-lg px-2 font-semibold text-brand hover:bg-brand-soft">
              Retry
            </button>
          )}
        </>
      )}
      {state.status === 'offline' && (
        <span className="flex items-center gap-1.5 text-warn">
          <CloudOff className="size-4" aria-hidden /> Offline — we’ll save when you’re back
        </span>
      )}
    </div>
  );
}
