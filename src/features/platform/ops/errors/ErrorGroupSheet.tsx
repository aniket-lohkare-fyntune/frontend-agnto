import { problemMessage } from '../../../../lib/api';
import { dateTime } from '../../../../lib/format';
import { Alert } from '../../../../ui/Alert';
import { Button } from '../../../../ui/Button';
import { Facts } from '../../../../ui/Facts';
import { Sheet } from '../../../../ui/Sheet';
import { PageSpinner } from '../../../../ui/Spinner';
import { shortClass, useErrorGroup, type ErrorPeriod } from './api';
import { OccurrenceCard } from './OccurrenceCard';

const PERIOD_TEXT: Record<ErrorPeriod, string> = { '24h': 'last 24 hours', '7d': 'last 7 days', '30d': 'last 30 days' };

/** An error group: what it is, how often and where, then its occurrences newest first. */
export function ErrorGroupSheet({ fingerprint, period, tenantId, onClose }: {
  fingerprint: string | undefined; period: ErrorPeriod; tenantId?: string; onClose: () => void;
}) {
  const detail = useErrorGroup(fingerprint, period, tenantId);
  const group = detail.data?.pages[0]?.group;
  const occurrences = detail.data?.pages.flatMap((p) => p.occurrences) ?? [];
  return (
    <Sheet open={!!fingerprint} onClose={onClose} title={group ? group.code : 'Error'} wide>
      {detail.isLoading ? (
        <PageSpinner />
      ) : detail.error ? (
        <Alert>{problemMessage(detail.error)}</Alert>
      ) : group && (
        <div className="space-y-5">
          <p className="break-all font-mono text-sm">{group.method} {group.route ?? '(no route matched)'}</p>
          <Facts rows={[
            ['Status', group.status],
            ['Exception', shortClass(group.exceptionClass)],
            [`Count (${PERIOD_TEXT[period]})`, group.count],
            ['Tenants', group.tenantCount],
            ['First seen', dateTime(group.firstSeen)],
            ['Last seen', dateTime(group.lastSeen)],
          ]} />
          <section aria-label="Occurrences" className="space-y-3">
            <h3 className="font-semibold">Occurrences</h3>
            {occurrences.map((o, i) => <OccurrenceCard key={o.id} occurrence={o} open={i === 0} />)}
            {detail.hasNextPage && (
              <div className="flex justify-center">
                <Button variant="secondary" onClick={() => detail.fetchNextPage()} loading={detail.isFetchingNextPage}>Show more</Button>
              </div>
            )}
          </section>
        </div>
      )}
    </Sheet>
  );
}
