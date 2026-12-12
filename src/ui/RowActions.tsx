import { Dialog, DialogPanel, DialogTitle, Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Ellipsis, type LucideIcon } from 'lucide-react';
import { useState, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react';
import { useIsDesktop } from './useIsDesktop';

export interface RowAction {
  key: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  /** Destructive (deactivate, suspend, delete): listed last, in red. The caller confirms it. */
  danger?: boolean;
  /** Not offered here (no permission, wrong state); dropped from the list. */
  hidden?: boolean;
}

const trigger = 'grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-rail hover:text-ink data-open:bg-rail';
const stop = (e: SyntheticEvent) => e.stopPropagation();
// Rows open on Enter/Space and move on arrows; Escape must still reach the menu's window listener.
const stopRowKeys = (e: KeyboardEvent) => ['Enter', ' ', 'ArrowUp', 'ArrowDown'].includes(e.key) && e.stopPropagation();

/** React events bubble through portals, so the open menu or sheet would otherwise also open the row under it. */
function Isolate({ children }: { children: ReactNode }) {
  return (
    <span onClick={stop} onKeyDown={stopRowKeys} className="contents">
      {children}
    </span>
  );
}

/**
 * The quick actions of one list row or card behind a single "⋯": an anchored menu from `md` up, a bottom action
 * sheet on phones. Opening the record stays the row's own tap; renders nothing when no action is left.
 */
export function RowActions({ actions, label }: { actions: RowAction[]; label: string }) {
  const isDesktop = useIsDesktop();
  const [sheet, setSheet] = useState(false);
  const shown = actions.filter((a) => !a.hidden);
  const items = [...shown.filter((a) => !a.danger), ...shown.filter((a) => a.danger)];
  if (!items.length) return null;
  const firstDanger = items.findIndex((a) => a.danger);
  const divider = (i: number) => i > 0 && i === firstDanger;

  if (!isDesktop)
    return (
      <Isolate>
        <button type="button" onClick={() => setSheet(true)} aria-label={`Actions for ${label}`} className={trigger}>
          <Ellipsis className="size-5" />
        </button>
        <Dialog open={sheet} onClose={() => setSheet(false)} className="relative z-50">
          <div className="fixed inset-0 bg-ink/40" aria-hidden />
          <div className="fixed inset-0 flex items-end">
            <DialogPanel className="w-full rounded-t-2xl bg-canvas px-2 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] shadow-2xl">
              <DialogTitle className="truncate px-3 pb-2 text-sm font-medium text-muted">{label}</DialogTitle>
              <ul>
                {items.map((a, i) => (
                  <li key={a.key} className={divider(i) ? 'mt-1 border-t border-line pt-1' : ''}>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(false);
                        a.onSelect();
                      }}
                      className={`flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] hover:bg-rail ${a.danger ? 'text-danger' : ''}`}
                    >
                      <a.icon className="size-5 shrink-0" aria-hidden /> {a.label}
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => setSheet(false)} className="mt-2 min-h-12 w-full rounded-lg border border-line text-[15px] font-semibold hover:bg-rail">
                Cancel
              </button>
            </DialogPanel>
          </div>
        </Dialog>
      </Isolate>
    );

  return (
    <Isolate>
      <Menu>
        <MenuButton aria-label={`Actions for ${label}`} className={trigger}>
          <Ellipsis className="size-5" />
        </MenuButton>
        <MenuItems anchor={{ to: 'bottom end', gap: 4 }} className="z-50 w-60 rounded-xl border border-line bg-canvas py-1 shadow-xl outline-none">
          {items.map((a, i) => (
            <MenuItem key={a.key}>
              <button
                type="button"
                onClick={a.onSelect}
                className={`flex min-h-11 w-full items-center gap-3 px-4 text-left text-[15px] data-focus:bg-rail ${a.danger ? 'text-danger' : ''} ${divider(i) ? 'mt-1 border-t border-line' : ''}`}
              >
                <a.icon className="size-4 shrink-0" aria-hidden /> {a.label}
              </button>
            </MenuItem>
          ))}
        </MenuItems>
      </Menu>
    </Isolate>
  );
}
