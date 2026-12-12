import { ArrowDownRight, ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react';

export type Direction = 'up' | 'down' | 'flat' | 'new';

interface DeltaPillProps {
  direction: Direction;
  /** "12%" or "2.0 pts"; left out for "new". */
  amount?: string;
  /** What it compares with, e.g. "vs 1–7 Oct". */
  against: string;
}

const STYLE: Record<Direction, string> = {
  up: 'bg-stage-done-soft text-stage-done',
  down: 'bg-danger-soft text-danger',
  flat: 'bg-rail text-muted',
  new: 'bg-brand-soft text-brand-strong',
};
const WORD: Record<Direction, string> = { up: 'Up', down: 'Down', flat: 'Level', new: 'New' };
const ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight, new: Sparkles };

/** "▲ Up 12% vs Oct": an icon and words carry the direction, so colour is never the only signal. */
export function DeltaPill({ direction, amount, against }: DeltaPillProps) {
  const Icon = ICON[direction];
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 text-[13px]">
      <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium ${STYLE[direction]}`}>
        <Icon aria-hidden className="size-3.5" />
        {WORD[direction]}{amount && direction !== 'new' && direction !== 'flat' ? ` ${amount}` : ''}
      </span>
      <span className="text-muted">{against}</span>
    </span>
  );
}
