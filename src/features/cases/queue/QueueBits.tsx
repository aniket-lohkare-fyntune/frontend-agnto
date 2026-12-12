import { Building2, Clock, User, Users } from 'lucide-react';
import { CASE_STAGE, type CaseStage } from '../../../lib/enums';
import { Badge } from '../../../ui/Badge';
import { ageTone, daysText, dueText, PENDING_WITH } from '../outcome';
import { stageTone } from '../progress';
import type { PendingWith } from '../types';

const PENDING_ICON = { CUSTOMER: User, INSURER: Building2, INTERNAL: Users } as const;
const PENDING_TONE = { CUSTOMER: 'warn', INSURER: 'brand', INTERNAL: 'neutral' } as const;

/** "With customer" / "With insurer" / "With our team". */
export function PendingChip({ who }: { who: PendingWith }) {
  const Icon = PENDING_ICON[who];
  return (
    <Badge tone={PENDING_TONE[who]}>
      <Icon className="size-3.5" aria-hidden /> <span className="sr-only">Pending with </span>
      {PENDING_WITH[who]}
    </Badge>
  );
}

export function StageChip({ stage }: { stage: CaseStage }) {
  return <Badge tone={stageTone(stage)}>{CASE_STAGE[stage] ?? stage}</Badge>;
}

/** Days in stage, amber from 3 days and red from 7. */
export function AgeChip({ days, stage }: { days: number; stage: CaseStage }) {
  const tone = ageTone(days, stage);
  const cls = tone === 'danger' ? 'bg-danger-soft text-danger font-semibold' : tone === 'warn' ? 'bg-warn-soft text-warn font-semibold' : 'text-muted';
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[13px] tabular-nums ${cls}`} title="Days in this stage">
      <Clock className="size-3.5" aria-hidden />
      <span className="sr-only">In stage for </span>
      {daysText(days)}
    </span>
  );
}

/** A due date with overdue / due today highlighted. */
export function DueText({ on, className = '' }: { on?: string; className?: string }) {
  const due = dueText(on);
  if (!due) return <span className={`text-muted ${className}`}>—</span>;
  const cls = due.tone === 'danger' ? 'font-semibold text-danger' : due.tone === 'warn' ? 'font-semibold text-warn' : 'text-ink';
  return <span className={`whitespace-nowrap ${cls} ${className}`}>{due.text}</span>;
}
