import { X } from 'lucide-react';
import { LOB, PRIORITY } from '../../lib/enums';
import type { LeadFilters } from './types';

/** Removable chips for each applied filter, as in brocore's "Lead Status: Created ×". */
export function ActiveFilters({ filters, onRemove, onClear }: { filters: LeadFilters; onRemove: (key: keyof LeadFilters) => void; onClear: () => void }) {
  const chips: [keyof LeadFilters, string, string][] = [];
  if (filters.lob) chips.push(['lob', 'LOB', LOB[filters.lob]]);
  if (filters.priority) chips.push(['priority', 'Priority', PRIORITY[filters.priority]]);
  if (filters.followUpDueBy) chips.push(['followUpDueBy', 'Follow-up', 'due today']);
  if (!chips.length) return null;

  return (
    <ul className="flex flex-wrap items-center gap-2">
      {chips.map(([key, label, value]) => (
        <li key={key}>
          <button type="button" onClick={() => onRemove(key)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-soft px-3 text-sm" aria-label={`Remove ${label} filter`}>
            <span className="text-brand">{label}:</span> {value}
            <X className="size-3.5 text-danger" />
          </button>
        </li>
      ))}
      {chips.length > 0 && (
        <li>
          <button type="button" onClick={onClear} className="h-8 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft">
            Clear all
          </button>
        </li>
      )}
    </ul>
  );
}
