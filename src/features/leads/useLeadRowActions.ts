import { AlarmClock, FilePen, Flag, NotebookPen, UserRoundPen } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { PERMS, useAuth } from '../../lib/auth';
import { isClosed } from '../../lib/enums';
import type { RowAction } from '../../ui/RowActions';
import type { LeadAction } from './LeadActionsBar';
import type { LeadListItem } from './types';

/** A list row's quick actions on an open lead; each opens the lead sheet with that form already up. */
export function useLeadRowActions() {
  const navigate = useNavigate();
  const { search } = useLocation();
  const { can } = useAuth();
  const canUpdate = can(PERMS.leadUpdate);

  return (lead: LeadListItem): RowAction[] => {
    const go = (action: LeadAction) => () => {
      const params = new URLSearchParams(search);
      params.set('do', action);
      navigate({ pathname: `/leads/${lead.id}`, search: params.toString() });
    };
    const hidden = !canUpdate || isClosed(lead.stage);
    return [
      { key: 'edit', label: 'Edit', icon: FilePen, onSelect: go('edit'), hidden },
      { key: 'log', label: 'Log activity', icon: NotebookPen, onSelect: go('log'), hidden },
      { key: 'reschedule', label: 'Reschedule follow-up', icon: AlarmClock, onSelect: go('reschedule'), hidden: hidden || !lead.nextFollowUpAt },
      { key: 'priority', label: 'Change priority', icon: Flag, onSelect: go('priority'), hidden },
      { key: 'assign', label: 'Assign to someone else', icon: UserRoundPen, onSelect: go('assign'), hidden },
    ];
  };
}
