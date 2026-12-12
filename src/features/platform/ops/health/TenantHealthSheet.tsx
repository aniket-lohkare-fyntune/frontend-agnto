import { useState } from 'react';
import { problemMessage } from '../../../../lib/api';
import { dateTime } from '../../../../lib/format';
import { Alert } from '../../../../ui/Alert';
import { Badge } from '../../../../ui/Badge';
import { Button } from '../../../../ui/Button';
import { Facts } from '../../../../ui/Facts';
import { FilterChips } from '../../../../ui/FilterChips';
import { Section } from '../../../../ui/Section';
import { Sheet } from '../../../../ui/Sheet';
import { PageSpinner } from '../../../../ui/Spinner';
import { HealthCheckRow } from './HealthCheckRow';
import { useTenantHealth, type HealthCheckGroup, type TenantHealth, type TenantHealthRow } from './api';

const GROUPS: { group: HealthCheckGroup; title: string; description: string }[] = [
  { group: 'POLICIES', title: 'Policies', description: 'Issued and cancelled policies.' },
  { group: 'CUSTOMERS', title: 'Customers', description: 'Policyholders: current parties that are the proposer of a policy.' },
  { group: 'PIPELINE', title: 'Pipeline', description: 'Open leads and proposals in flight.' },
];

const ISSUE_CAP = 10;

type Show = 'FAILING' | undefined;

/** One tenant's data health: checks by group, legacy migration and staff activity. Read-only. */
export function TenantHealthSheet({ tenant, onClose }: { tenant: TenantHealthRow; onClose: () => void }) {
  const health = useTenantHealth(tenant.tenantId);
  const [show, setShow] = useState<Show>('FAILING');
  const failing = health.data?.checks.filter((c) => c.failing).length;

  return (
    <Sheet open onClose={onClose} title={tenant.name} wide closeButton>
      {health.isLoading ? (
        <PageSpinner />
      ) : health.error ? (
        <Alert>{problemMessage(health.error)} <Button variant="secondary" onClick={() => health.refetch()}>Try again</Button></Alert>
      ) : health.data && (
        <div className="flex flex-col gap-5">
          <p className="text-sm text-muted">
            {tenant.code} · checked {dateTime(health.data.checkedAt)}{' '}
            <Button variant="ghost" className="-ml-2 h-8" onClick={() => health.refetch()} loading={health.isFetching}>Recheck</Button>
          </p>
          <FilterChips<'FAILING'>
            label="Checks shown"
            variant="segmented"
            value={show}
            onChange={setShow}
            options={[
              { value: 'FAILING', label: 'Failing', count: failing, tone: 'danger' },
              { value: undefined, label: 'All checks', count: health.data.checks.length },
            ]}
          />
          {GROUPS.map(({ group, title, description }) => {
            const checks = health.data.checks.filter((c) => c.group === group && (!show || c.failing));
            return (
              <Section key={group} stacked title={title} description={description}
                aside={<Badge tone={checks.some((c) => c.failing) ? 'warn' : 'success'}>
                  {health.data.checks.filter((c) => c.group === group && c.failing).length} failing
                </Badge>}>
                {checks.length === 0 ? (
                  <p className="text-sm text-muted">No failing checks.</p>
                ) : (
                  <ul className="-my-3 divide-y divide-line">{checks.map((c) => <HealthCheckRow key={c.code} check={c} />)}</ul>
                )}
              </Section>
            );
          })}
          <Migration migration={health.data.migration} />
          <Activity activity={health.data.activity} />
        </div>
      )}
    </Sheet>
  );
}

function Migration({ migration }: { migration: TenantHealth['migration'] }) {
  const [all, setAll] = useState(false);
  const issues = all ? migration.issues : migration.issues.slice(0, ISSUE_CAP);
  const failedRuns = migration.runs.filter((r) => r.outcome !== 'SUCCEEDED').length;
  return (
    <Section stacked title="Migration" description="The latest legacy migration run of each phase and the issues it logged."
      aside={migration.runs.length > 0 && (
        <Badge tone={migration.errors > 0 || failedRuns > 0 ? 'danger' : migration.warnings > 0 ? 'warn' : 'success'}>
          {migration.errors.toLocaleString('en-IN')} errors · {migration.warnings.toLocaleString('en-IN')} warnings
        </Badge>
      )}>
      {migration.runs.length === 0 ? (
        <p className="text-sm text-muted">Not migrated from the legacy system.</p>
      ) : (
        <>
          <ul aria-label="Latest runs" className="flex flex-wrap gap-2">
            {migration.runs.map((r) => (
              <li key={r.phase} title={`${r.mode}, started ${dateTime(r.startedAt)}`}>
                <Badge tone={r.outcome === 'SUCCEEDED' ? 'success' : r.outcome ? 'danger' : 'warn'}>
                  {r.phase.toLowerCase()} · {r.outcome ? r.outcome.toLowerCase() : 'running'}{r.mode !== 'FULL' ? ` (${r.mode.toLowerCase()})` : ''}
                </Badge>
              </li>
            ))}
          </ul>
          {issues.length === 0 ? (
            <p className="text-sm text-muted">No issues logged.</p>
          ) : (
            <ul aria-label="Issues" className="-my-2 divide-y divide-line text-sm">
              {issues.map((i) => (
                <li key={`${i.phase}-${i.severity}-${i.code}`} className="flex items-start justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block break-words font-mono text-[13px]">{i.code}</span>
                    <span className="block text-muted">
                      {i.phase.toLowerCase()}
                      {i.samples.length > 0 && <> · e.g. {i.samples.join(', ')}</>}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="tabular-nums">{i.count.toLocaleString('en-IN')}</span>
                    <Badge tone={i.severity === 'ERROR' ? 'danger' : 'warn'}>{i.severity === 'ERROR' ? 'Error' : 'Warning'}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {migration.issues.length > ISSUE_CAP && (
            <Button variant="ghost" className="-ml-3 self-start" onClick={() => setAll((a) => !a)}>
              {all ? 'Show fewer' : `Show all ${migration.issues.length}`}
            </Button>
          )}
        </>
      )}
    </Section>
  );
}

function Activity({ activity }: { activity: TenantHealth['activity'] }) {
  return (
    <Section stacked title="Activity" description="Staff sign-ins and sessions, and records created in the last 7 days.">
      <Facts rows={[
        ['Last staff sign-in', activity.lastStaffSignInAt ? dateTime(activity.lastStaffSignInAt) : 'Never'],
        ['Active staff, 7 days', `${activity.activeUsers7d} of ${activity.staffUsers}`],
        ['Active staff, 30 days', `${activity.activeUsers30d} of ${activity.staffUsers}`],
        ['Leads, 7 days', activity.leads7d.toLocaleString('en-IN')],
        ['Proposals, 7 days', activity.proposals7d.toLocaleString('en-IN')],
        ['Policies, 7 days', activity.policies7d.toLocaleString('en-IN')],
        ['Claims, 7 days', activity.claims7d.toLocaleString('en-IN')],
        ['Endorsements, 7 days', activity.endorsements7d.toLocaleString('en-IN')],
      ]} />
    </Section>
  );
}
