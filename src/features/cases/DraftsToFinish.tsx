import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { Alert } from '../../ui/Alert';
import { useMyCases } from './api';
import { CaseCard, useDraftProgress } from './CaseCard';

const SHOWN = 6;

/** Today's "Drafts to finish": the agent's proposals still in progress, newest first, each resuming the form. */
export function DraftsToFinish() {
  const { can } = useAuth();
  const enabled = can(PERMS.caseRead);
  const all = useMyCases('PROPOSAL_IN_PROGRESS', enabled);
  // Returned proposals have their own card ("Returned to you").
  const drafts = { ...all, data: all.data?.filter((c) => !c.lastReturn) };
  const shown = drafts.data?.slice(0, SHOWN);
  const left = useDraftProgress(shown);
  if (!enabled || drafts.isLoading || (!drafts.error && !shown?.length)) return null;
  return (
    <section aria-labelledby="drafts-to-finish">
      <h2 id="drafts-to-finish" className="mb-3 flex items-baseline gap-2 text-lg font-medium">
        Drafts to finish <span className="text-sm font-normal text-muted">{drafts.data?.length}</span>
      </h2>
      {drafts.error ? (
        <Alert>{problemMessage(drafts.error)}</Alert>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown!.map((c) => (
            <CaseCard key={c.id} summary={c} left={left.get(c.id)} showCustomer />
          ))}
        </ul>
      )}
    </section>
  );
}
