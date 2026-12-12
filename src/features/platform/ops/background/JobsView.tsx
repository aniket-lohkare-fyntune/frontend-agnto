import { CircleCheck, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../../../lib/api';
import { dateTime } from '../../../../lib/format';
import { Alert } from '../../../../ui/Alert';
import { Button, buttonClass } from '../../../../ui/Button';
import { EmptyState } from '../../../../ui/EmptyState';
import { Facts } from '../../../../ui/Facts';
import { Sheet } from '../../../../ui/Sheet';
import { PageSpinner } from '../../../../ui/Spinner';
import { useFailedJobs, useJobSummary, type FailedJob } from './api';

/** Failed JobRunr jobs; everything else lives on JobRunr's own dashboard. */
export function JobsView() {
  const summary = useJobSummary();
  const failed = useFailedJobs(true);
  const [selected, setSelected] = useState<FailedJob>();
  const s = summary.data;
  const jobs = failed.data?.pages.flatMap((p) => p.content) ?? [];
  const total = failed.data?.pages[0]?.totalElements;

  return (
    <div className="flex flex-col gap-4">
      {summary.error && <Alert>{problemMessage(summary.error)}</Alert>}
      {s && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">
            {s.enqueued} enqueued · {s.processing} processing · {s.scheduled} scheduled · {s.succeeded} succeeded ({s.allTimeSucceeded} all time)
            · {s.recurringJobs} recurring · {s.backgroundJobServers} {s.backgroundJobServers === 1 ? 'server' : 'servers'}
          </p>
          {s.dashboardUrl && (
            <a href={s.dashboardUrl} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'md', 'shrink-0')}>
              JobRunr dashboard <ExternalLink className="size-4" />
            </a>
          )}
        </div>
      )}
      {s && s.backgroundJobServers === 0 && <Alert>No background job server is running: queued jobs will not run.</Alert>}

      <h3 className="font-semibold">Failed jobs{total != null ? ` · ${total}` : ''}</h3>
      {failed.isLoading ? (
        <PageSpinner />
      ) : failed.error ? (
        <Alert>{problemMessage(failed.error)}</Alert>
      ) : jobs.length === 0 ? (
        <EmptyState icon={CircleCheck} title="No failed jobs">JobRunr has no job in the failed state.</EmptyState>
      ) : (
        <>
          <ul aria-label="Failed jobs" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas">
            {jobs.map((job) => (
              <li key={job.id}>
                <button type="button" onClick={() => setSelected(job)} className="flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-rail/60">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{job.name}</span>
                    <span className="block truncate text-sm text-danger">{job.exceptionMessage ?? job.exceptionType ?? 'No message'}</span>
                    <span className="block truncate text-sm text-muted">{job.failures} {job.failures === 1 ? 'failure' : 'failures'}{job.recurringJobId ? ` · ${job.recurringJobId}` : ''}</span>
                  </span>
                  <span className="shrink-0 text-[13px] text-muted">{dateTime(job.failedAt)}</span>
                </button>
              </li>
            ))}
          </ul>
          {failed.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => failed.fetchNextPage()} loading={failed.isFetchingNextPage}>Show more</Button>
            </div>
          )}
        </>
      )}

      {selected && (
        <Sheet open onClose={() => setSelected(undefined)} title={selected.name} wide>
          <div className="flex flex-col gap-5">
            <Facts rows={[
              ['Failed', dateTime(selected.failedAt)],
              ['Created', dateTime(selected.createdAt)],
              ['Failures', selected.failures],
              ['Recurring job', selected.recurringJobId],
              ['Exception', selected.exceptionType],
              ['Job ID', <span className="break-all font-mono text-[13px]">{selected.id}</span>],
            ]} />
            <div>
              <h3 className="mb-1 text-[13px] text-muted">Method</h3>
              <p className="break-all font-mono text-[13px]">{selected.signature}</p>
            </div>
            {selected.exceptionMessage && (
              <div>
                <h3 className="mb-1 text-[13px] text-muted">Message</h3>
                <p className="whitespace-pre-wrap break-words text-sm">{selected.exceptionMessage}</p>
              </div>
            )}
            {selected.stackTrace && (
              <details className="rounded-xl border border-line">
                <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Stack trace</summary>
                <pre className="max-h-[28rem] overflow-auto border-t border-line bg-rail p-3 font-mono text-[12px] leading-5">{selected.stackTrace}</pre>
              </details>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}
