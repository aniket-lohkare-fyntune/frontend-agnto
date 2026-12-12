import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { BadgeCheck, ClipboardPlus, Ellipsis, Pencil, Undo2 } from 'lucide-react';
import { Button, ButtonLink } from '../../../ui/Button';
import { isOutstanding } from '../outcome';
import type { CaseDetail } from '../types';

export type SheetDialog = 'return' | 'reject' | 'withdraw' | 'nstp' | 'issue' | 'addRequirement';

interface Item {
  key: SheetDialog;
  label: string;
  danger?: boolean;
}

/**
 * The case's next moves, only those in `allowedActions` (S6.2): one primary button, the common secondary ones
 * beside it, and the closing ones (reject, withdraw) under "More". Sits in the sheet's pinned footer, so it stays
 * on screen on phones.
 */
export function CaseActionBar({ detail, onAction, returnTo }: { detail: CaseDetail; onAction: (d: SheetDialog) => void; returnTo: string }) {
  const can = new Set(detail.allowedActions ?? []);
  const outstanding = (detail.requirements ?? []).filter(isOutstanding).length;
  const draft = detail.stage === 'PROPOSAL_IN_PROGRESS';

  const more: Item[] = [];
  if (can.has('REJECT')) more.push({ key: 'reject', label: 'Reject proposal', danger: true });
  if (can.has('WITHDRAW')) more.push({ key: 'withdraw', label: 'Withdraw proposal', danger: true });

  const primary = can.has('ISSUE') ? (
    <Button size="lg" className="flex-1 md:flex-none" onClick={() => onAction('issue')}>
      <BadgeCheck className="size-4" /> Issue policy
    </Button>
  ) : draft && can.has('EDIT') ? (
    <ButtonLink to={`/cases/${detail.id}`} replace state={{ returnTo }} size="lg" className="flex-1 md:flex-none">
      <Pencil className="size-4" /> {detail.lastReturn ? 'Fix and resubmit' : 'Continue proposal'}
    </ButtonLink>
  ) : null;

  const secondary = (
    <>
      {can.has('MARK_NSTP') && (
        <Button variant="secondary" size="lg" className="flex-1 md:flex-none" onClick={() => onAction('nstp')}>
          <ClipboardPlus className="size-4" /> Mark NSTP
        </Button>
      )}
      {can.has('MANAGE_REQUIREMENTS') && (
        <Button variant={primary ? 'secondary' : 'primary'} size="lg" className="flex-1 md:flex-none" onClick={() => onAction('addRequirement')}>
          <ClipboardPlus className="size-4" /> Add requirement
        </Button>
      )}
      {can.has('RETURN') && (
        <Button variant="secondary" size="lg" className="flex-1 md:flex-none" onClick={() => onAction('return')}>
          <Undo2 className="size-4" /> Return
        </Button>
      )}
    </>
  );

  if (!primary && !more.length && !can.has('MARK_NSTP') && !can.has('MANAGE_REQUIREMENTS') && !can.has('RETURN')) return null;

  return (
    <div className="flex flex-col gap-2">
      {detail.stage === 'UNDER_REVIEW' && !can.has('ISSUE') && can.has('MANAGE_REQUIREMENTS') && outstanding > 0 && (
        <p className="text-[13px] text-muted">
          Issue opens once {outstanding === 1 ? 'the outstanding requirement is' : `all ${outstanding} outstanding requirements are`} closed or waived.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {primary}
        {secondary}
        {more.length > 0 && (
          <Menu>
            <MenuButton className="grid size-12 shrink-0 place-items-center rounded-lg border border-line hover:bg-rail md:ml-auto" aria-label="More actions">
              <Ellipsis className="size-5" />
            </MenuButton>
            <MenuItems anchor={{ to: 'top end', gap: 8 }} className="z-50 w-56 rounded-xl border border-line bg-canvas py-1 shadow-xl outline-none">
              {more.map((m) => (
                <MenuItem key={m.key}>
                  <button type="button" onClick={() => onAction(m.key)} className={`block min-h-11 w-full px-4 py-3 text-left text-[15px] data-focus:bg-rail ${m.danger ? 'text-danger' : ''}`}>
                    {m.label}
                  </button>
                </MenuItem>
              ))}
            </MenuItems>
          </Menu>
        )}
      </div>
    </div>
  );
}
