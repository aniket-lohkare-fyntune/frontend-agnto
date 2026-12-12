import { ChevronRight } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { LOB } from '../../../lib/enums';
import { caseStatusLine } from '../outcome';
import type { CaseSummary } from '../types';
import { AgeChip, DueText, PendingChip, StageChip } from './QueueBits';

/** Phone queue row: who, which insurer, stage, what it waits on and how long it has sat there. */
export function CaseQueueCard({ c }: { c: CaseSummary }) {
  const { search } = useLocation();
  const status = caseStatusLine(c);
  return (
    <li className="border-b border-line last:border-0">
      <Link to={{ pathname: `/proposals/${c.id}`, search }} className="flex min-h-16 items-center gap-3 py-3.5 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold">{c.proposerName ?? c.caseReference}</p>
            <AgeChip days={c.daysInStage} stage={c.stage} />
          </div>
          <p className="mt-0.5 truncate text-sm text-muted">{[c.insurerName, LOB[c.lob], c.variantName].filter(Boolean).join(' · ')}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[13px]">
            <StageChip stage={c.stage} />
            {c.pendingWith?.map((p) => <PendingChip key={p} who={p} />)}
            {c.nextRequirementDueOn && <DueText on={c.nextRequirementDueOn} />}
          </div>
          {status && c.stage === 'PROPOSAL_IN_PROGRESS' && <p className="mt-1 truncate text-[13px] font-medium text-danger">{status.text}</p>}
          <p className="mt-1 truncate text-[13px] text-muted">
            <span className="tabular-nums">{c.caseReference}</span>
            {c.ownerName ? ` · ${c.ownerName}` : ''}
            {` · ${c.opsUserName ? `Ops: ${c.opsUserName}` : 'Unassigned'}`}
          </p>
        </div>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}
