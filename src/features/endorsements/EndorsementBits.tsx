import { Badge } from '../../ui/Badge';
import { LOB } from '../../lib/enums';
import { date } from '../../lib/format';
import { ageingText, numberText, PREMIUM_CHANGE_LABEL, reasonsText, STATUS_LABEL, STATUS_TONE } from './model';
import type { EndorsementRow, EndorsementStatus, EntryMode } from './types';

/** The status, and a small "Migrated" marker for an endorsement brought in from the previous system (read-only history). */
export const StatusBadge = ({ status, entryMode }: { status: EndorsementStatus; entryMode?: EntryMode }) => (
  <>
    <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
    {entryMode === 'HISTORICAL' && <Badge tone="neutral">Migrated</Badge>}
  </>
);

/** "12 days open", red from 30 days. Closed endorsements have no age. */
export function AgeTag({ days, aged }: { days?: number | null; aged: boolean }) {
  const text = ageingText(days);
  return text ? <Badge tone={aged ? 'danger' : 'neutral'}>{text}</Badge> : null;
}

/** One line under a row title: what the endorsement is on. */
export const rowFacts = (r: EndorsementRow) =>
  [r.policyNumber ?? r.coverNoteNumber, LOB[r.lob] ?? r.lob, r.insurerName].filter(Boolean).join(' · ');

export { numberText, reasonsText, PREMIUM_CHANGE_LABEL, date };
