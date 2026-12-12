import { STAGE, type Stage } from '../../lib/enums';
import { Badge } from '../../ui/Badge';

const tone = { OPEN: 'brand', CONTACTED: 'brand', QUOTED: 'warn', PROPOSAL: 'warn', WON: 'success', LOST: 'danger' } as const;

export const StageBadge = ({ stage }: { stage: Stage }) => <Badge tone={tone[stage]}>{STAGE[stage]}</Badge>;
