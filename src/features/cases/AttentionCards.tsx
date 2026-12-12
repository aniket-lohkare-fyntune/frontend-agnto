import { ChevronRight, ClipboardList } from 'lucide-react';
import { Link } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { Alert } from '../../ui/Alert';
import { useCaseAttention } from './api';
import { CaseCard } from './CaseCard';
import { DueText, PendingChip } from './queue/QueueBits';

const SHOWN = 6;

function useAttention() {
  const { can } = useAuth();
  const enabled = can(PERMS.caseRead);
  return { enabled, query: useCaseAttention(enabled) };
}

/** Today: requirements due today or overdue on my cases, pending with the customer or with us (S6.4). */
export function RequirementsDue() {
  const { enabled, query } = useAttention();
  const bucket = query.data?.requirementsDue;
  if (!enabled || query.isLoading || (!query.error && !bucket?.count)) return null;
  return (
    <section aria-labelledby="requirements-due">
      <h2 id="requirements-due" className="mb-3 flex items-baseline gap-2 text-lg font-medium text-danger">
        Requirements due <span className="text-sm font-normal text-muted">{bucket?.count}</span>
      </h2>
      {query.error ? (
        <Alert>{problemMessage(query.error)}</Alert>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {bucket!.items.slice(0, SHOWN).map((r) => (
            <li key={r.requirementId}>
              <Link
                to={`/proposals/${r.caseId}`}
                className="flex min-h-16 items-center gap-3 rounded-xl border border-line bg-canvas p-4 hover:border-brand/50 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-warn-soft text-warn" aria-hidden>
                  <ClipboardList className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.kindLabel ?? r.kind}</p>
                  <p className="truncate text-sm text-muted">
                    {r.proposerName ? `${r.proposerName} · ` : ''}
                    <span className="tabular-nums">{r.caseReference}</span>
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px]">
                    <PendingChip who={r.pendingWith} />
                    <DueText on={r.dueOn} />
                  </div>
                </div>
                <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {bucket && bucket.count > SHOWN && (
        <Link to="/proposals?view=review" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline">
          See all {bucket.count} in Proposals
        </Link>
      )}
    </section>
  );
}

/** Today: proposals operations sent back to me to fix (S6.3). */
export function ReturnedToYou() {
  const { enabled, query } = useAttention();
  const bucket = query.data?.returned;
  if (!enabled || query.isLoading || (!query.error && !bucket?.count)) return null;
  return (
    <section aria-labelledby="returned-to-you">
      <h2 id="returned-to-you" className="mb-3 flex items-baseline gap-2 text-lg font-medium text-danger">
        Returned to you <span className="text-sm font-normal text-muted">{bucket?.count}</span>
      </h2>
      {query.error ? (
        <Alert>{problemMessage(query.error)}</Alert>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {bucket!.items.slice(0, SHOWN).map((c) => (
            <CaseCard key={c.id} summary={c} showCustomer />
          ))}
        </ul>
      )}
    </section>
  );
}
