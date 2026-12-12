import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { FieldValues, UseFormSetError } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { applyProblem } from '../../lib/problem';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { EmptyState } from '../../ui/EmptyState';
import { PageSpinner } from '../../ui/Spinner';

interface MasterListProps<T extends { id: string; status: string }> {
  query: { data?: T[]; isLoading: boolean; error: unknown };
  empty: { icon: LucideIcon; title: string; body: string };
  title: (item: T) => ReactNode;
  detail?: (item: T) => ReactNode;
  trailing?: (item: T) => ReactNode;
  onOpen?: (item: T) => void;
}

/** A list of one master's values; inactive ones stay visible but muted, because old leads still show them. */
export function MasterList<T extends { id: string; status: string }>({ query, empty, title, detail, trailing, onOpen }: MasterListProps<T>) {
  if (query.isLoading) return <PageSpinner />;
  if (query.error) return <Alert>{problemMessage(query.error)}</Alert>;
  const items = query.data ?? [];
  if (!items.length) {
    return (
      <EmptyState icon={empty.icon} title={empty.title}>
        {empty.body}
      </EmptyState>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => {
        const inactive = item.status === 'INACTIVE';
        return (
          <li key={item.id}>
            <button type="button" disabled={!onOpen} onClick={() => onOpen?.(item)} className="flex w-full items-center gap-3 py-3 text-left enabled:hover:bg-rail/60 md:px-2">
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-semibold ${inactive ? 'text-muted' : ''}`}>{title(item)}</span>
                {detail && <span className="block text-sm text-muted">{detail(item)}</span>}
              </span>
              {trailing?.(item)}
              {inactive && <Badge>Inactive</Badge>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Shows a failed save: a stale version closes the form (the list reloads with the newer values),
 * anything else stays in the form as field errors or a banner.
 */
export function saveFailed<T extends FieldValues>(
  e: unknown,
  { setError, setBanner, onClose, toast }: { setError: UseFormSetError<T>; setBanner: (m: string) => void; onClose: () => void; toast: (m: string, tone?: 'success' | 'error') => void },
) {
  if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') {
    toast('Someone else changed this first. Their version is loaded; edit it again.', 'error');
    onClose();
    return;
  }
  // Other conflicts (a name already in use, ...) carry their own explanation.
  if (e instanceof ApiProblem && e.isConflict && !e.errors.length) {
    setBanner(e.message);
    return;
  }
  setBanner(applyProblem(e, setError));
}
