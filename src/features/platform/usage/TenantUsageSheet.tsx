import { useState } from 'react';
import { problemMessage } from '../../../lib/api';
import { LOB } from '../../../lib/enums';
import { bytesText, compactCount } from '../../../lib/format';
import { Alert } from '../../../ui/Alert';
import { Button } from '../../../ui/Button';
import { Facts } from '../../../ui/Facts';
import { Section } from '../../../ui/Section';
import { Sheet } from '../../../ui/Sheet';
import { PageSpinner } from '../../../ui/Spinner';
import { capped } from '../reasons/model';
import { useTenantUsage, type TenantUsageRow, type UsageMonth } from './api';
import { monthLabel } from './model';

const SHORT = 6;
const LONG = 12;
const BREAKDOWN_CAP = 10;
const n = (v: number) => v.toLocaleString('en-IN');

interface Column { label: string; value: (m: UsageMonth) => string }

const GROUPS: { title: string; description: string; columns: Column[] }[] = [
  {
    title: 'OCR',
    description: 'Policy copy readings requested in the month.',
    columns: [
      { label: 'Readings', value: (m) => n(m.ocr.readings) },
      { label: 'Failed', value: (m) => n(m.ocr.failed) },
      { label: 'Pages', value: (m) => n(m.ocr.pages) },
      { label: 'Input', value: (m) => compactCount(m.ocr.inputTokens) },
      { label: 'Output', value: (m) => compactCount(m.ocr.outputTokens) },
      { label: 'Cache read', value: (m) => compactCount(m.ocr.cachedTokens) },
      { label: 'Cache write', value: (m) => compactCount(m.ocr.cacheWriteTokens) },
    ],
  },
  {
    title: 'Messages',
    description: 'Emails and SMS created in the month.',
    columns: [
      { label: 'Emails', value: (m) => n(m.emails.total) },
      { label: 'Failed', value: (m) => n(m.emails.failed) },
      { label: 'SMS', value: (m) => n(m.sms.total) },
      { label: 'Failed', value: (m) => n(m.sms.failed) },
    ],
  },
  {
    title: 'Storage',
    description: 'Files uploaded in the month.',
    columns: [
      { label: 'Files', value: (m) => n(m.storage.filesAdded) },
      { label: 'Size', value: (m) => bytesText(m.storage.bytesAdded) },
    ],
  },
  {
    title: 'Activity',
    description: 'Staff who signed in in the month (users of any status) and records created in it.',
    columns: [
      { label: 'Staff active', value: (m) => n(m.activity.activeStaff) },
      { label: 'Leads', value: (m) => n(m.activity.leads) },
      { label: 'Proposals', value: (m) => n(m.activity.proposals) },
      { label: 'Policies', value: (m) => n(m.activity.policies) },
      { label: 'Claims', value: (m) => n(m.activity.claims) },
      { label: 'Endorsements', value: (m) => n(m.activity.endorsements) },
    ],
  },
];

/** One tenant's use month by month (6 months, or 12), and its OCR use of the chosen month by line and model. Read-only. */
export function TenantUsageSheet({ tenant, month, onClose }: { tenant: TenantUsageRow; month: string; onClose: () => void }) {
  const [months, setMonths] = useState(SHORT);
  const usage = useTenantUsage(tenant.tenantId, month, months);
  const [allBreakdown, setAllBreakdown] = useState(false);
  const data = usage.data;
  const withoutTokens = data?.months[0]?.ocr.readingsWithoutTokens ?? 0;

  return (
    <Sheet open onClose={onClose} title={tenant.name} wide closeButton>
      {usage.isLoading ? (
        <PageSpinner />
      ) : usage.error ? (
        <Alert>Could not read this tenant's usage. {problemMessage(usage.error)} <Button variant="secondary" onClick={() => usage.refetch()}>Try again</Button></Alert>
      ) : data && (
        <div className="flex flex-col gap-5">
          <p className="text-sm text-muted">{tenant.code} · {monthLabel(data.months[0].month, true)} and the months before it</p>
          <Facts rows={[
            ['Staff users now (active status)', n(data.staffUsers)],
            ['Files held', n(data.storageFilesTotal)],
            ['Storage held', bytesText(data.storageBytesTotal)],
          ]} />
          {GROUPS.map((group) => (
            <Section key={group.title} stacked title={group.title} description={group.description}>
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">{group.title} by month</caption>
                  <thead className="text-muted">
                    <tr>
                      <th scope="col" className="whitespace-nowrap px-2 py-2 font-medium">Month</th>
                      {group.columns.map((c, i) => <th key={`${c.label}-${i}`} scope="col" className="whitespace-nowrap px-2 py-2 text-right font-medium">{c.label}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.months.map((m) => (
                      <tr key={m.month}>
                        <th scope="row" className="whitespace-nowrap px-2 py-2 font-medium">{monthLabel(m.month)}</th>
                        {group.columns.map((c, i) => <td key={`${c.label}-${i}`} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{c.value(m)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {group.title === 'OCR' && (
                <p className="text-sm text-muted">Tokens include failed and retried attempts; pages are counted once per reading.</p>
              )}
              {group.title === 'OCR' && withoutTokens > 0 && (
                <p className="text-sm text-muted">
                  {n(withoutTokens)} {withoutTokens === 1 ? 'reading' : 'readings'} in {monthLabel(data.months[0].month)} had no token record, so its tokens may be higher.
                </p>
              )}
            </Section>
          ))}
          <Button variant="secondary" className="self-start" onClick={() => setMonths(months === SHORT ? LONG : SHORT)} loading={usage.isFetching}>
            {months === SHORT ? '12 months' : '6 months'}
          </Button>

          <Section stacked title="OCR by line and model" description={`Model calls and tokens in ${monthLabel(data.months[0].month, true)}.`}>
            {data.ocrBreakdown.length === 0 ? (
              <p className="text-sm text-muted">No model calls this month.</p>
            ) : (
              <>
                <div className="-mx-1 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">OCR by line of business and model</caption>
                    <thead className="text-muted">
                      <tr>
                        <th scope="col" className="px-2 py-2 font-medium">Line</th>
                        <th scope="col" className="px-2 py-2 font-medium">Model</th>
                        <th scope="col" className="px-2 py-2 text-right font-medium">Calls</th>
                        <th scope="col" className="px-2 py-2 text-right font-medium">Input</th>
                        <th scope="col" className="px-2 py-2 text-right font-medium">Output</th>
                        <th scope="col" className="px-2 py-2 text-right font-medium">Cache read</th>
                        <th scope="col" className="px-2 py-2 text-right font-medium">Cache write</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {capped(data.ocrBreakdown, allBreakdown, BREAKDOWN_CAP).map((b) => (
                        <tr key={`${b.lob ?? ''}-${b.model ?? ''}`}>
                          <td className="px-2 py-2">{b.lob ? LOB[b.lob] ?? b.lob : 'Not detected'}</td>
                          <td className="break-all px-2 py-2 font-mono text-[13px]">{b.model ?? 'Not recorded'}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{n(b.modelCalls)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{compactCount(b.inputTokens)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{compactCount(b.outputTokens)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{compactCount(b.cachedTokens)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{compactCount(b.cacheWriteTokens)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {data.ocrBreakdown.length > BREAKDOWN_CAP && (
                  <Button variant="ghost" className="-ml-3 self-start" onClick={() => setAllBreakdown((a) => !a)}>
                    {allBreakdown ? 'Show fewer' : `Show all ${data.ocrBreakdown.length}`}
                  </Button>
                )}
              </>
            )}
          </Section>
        </div>
      )}
    </Sheet>
  );
}
