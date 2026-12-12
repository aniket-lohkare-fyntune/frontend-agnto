import { useQueries } from '@tanstack/react-query';
import { api, problemMessage } from '../../lib/api';
import { Alert } from '../../ui/Alert';
import { Avatar } from '../../ui/Avatar';
import { Button, ButtonLink } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Spinner } from '../../ui/Spinner';
import type { PartyDetail } from '../leads/types';

/**
 * The customers suspected to be duplicates of the opened one. Each record links to its own Customer 360 so
 * the reviewer can compare details before merging. Duplicates outside the caller's visibility are not listed.
 */
export function PossibleDuplicatesSheet({ customer, onClose }: { customer: PartyDetail; onClose: () => void }) {
  const ids = customer.possibleDuplicateIds ?? [];
  const queries = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['parties', id],
      queryFn: () => api<PartyDetail>(`/parties/${id}`),
    })),
  });
  return (
    <Sheet open onClose={onClose} title={`Possible duplicates of ${customer.displayName}`}>
      {ids.length ? (
        <>
          <p className="mb-4 text-sm text-muted">These customers may be the same as {customer.displayName}. Open each record to compare before deciding whether to merge.</p>
          <ul className="flex flex-col gap-3">
            {queries.map((query, index) => {
              const party = query.data;
              return (
                <li key={ids[index]} className="flex items-center gap-3 rounded-xl border border-line p-3">
                  {query.isLoading ? (
                    <Spinner />
                  ) : query.error || !party ? (
                    <div className="min-w-0 flex-1">
                      <Alert>{problemMessage(query.error)} <Button variant="secondary" onClick={() => query.refetch()}>Try again</Button></Alert>
                    </div>
                  ) : (
                    <>
                      <Avatar name={party.displayName} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold">{party.displayName}</p>
                        <p className="break-words text-sm text-muted">
                          {party.type === 'PERSON' ? 'Individual' : 'Company'} · {party.mobile ?? party.email ?? 'No contact details'}
                        </p>
                      </div>
                      <ButtonLink variant="secondary" to={`/customers/${party.id}`}>Open customer</ButtonLink>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted">A possible duplicate of {customer.displayName} exists, but it isn't visible to you. Ask an admin to review it.</p>
      )}
    </Sheet>
  );
}
