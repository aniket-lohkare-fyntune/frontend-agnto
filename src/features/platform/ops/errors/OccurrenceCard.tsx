import { dateTime } from '../../../../lib/format';
import { Badge } from '../../../../ui/Badge';
import { RefTag } from '../../../../ui/RefText';
import { shortClass, type ErrorOccurrence } from './api';

/** One captured error: when, who (tenant, user id), the scrubbed message and the top stack frames. */
export function OccurrenceCard({ occurrence: o, open }: { occurrence: ErrorOccurrence; open?: boolean }) {
  return (
    <article className="rounded-xl border border-line bg-canvas p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-medium">{dateTime(o.occurredAt)}</span>
        {o.ref && <RefTag value={o.ref} />}
        <Badge tone={o.status >= 500 ? 'danger' : 'warn'}>{o.status}</Badge>
      </div>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        <Line label="Tenant" value={o.tenantName ? `${o.tenantName} (${o.tenantCode})` : 'No tenant'} />
        <Line label="User" value={o.userId ?? 'Not signed in'} mono />
        <Line label="Request" value={`${o.method ?? ''} ${o.route ?? '(no route matched)'}`.trim()} mono />
        <Line label="Exception" value={shortClass(o.exceptionClass)} mono />
        {o.appVersion && <Line label="Version" value={o.appVersion} mono />}
        {o.traceId && <Line label="Trace" value={o.traceId} mono />}
      </dl>
      {o.message && <p className="mt-2 break-words text-sm">{o.message}</p>}
      {o.stackFrames.length > 0 && (
        <details open={open} className="mt-2 text-sm">
          <summary className="cursor-pointer text-muted hover:text-ink">Stack ({o.stackFrames.length} frames)</summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-rail p-2 font-mono text-xs leading-5">{o.stackFrames.join('\n')}</pre>
        </details>
      )}
    </article>
  );
}

function Line({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex min-w-0 gap-2">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className={`min-w-0 truncate ${mono ? 'font-mono text-xs leading-5' : ''}`} title={value}>{value}</dd>
    </div>
  );
}
