interface ProgressBarProps {
  value: number;
  max?: number;
  /** Accessible name, e.g. "Proposal progress". */
  label: string;
  /** Visible text beside the bar, e.g. "Step 2 of 5". Defaults to nothing. */
  valueText?: string;
  tone?: 'brand' | 'success' | 'warn' | 'danger';
  className?: string;
}

const tones = { brand: 'bg-brand', success: 'bg-stage-done', warn: 'bg-warn', danger: 'bg-danger' };

/** A thin determinate progress bar. */
export function ProgressBar({ value, max = 100, label, valueText, tone = 'brand', className = '' }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(value, max));
  const pct = max > 0 ? (clamped / max) * 100 : 0;
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={clamped}
        aria-valuetext={valueText}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-rail"
      >
        <div className={`h-full rounded-full transition-[width] duration-300 ${tones[tone]}`} style={{ width: `${pct}%` }} />
      </div>
      {valueText && <span className="shrink-0 text-[13px] font-medium text-muted tabular-nums">{valueText}</span>}
    </div>
  );
}
