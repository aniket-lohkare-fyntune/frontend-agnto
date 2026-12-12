import { Dialog, DialogBackdrop, DialogPanel, DialogTitle, Transition } from '@headlessui/react';
import { ArrowLeft, X } from 'lucide-react';
import { useContext, type ReactNode } from 'react';
import { SidebarInsetContext } from './SidebarInsetContext';

export type SheetWidth = boolean | 'xl' | 'workspace';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Use `true` for two-column forms, `xl` for near-full width, or `workspace` to align with the sidebar. */
  wide?: SheetWidth;
  narrow?: boolean;
  closeButton?: boolean;
  /** Keep detail content mounted when an action drawer replaces it. */
  keepMounted?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}

/** Full-screen on phones, right-hand slide-over from md up — the pattern brocore already uses for leads. */
export function Sheet({ open, onClose, title, wide, narrow, closeButton, keepMounted, footer, children }: SheetProps) {
  const sidebarInset = useContext(SidebarInsetContext);
  const workspaceInset = sidebarInset === 'collapsed' ? 'md:left-20' : sidebarInset === 'expanded' ? 'md:left-20 lg:left-60' : '';
  const maxWidth = wide === 'workspace' ? '' : wide === 'xl' ? 'md:max-w-[min(100rem,96vw)]' : wide ? 'md:max-w-4xl' : narrow ? 'md:max-w-md' : 'md:max-w-2xl';
  return (
    <Transition show={keepMounted || open} appear>
      <Dialog
        open={keepMounted ? open : undefined}
        onClose={onClose}
        static={keepMounted}
        className={keepMounted && !open ? 'hidden' : 'relative z-40'}
      >
        <DialogBackdrop
          transition={!keepMounted}
          className="fixed inset-0 bg-ink/40 transition-opacity duration-300 ease-out data-closed:opacity-0 motion-reduce:transition-none"
        />
        <div className={`fixed inset-0 flex justify-end ${wide === 'workspace' ? workspaceInset : ''}`}>
          <DialogPanel
            transition={!keepMounted}
            className={`flex h-dvh w-full flex-col bg-canvas shadow-2xl transition-transform duration-300 ease-out data-closed:translate-x-full motion-reduce:transition-none ${maxWidth}`}
          >
            <header className="border-b border-line px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 md:px-6 md:pt-5">
              <div className="flex items-start justify-between">
                <button type="button" onClick={onClose} className="-ml-1 flex items-center gap-2 rounded px-1 py-1 text-sm text-ink hover:text-brand">
                  <ArrowLeft className="size-4" /> Back
                </button>
                {closeButton && (
                  <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 rounded-lg p-2 text-muted hover:bg-rail hover:text-ink">
                    <X className="size-5" />
                  </button>
                )}
              </div>
              <DialogTitle className={`mt-2 text-xl ${closeButton ? 'font-bold md:text-3xl' : 'font-semibold md:text-2xl'}`}>{title}</DialogTitle>
            </header>
            <div className="flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-5">{children}</div>
            {footer && <footer className="border-t border-line px-4 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] md:px-6">{footer}</footer>}
          </DialogPanel>
        </div>
      </Dialog>
    </Transition>
  );
}
