import type { ReactNode } from 'react';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import type { Lob } from '../../lib/enums';
import { useDebounced } from '../../lib/useDebounced';
import { useSimilarProducts, type SimilarProduct } from './api';

/** Similar products of the insurer and LOB for a name being typed (debounced; nothing under 3 characters). */
export function useSimilarFor(insurerId: string | undefined, lob: Lob | undefined, name: string) {
  const typed = useDebounced(name.trim());
  const query = useSimilarProducts(insurerId, lob, typed);
  const items = typed.length >= 3 ? (query.data ?? []) : [];
  return { items, loading: query.isFetching && typed.length >= 3, typed };
}

export const scoreText = (s: SimilarProduct) => `${Math.round(s.score * 100)}% match`;

/** One similar product: its name, what matched (an alias or the name) and the score; `action` is e.g. a Link button. */
export function SimilarRow({ item, action }: { item: SimilarProduct; action?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium">
          {item.name} {item.status === 'WITHDRAWN' && <Badge>Withdrawn</Badge>}
        </span>
        <span className="block break-words text-[13px] text-muted">
          {item.alias ? `Matched its alias “${item.matchedText}”` : 'Matched its name'} · {scoreText(item)}
        </span>
      </span>
      {action}
    </li>
  );
}

/** "Did you mean …?" while adding a product: a warning only, the name can still be used. */
export function DidYouMean({ items }: { items: SimilarProduct[] }) {
  if (items.length === 0) return null;
  return (
    <Alert tone="info">
      <p className="font-medium">Did you mean {items.length === 1 ? 'this existing product?' : 'one of these?'}</p>
      <ul className="mt-1 divide-y divide-brand/15">
        {items.map((s) => (
          <SimilarRow key={s.productId} item={s} />
        ))}
      </ul>
      <p className="mt-1 text-[13px]">A duplicate splits one product across two names. Continue only if this really is another product.</p>
    </Alert>
  );
}
