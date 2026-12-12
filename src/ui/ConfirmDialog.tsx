import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import type { ReactNode } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children?: ReactNode;
  /** The buttons, last one = the main action. */
  actions: ReactNode;
  onClose: () => void;
}

/** A small centred dialog (bottom sheet on phones) asking one question, e.g. "Delete this draft?". */
export function ConfirmDialog({ open, title, children, actions, onClose }: ConfirmDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-ink/40" aria-hidden />
      <div className="fixed inset-0 flex items-end justify-center p-0 md:items-center md:p-4">
        <DialogPanel className="flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-canvas shadow-2xl md:max-w-lg md:rounded-2xl">
          <div className="min-h-0 overflow-y-auto px-5 pt-5">
            <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
            {children && <div className="mt-2 text-[15px] text-muted">{children}</div>}
          </div>
          {/* Outside the scrolling part, so the buttons stay in view on a long dialog. */}
          <div className="flex flex-col-reverse gap-2 px-5 pt-4 pb-[max(env(safe-area-inset-bottom),1.25rem)] sm:flex-row sm:justify-end md:pb-5">{actions}</div>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
