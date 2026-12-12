import { Undo2 } from 'lucide-react';
import { dateTime } from '../../lib/format';
import type { CaseReturn } from './types';

/** "Returned for correction: <reason>" with the note from operations, at the top of a returned proposal. */
export function ReturnBanner({ lastReturn }: { lastReturn: CaseReturn }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl border border-danger/20 bg-danger-soft px-4 py-3 text-danger">
      <Undo2 className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0 text-sm">
        <p>
          <span className="font-semibold">Returned for correction:</span> {lastReturn.reasonLabel ?? lastReturn.reasonCode}
        </p>
        {lastReturn.note && <p className="mt-1 whitespace-pre-line text-ink">“{lastReturn.note}”</p>}
        <p className="mt-1 text-[13px] opacity-80">{dateTime(lastReturn.returnedAt)} · fix it, then submit again.</p>
      </div>
    </div>
  );
}
