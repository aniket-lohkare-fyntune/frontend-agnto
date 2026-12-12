import { Check, CircleAlert, Lock, Minus, X } from 'lucide-react';
import { ProgressBar } from './ProgressBar';

/** `skipped`: passed over without happening (e.g. a lead stage jumped past). */
export type StepStatus = 'done' | 'current' | 'todo' | 'skipped' | 'blocked' | 'failed';

export interface StepItem {
  key: string;
  label: string;
  /** Overrides the status derived from `current` (before → done, at → current, after → todo). */
  status?: StepStatus;
}

interface StepperProps {
  steps: StepItem[];
  /** Index of the step the user is on; gets `aria-current="step"`. */
  current: number;
  /** Accessible name of the list, e.g. "Lead stage". */
  label: string;
  /** Phones: a compact "Step 2 of 5" line (default) or the same chevrons as desktop. */
  mobile?: 'compact' | 'chevrons';
  /** Makes steps clickable (e.g. jump to a section). Blocked steps are never clickable. */
  onStepClick?: (index: number) => void;
}

const fills: Record<StepStatus, string> = {
  done: 'bg-stage-done text-white',
  current: 'bg-brand text-brand-ink',
  todo: 'bg-rail text-muted',
  skipped: 'bg-rail text-muted',
  blocked: 'bg-warn-soft text-warn',
  failed: 'bg-danger text-white',
};

const statusText: Record<StepStatus, string> = { done: 'done', current: 'current', todo: 'not started', skipped: 'skipped', blocked: 'blocked', failed: 'failed' };

export const stepStatus = (step: StepItem, i: number, current: number): StepStatus =>
  step.status ?? (i < current ? 'done' : i === current ? 'current' : 'todo');

const clip = (first: boolean) =>
  first
    ? 'polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%)'
    : 'polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 10px 50%)';

/** Horizontal chevrons on desktop; on phones a compact "Step 2 of 5 · Vehicle" with a progress bar, unless `mobile="chevrons"`. */
export function Stepper({ steps, current, label, mobile = 'compact', onStepClick }: StepperProps) {
  const at = steps[current];
  const atStatus = at ? stepStatus(at, current, current) : 'todo';
  return (
    <>
      {mobile === 'compact' && (
        <div className="md:hidden" aria-label={label} role="group">
          <p className="mb-1.5 flex items-center gap-1.5 text-sm">
            <span className="font-semibold">
              Step {Math.min(current + 1, steps.length)} of {steps.length}
            </span>
            {at && <span className="truncate text-muted">· {at.label}</span>}
            {atStatus === 'blocked' && <Lock className="size-3.5 text-warn" aria-label="blocked" />}
            {atStatus === 'failed' && <CircleAlert className="size-3.5 text-danger" aria-label="failed" />}
          </p>
          <ProgressBar value={current + 1} max={steps.length} label={label} tone={atStatus === 'failed' ? 'danger' : 'brand'} />
        </div>
      )}
      <ol className={`${mobile === 'compact' ? 'hidden md:flex' : 'flex'} w-full overflow-x-auto`} aria-label={label}>
        {steps.map((s, i) => {
          const status = stepStatus(s, i, current);
          const clickable = !!onStepClick && status !== 'blocked';
          const Icon = status === 'done' ? Check : status === 'skipped' ? Minus : status === 'blocked' ? Lock : status === 'failed' ? X : null;
          const content = (
            <>
              {Icon && <Icon className="size-3.5 shrink-0" aria-hidden />}
              <span className="truncate">{s.label}</span>
              <span className="sr-only">, {statusText[status]}</span>
            </>
          );
          return (
            <li
              key={s.key}
              aria-current={i === current ? 'step' : undefined}
              className={`flex h-9 min-w-[5.5rem] flex-1 text-[13px] font-semibold md:text-sm ${fills[status]}`}
              style={{ clipPath: clip(i === 0), marginLeft: i === 0 ? 0 : -6 }}
            >
              {clickable ? (
                <button type="button" onClick={() => onStepClick(i)} className="flex w-full items-center justify-center gap-1.5 px-4 hover:opacity-90">
                  {content}
                </button>
              ) : (
                <span className="flex w-full items-center justify-center gap-1.5 px-4">{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
