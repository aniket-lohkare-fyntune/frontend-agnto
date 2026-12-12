import { Flame } from 'lucide-react';
import { PRIORITY, type Priority } from '../lib/enums';
import { Badge } from './Badge';

const tone = { HIGH: 'danger', MEDIUM: 'warn', LOW: 'neutral' } as const;

export function PriorityPill({ band }: { band?: Priority | null }) {
  if (!band) return null;
  return (
    <Badge tone={tone[band]}>
      {band === 'HIGH' && <Flame className="size-3.5" />}
      {PRIORITY[band]}
    </Badge>
  );
}
