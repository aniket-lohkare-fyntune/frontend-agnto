import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Ellipsis, FilePen, FilePlus2, NotebookPen } from 'lucide-react';
import { useLocation } from 'react-router';
import { isClosed } from '../../lib/enums';
import { Button, ButtonLink } from '../../ui/Button';
import { ContactButtons } from './ContactButtons';
import type { LeadDetail } from './types';

export type LeadAction = 'log' | 'assign' | 'priority' | 'edit' | 'lose' | 'reopen' | 'reschedule' | 'startProposal';

/** Proposal actions offered on the lead: start one, or carry on with the latest draft (`resumeTo`). */
export interface ProposalOffer {
  resumeTo?: string;
}

/**
 * Call, WhatsApp, Log and the main next step within thumb reach; everything else lives in "More". Log records a
 * call, meeting or note (and sets the next follow-up) for staff who dialled from their own phone. On a lead whose LOB
 * takes proposals, the main step is Start proposal (or Continue proposal while a draft exists) and Log shrinks to
 * an icon on phones.
 */
export function LeadActionsBar({ lead, canUpdate, onAction, proposal }: { lead: LeadDetail; canUpdate: boolean; onAction: (a: LeadAction) => void; proposal?: ProposalOffer | null }) {
  const location = useLocation();
  const closed = isClosed(lead.stage);
  // Only a LOST lead reopens; a WON one has no further lead action.
  const more: [LeadAction, string][] = [];
  if (proposal?.resumeTo) more.push(['startProposal', 'Start another proposal']);
  if (canUpdate)
    more.push(
      ...((closed
        ? lead.stage === 'LOST'
          ? [['reopen', 'Reopen lead']]
          : []
        : [
            ['assign', 'Assign to someone else'],
            ['priority', 'Change priority'],
            ['lose', 'Mark as lost'],
          ]) as [LeadAction, string][]),
    );
  const canLog = canUpdate && !closed;

  return (
    <div className="flex items-center gap-2">
      <ContactButtons mobile={lead.party.mobile} size="lg" />
      {proposal ? (
        <>
          {canLog && (
            <Button variant="secondary" size="lg" className="shrink-0 px-3.5 md:ml-auto" onClick={() => onAction('log')} aria-label="Log activity">
              <NotebookPen className="size-4" /> <span className="hidden sm:inline">Log</span>
            </Button>
          )}
          {proposal.resumeTo ? (
            <ButtonLink to={proposal.resumeTo} state={{ returnTo: location.pathname + location.search }} size="lg" aria-label="Continue proposal" className={`min-w-0 flex-1 px-3 md:flex-none md:px-5 ${canLog ? '' : 'md:ml-auto'}`}>
              <FilePen className="size-4 shrink-0" /> <span className="truncate sm:hidden">Continue</span>
              <span className="hidden truncate sm:inline">Continue proposal</span>
            </ButtonLink>
          ) : (
            <Button size="lg" className={`min-w-0 flex-1 px-3 md:flex-none md:px-5 ${canLog ? '' : 'md:ml-auto'}`} onClick={() => onAction('startProposal')} aria-label="Start proposal">
              <FilePlus2 className="size-4 shrink-0" /> <span className="truncate sm:hidden">Proposal</span>
              <span className="hidden truncate sm:inline">Start proposal</span>
            </Button>
          )}
        </>
      ) : (
        canLog && (
          <Button size="lg" className="flex-1 md:ml-auto md:flex-none" onClick={() => onAction('log')}>
            <NotebookPen className="size-4" /> Log activity
          </Button>
        )
      )}
      {more.length > 0 && (
        <Menu>
          <MenuButton className={`grid size-12 shrink-0 place-items-center rounded-lg border border-line hover:bg-rail ${!proposal && !canLog ? 'ml-auto' : ''}`} aria-label="More actions">
            <Ellipsis className="size-5" />
          </MenuButton>
          <MenuItems anchor={{ to: 'top end', gap: 8 }} className="z-50 w-60 rounded-xl border border-line bg-canvas py-1 shadow-xl outline-none">
            {more.map(([action, label]) => (
              <MenuItem key={action}>
                <button
                  type="button"
                  onClick={() => onAction(action)}
                  className={`block w-full px-4 py-3 text-left text-[15px] data-focus:bg-rail ${action === 'lose' ? 'text-danger' : ''}`}
                >
                  {label}
                </button>
              </MenuItem>
            ))}
          </MenuItems>
        </Menu>
      )}
    </div>
  );
}
