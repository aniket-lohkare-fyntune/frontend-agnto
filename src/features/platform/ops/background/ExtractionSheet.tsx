import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../../../lib/api';
import { dateTime } from '../../../../lib/format';
import { Alert } from '../../../../ui/Alert';
import { Badge } from '../../../../ui/Badge';
import { Facts } from '../../../../ui/Facts';
import { FilterChips } from '../../../../ui/FilterChips';
import { Sheet } from '../../../../ui/Sheet';
import { PageSpinner } from '../../../../ui/Spinner';
import { useExtractionDetail, type ExtractionField, type ExtractionRow, type FieldDiff } from './api';
import { lobText, statusTone } from './ExtractionsView';
import { valueText } from './shared';

const DIFF: Record<FieldDiff, { label: string; row: string; tone: 'neutral' | 'warn' | 'danger' | 'brand' }> = {
  SAME: { label: 'Same', row: '', tone: 'neutral' },
  CHANGED: { label: 'Changed', row: 'bg-warn-soft', tone: 'warn' },
  DROPPED: { label: 'Dropped', row: 'bg-danger-soft', tone: 'danger' },
  ADDED: { label: 'Added', row: 'bg-brand-soft', tone: 'brand' },
  EMPTY: { label: 'Empty', row: '', tone: 'neutral' },
};

type FieldFilter = 'DIFFERENT' | 'ISSUES' | 'ALL';

/** One reading: what the model read beside what was stored. Opening it is recorded in the audit trail. */
export function ExtractionSheet({ row, onClose }: { row: ExtractionRow; onClose: () => void }) {
  const detail = useExtractionDetail(row.tenantId, row.id);
  const [filter, setFilter] = useState<FieldFilter>('DIFFERENT');
  const d = detail.data;
  const fields = d?.fields ?? [];
  const different = fields.filter((f) => (f.diff !== 'SAME' && f.diff !== 'EMPTY') || f.firstRead !== undefined);
  const withIssues = fields.filter((f) => f.issues.length > 0);
  const shown = filter === 'ALL' ? fields : filter === 'ISSUES' ? withIssues : different;

  return (
    <Sheet open onClose={onClose} wide="xl" title={`${row.tenantName} · ${lobText(row.lob)}`}>
      <div className="flex flex-col gap-6">
        <p className="flex items-center gap-2 text-[13px] text-muted">
          <ShieldAlert className="size-4 shrink-0" /> Customer policy data. Your view of this reading is recorded in the audit trail.
        </p>
        {detail.isLoading ? (
          <PageSpinner />
        ) : detail.error ? (
          <Alert>{problemMessage(detail.error)}</Alert>
        ) : d && (
          <>
            <Facts rows={[
              ['Status', <Badge tone={statusTone(d.summary.status)}>{d.summary.status.replace('_', ' ')}</Badge>],
              ['Tenant', `${d.summary.tenantName} (${d.summary.tenantCode})`],
              ['Insurer', d.summary.insurer ?? 'Not matched'],
              ['Error', d.summary.errorCode],
              ['Attempts', d.summary.attempts],
              ['Prompt version', d.promptVersion],
              ['Requested', dateTime(d.summary.requestedAt)],
              ['Finished', d.summary.finishedAt ? dateTime(d.summary.finishedAt) : undefined],
              ['Reading ID', <span className="break-all font-mono text-[13px]">{d.summary.id}</span>],
            ]} />

            {(d.warnings.length > 0 || d.remainingIssues.length > 0) && (
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 font-semibold">Warnings shown to the agent</h3>
                  {d.warnings.length === 0 ? <p className="text-sm text-muted">None.</p> : (
                    <ul className="flex flex-col gap-2 text-sm">
                      {d.warnings.map((w, i) => (
                        <li key={i}><Badge tone="warn">{w.code}</Badge> <span className="text-muted">{w.message}</span></li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <h3 className="mb-2 font-semibold">Issues left after the reread</h3>
                  <p className="mb-2 text-[13px] text-muted">{d.initialIssues.length} found on the first reading, {d.remainingIssues.length} remained.</p>
                  {d.remainingIssues.length > 0 && (
                    <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-sm">
                      {d.remainingIssues.map((issue, i) => (
                        <li key={i} className="flex flex-wrap gap-x-2"><span className="font-mono text-[13px]">{issue.path}</span><span className="text-muted">{issue.code}{issue.page ? ` · p.${issue.page}` : ''}</span></li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-3">
              <h3 className="font-semibold">Read vs stored, field by field</h3>
              <FilterChips<FieldFilter> label="Fields" value={filter} onChange={(v) => v && setFilter(v)} options={[
                { value: 'DIFFERENT', label: 'Differences', count: different.length },
                { value: 'ISSUES', label: 'With issues', count: withIssues.length, tone: 'warn' },
                { value: 'ALL', label: 'All fields', count: fields.length },
              ]} />
              {shown.length === 0 ? <p className="text-sm text-muted">No fields here.</p> : <FieldTable fields={shown} />}
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="font-semibold">Raw JSON</h3>
              <div className="grid gap-3 md:grid-cols-2">
                <Json title="Model output (raw_result)" value={d.rawResult} />
                <Json title="Mapped and stored (result)" value={d.result} />
              </div>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

function FieldTable({ fields }: { fields: ExtractionField[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="bg-rail text-[13px] text-muted">
          <tr><th className="px-3 py-2 font-medium">Field</th><th className="px-3 py-2 font-medium">Model read</th><th className="px-3 py-2 font-medium">Stored</th><th className="px-3 py-2 font-medium">Result</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {fields.map((f) => (
            <tr key={f.path} className={DIFF[f.diff].row}>
              <td className="px-3 py-2 align-top font-mono text-[13px]">
                {f.path}
                {f.issues.map((code) => <span key={code} className="block font-sans text-[12px] text-warn">{code}</span>)}
              </td>
              <td className="break-words px-3 py-2 align-top">
                {valueText(f.read)}
                {f.firstRead !== undefined && <span className="block text-[12px] text-muted">First read: {valueText(f.firstRead)}</span>}
              </td>
              <td className="break-words px-3 py-2 align-top">{valueText(f.stored)}</td>
              <td className="px-3 py-2 align-top"><Badge tone={DIFF[f.diff].tone}><span className="text-xs">{DIFF[f.diff].label}</span></Badge></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Json({ title, value }: { title: string; value: unknown }) {
  return (
    <details className="min-w-0 rounded-xl border border-line">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{title}</summary>
      <pre className="max-h-[32rem] overflow-auto border-t border-line bg-rail p-3 font-mono text-[12px] leading-5">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}
