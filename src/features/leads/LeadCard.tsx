import { Clock } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { LOB } from '../../lib/enums';
import { daysFrom, when } from '../../lib/format';
import { PriorityPill } from '../../ui/PriorityPill';
import { RowActions } from '../../ui/RowActions';
import { ContactButtons } from './ContactButtons';
import { StageBadge } from './StageBadge';
import type { LeadListItem } from './types';
import { useLeadRowActions } from './useLeadRowActions';

export function LeadCard({ lead, dueAt }: { lead: LeadListItem; dueAt?: string }) {
  const { search } = useLocation();
  const actions = useLeadRowActions();
  const due = dueAt ?? lead.nextFollowUpAt;
  const overdue = due && daysFrom(due) < 0;

  return (
    <li className="flex items-center gap-3 border-b border-line py-3.5 last:border-0">
      <Link to={{ pathname: `/leads/${lead.id}`, search }} className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate font-semibold">{lead.party.displayName}</p>
          <PriorityPill band={lead.priority} />
        </div>
        <p className="mt-0.5 truncate text-sm text-muted">
          {LOB[lead.lob]}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px]">
          <StageBadge stage={lead.stage} />
          {due && (
            <span className={`inline-flex items-center gap-1 ${overdue ? 'font-semibold text-danger' : 'text-muted'}`}>
              <Clock className="size-3.5" /> {when(due)}
            </span>
          )}
        </div>
      </Link>
      <ContactButtons mobile={lead.party.mobile} />
      <RowActions actions={actions(lead)} label={lead.party.displayName} />
    </li>
  );
}
