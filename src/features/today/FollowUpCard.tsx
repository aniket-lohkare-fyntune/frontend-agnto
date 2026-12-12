import { NotebookPen } from 'lucide-react';
import { Link } from 'react-router';
import { LOB } from '../../lib/enums';
import { daysFrom, time, when } from '../../lib/format';
import { PriorityPill } from '../../ui/PriorityPill';
import { ContactButtons } from '../leads/ContactButtons';
import { StageBadge } from '../leads/StageBadge';
import type { LeadListItem } from '../leads/types';

/** One thing to do: who, why, when — and the buttons to do it without opening the lead. */
export function FollowUpCard({ lead, dueAt, onLog }: { lead: LeadListItem; dueAt?: string; onLog?: () => void }) {
  const days = dueAt ? daysFrom(dueAt) : undefined;
  const overdue = days !== undefined && days < 0;

  return (
    <li className={`rounded-xl border bg-canvas p-4 ${overdue ? 'border-danger/40' : 'border-line'}`}>
      <Link to={`/leads/${lead.id}`} className="block">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">{lead.party.displayName}</p>
            <p className="text-sm text-muted">{LOB[lead.lob]}</p>
          </div>
          {dueAt && (
            <p className={`shrink-0 text-right text-sm font-semibold tabular-nums ${overdue ? 'text-danger' : 'text-brand'}`}>
              {days === 0 ? time(dueAt) : when(dueAt)}
            </p>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <StageBadge stage={lead.stage} />
          <PriorityPill band={lead.priority} />
        </div>
      </Link>
      <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
        <ContactButtons mobile={lead.party.mobile} />
        {onLog && (
          <button type="button" onClick={onLog} className="ml-auto inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-brand hover:bg-brand-soft">
            <NotebookPen className="size-4" /> Log
          </button>
        )}
      </div>
    </li>
  );
}
