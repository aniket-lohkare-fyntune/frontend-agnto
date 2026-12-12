import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { LOB } from '../../../lib/enums';
import type { CaseInStageSort, CaseSummary } from '../types';
import { AgeChip, DueText, PendingChip, StageChip } from './QueueBits';
import { productText } from '../ProductName';

interface Props {
  cases: CaseSummary[];
  /** The case open in the sheet, highlighted. */
  openId?: string;
  onOpen: (id: string) => void;
  inStageSort?: CaseInStageSort;
  onInStageSort: (direction?: CaseInStageSort) => void;
}

const HEADERS = ['Proposal', 'Proposer', 'Insurer · product', 'Stage', 'Pending with', 'Next due', 'In stage', 'Owner', 'Ops'];

/**
 * Desktop queue: one row per case, ↑/↓ move between rows, Enter (or a click) opens the case sheet. The rows are a
 * roving tab stop, so Tab leaves the table in one step.
 */
export function CaseQueueTable({ cases, openId, onOpen, inStageSort, onInStageSort }: Props) {
  const [active, setActive] = useState(0);
  const rows = useRef<(HTMLTableRowElement | null)[]>([]);
  const InStageSortIcon = inStageSort === 'asc' ? ArrowUp : inStageSort === 'desc' ? ArrowDown : ArrowUpDown;

  useEffect(() => {
    if (active >= cases.length) setActive(Math.max(0, cases.length - 1));
  }, [cases.length, active]);

  const move = (to: number) => {
    const i = Math.max(0, Math.min(cases.length - 1, to));
    setActive(i);
    rows.current[i]?.focus();
  };

  const onKey = (e: KeyboardEvent, i: number, id: string) => {
    if (e.key === 'ArrowDown' || e.key === 'j') move(i + 1);
    else if (e.key === 'ArrowUp' || e.key === 'k') move(i - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(cases.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') onOpen(id);
    else return;
    e.preventDefault();
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[15px]" aria-describedby="queue-keys">
        <caption id="queue-keys" className="sr-only">
          Proposals. Use the up and down arrows to move between rows and Enter to open one.
        </caption>
        <thead className="bg-rail text-sm text-muted">
          <tr>
            {HEADERS.map((h) => h === 'In stage' ? (
              <th key={h} scope="col" aria-sort={inStageSort === 'asc' ? 'ascending' : inStageSort === 'desc' ? 'descending' : 'none'} className="whitespace-nowrap px-3 py-3 font-medium first:rounded-l-lg last:rounded-r-lg">
                <button
                  type="button"
                  onClick={() => onInStageSort(inStageSort === 'asc' ? 'desc' : inStageSort === 'desc' ? undefined : 'asc')}
                  aria-label={`In stage, ${inStageSort === 'asc' ? 'sort descending' : inStageSort === 'desc' ? 'clear sort' : 'sort ascending'}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  In stage <InStageSortIcon className={`size-4 ${inStageSort ? 'text-brand' : ''}`} aria-hidden />
                </button>
              </th>
            ) : (
              <th key={h} scope="col" className="whitespace-nowrap px-3 py-3 font-medium first:rounded-l-lg last:rounded-r-lg">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cases.map((c, i) => (
            <tr
              key={c.id}
              ref={(el) => {
                rows.current[i] = el;
              }}
              tabIndex={i === active ? 0 : -1}
              aria-selected={c.id === openId}
              onClick={() => {
                setActive(i);
                onOpen(c.id);
              }}
              onFocus={() => setActive(i)}
              onKeyDown={(e) => onKey(e, i, c.id)}
              className={`cursor-pointer border-b border-line outline-none hover:bg-brand-soft/40 focus-visible:bg-brand-soft/60 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset ${c.id === openId ? 'bg-brand-soft/50' : ''}`}
            >
              <td className="whitespace-nowrap px-3 py-3 font-semibold tabular-nums text-brand">{c.caseReference}</td>
              <td className="max-w-48 truncate px-3 py-3 font-medium">{c.proposerName ?? '—'}</td>
              <td className="max-w-64 px-3 py-3">
                <p className="truncate">{c.insurerName}</p>
                <p className="truncate text-[13px] text-muted">{[LOB[c.lob], [productText(c.productName, c.productNameInCatalogue), c.variantName].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</p>
              </td>
              <td className="px-3 py-3">
                <StageChip stage={c.stage} />
              </td>
              <td className="px-3 py-3">
                {c.pendingWith?.length ? (
                  <span className="flex flex-wrap gap-1">
                    {c.pendingWith.map((p) => (
                      <PendingChip key={p} who={p} />
                    ))}
                  </span>
                ) : c.stage === 'PROPOSAL_SUBMITTED' ? (
                  <span className="text-sm text-muted">Our team</span>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </td>
              <td className="px-3 py-3 text-sm">
                <DueText on={c.nextRequirementDueOn} />
              </td>
              <td className="px-3 py-3">
                <AgeChip days={c.daysInStage} stage={c.stage} />
              </td>
              <td className="max-w-36 truncate px-3 py-3 text-sm">{c.ownerName ?? '—'}</td>
              <td className="max-w-36 truncate px-3 py-3 text-sm">{c.opsUserName ?? <span className="text-muted">Unassigned</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
