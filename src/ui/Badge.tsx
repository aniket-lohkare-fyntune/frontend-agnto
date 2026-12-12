import type { ReactNode } from 'react';

type Tone = 'neutral' | 'brand' | 'danger' | 'warn' | 'success';
const tones: Record<Tone, string> = {
  neutral: 'bg-rail text-muted',
  brand: 'bg-brand-soft text-brand-strong',
  danger: 'bg-danger-soft text-danger',
  warn: 'bg-warn-soft text-warn',
  success: 'bg-stage-done-soft text-stage-done',
};

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-medium ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}
