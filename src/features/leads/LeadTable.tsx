import { useLocation, useNavigate } from 'react-router';
import { LOB } from '../../lib/enums';
import { daysFrom, when } from '../../lib/format';
import { PriorityPill } from '../../ui/PriorityPill';
import { RowActions } from '../../ui/RowActions';
import { StageBadge } from './StageBadge';
import type { LeadListItem } from './types';
import { useLeadRowActions } from './useLeadRowActions';

/** Desktop view: the familiar brocore table, rows open the lead sheet. */
export function LeadTable({ leads }: { leads: LeadListItem[] }) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const open = (id: string) => navigate({ pathname: `/leads/${id}`, search });
  const actions = useLeadRowActions();

  return (
    <table className="w-full text-left text-[15px]">
      <thead className="bg-rail text-sm text-muted">
        <tr>
          {['Customer', 'Mobile', 'LOB', 'Stage', 'Priority', 'Next follow-up', 'Created by', 'Assigned to'].map((h) => (
            <th key={h} scope="col" className="px-4 py-3 font-medium first:rounded-l-lg">
              {h}
            </th>
          ))}
          <th scope="col" className="w-14 rounded-r-lg px-2 py-3">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {leads.map((l) => (
          <tr
            key={l.id}
            tabIndex={0}
            onClick={() => open(l.id)}
            onKeyDown={(e) => e.key === 'Enter' && open(l.id)}
            className="cursor-pointer border-b border-line hover:bg-brand-soft/40 focus-visible:bg-brand-soft/40"
          >
          <td className="px-4 py-3.5 font-semibold text-brand">{l.party.displayName}</td>
            <td className="px-4 py-3.5 tabular-nums">{l.party.mobile ?? '—'}</td>
            <td className="px-4 py-3.5">{LOB[l.lob]}</td>
            <td className="px-4 py-3.5"><StageBadge stage={l.stage} /></td>
            <td className="px-4 py-3.5"><PriorityPill band={l.priority} /></td>
            <td className={`px-4 py-3.5 ${l.nextFollowUpAt && daysFrom(l.nextFollowUpAt) < 0 ? 'font-semibold text-danger' : ''}`}>
              {l.nextFollowUpAt ? when(l.nextFollowUpAt) : '—'}
            </td>
            <td className="px-4 py-3.5 text-muted">{l.createdByName ?? '—'}</td>
            <td className="px-4 py-3.5 text-muted">{l.assigneeName ?? '—'}</td>
            <td className="px-2 py-1.5 text-right">
              <RowActions actions={actions(l)} label={l.party.displayName} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
