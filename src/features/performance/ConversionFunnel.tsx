import type { UseQueryResult } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { problemMessage } from '../../lib/api';
import { daysText } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { ChartCard, ChartEmpty, DataTable } from '../../ui/charts/ChartCard';
import { animate, axisProps, gridProps } from '../../ui/charts/chartTheme';
import { useChartColors } from '../../ui/charts/useChartColors';
import { useIsDesktop } from '../../ui/useIsDesktop';
import { comparisonText, periodLabel, shortLabel } from './grain';
import { rateText } from './labels';
import type { Cohort, PerformanceFunnel } from './types';

const STEPS: { key: keyof Cohort; label: string }[] = [
  { key: 'created', label: 'Leads created' },
  { key: 'proposalStarted', label: 'Proposal started' },
  { key: 'submitted', label: 'Submitted to insurer' },
  { key: 'issued', label: 'Policy issued' },
];

/** Recent cohorts are still being worked: the last two periods of the trend are drawn dashed. */
const MATURING = 2;

/**
 * Lead → proposal → policy for the leads created in the period: each step's count, its share of the step before and
 * of all leads, with a marker at last period's rate; then the cohort conversion over the trend.
 */
export function ConversionFunnel({ funnel }: { funnel: UseQueryResult<PerformanceFunnel> }) {
  if (funnel.error) return <Alert>{problemMessage(funnel.error)}</Alert>;
  const f = funnel.data;
  if (!f) return funnel.isLoading ? <div className="h-80 animate-pulse rounded-xl bg-rail" /> : null;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Steps f={f} />
      <ConversionTrend f={f} />
    </div>
  );
}

function Steps({ f }: { f: PerformanceFunnel }) {
  const c = useChartColors();
  const cur = f.current;
  const prev = f.previous;
  const top = cur.created;
  const steps = STEPS.map((s, i) => {
    const n = cur[s.key] as number;
    const before = i ? (cur[STEPS[i - 1].key] as number) : n;
    const prevRate = prev.created ? (prev[s.key] as number) / prev.created : undefined;
    return { ...s, n, ofLeads: top ? n / top : 0, ofStep: before ? n / before : undefined, prevRate };
  });
  return (
    <ChartCard
      title="Lead to policy"
      subtitle={`Leads created in ${periodLabel(f.period.grain, f.period.from)} and how far they have got. The marker is the earlier cohort (${comparisonText(f.period)}).`}
      table={
        <DataTable
          head={['Step', 'Leads', '% of step before', '% of leads', 'Earlier cohort']}
          rows={steps.map((s, i) => [s.label, s.n, i ? rateText(s.ofStep) : '—', rateText(s.ofLeads), rateText(s.prevRate)])}
        />
      }
      footer={
        <div className="flex flex-col gap-2 border-t border-line pt-3 text-[13px]">
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <span>Lost <b className="font-semibold tabular-nums">{cur.lost}</b></span>
            <span>Still open <b className="font-semibold tabular-nums">{cur.open}</b></span>
            <span>Median days to policy <b className="font-semibold tabular-nums">{daysText(cur.medianDaysToPolicy)}</b></span>
          </p>
          {f.period.toDate && top > 0 && (
            <p className="flex items-start gap-1.5 text-muted">
              <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              These leads are still being worked, so this cohort's conversion may still rise.
            </p>
          )}
          <p className="text-muted">Policies booked without a lead (direct bookings, renewals) are not part of the funnel.</p>
        </div>
      }
    >
      {top === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No leads were created in this period.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {steps.map((s, i) => (
            <li key={s.key} className="flex flex-col gap-1">
              <div className="flex min-w-0 items-baseline gap-2 text-sm">
                <span className="truncate">{s.label}</span>
                <span className="ml-auto shrink-0 font-semibold tabular-nums">{s.n}</span>
                <span className="w-24 shrink-0 text-right text-[13px] text-muted tabular-nums">
                  {i ? `${rateText(s.ofStep)} of step` : 'all leads'}
                </span>
              </div>
              <div className="relative h-3 rounded-full bg-rail">
                <div className="h-3 rounded-full" style={{ width: `${Math.max(s.ofLeads * 100, s.n ? 1.5 : 0)}%`, backgroundColor: c.brand }} />
                {s.prevRate != null && i > 0 && (
                  <span aria-hidden title={`Earlier cohort: ${rateText(s.prevRate)}`}
                    className="absolute -top-1 h-5 w-0.5 rounded-full"
                    style={{ left: `calc(${Math.min(s.prevRate, 1) * 100}% - 1px)`, backgroundColor: c.ink }} />
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </ChartCard>
  );
}

function ConversionTrend({ f }: { f: PerformanceFunnel }) {
  const c = useChartColors();
  const desktop = useIsDesktop();
  const n = f.series.length;
  const rows = f.series.map((p, i) => {
    const rate = p.created ? Math.round((p.issued / p.created) * 1000) / 10 : null;
    const young = i >= n - MATURING;
    return {
      label: shortLabel(f.period.grain, p.from),
      long: periodLabel(f.period.grain, p.from),
      created: p.created,
      issued: p.issued,
      rate,
      // The settled line stops where the young one starts; they share that point so the line is unbroken.
      settled: i <= n - MATURING - 1 ? rate : null,
      young: young || i === n - MATURING - 1 ? rate : null,
    };
  });
  return (
    <ChartCard
      title="Conversion by cohort"
      subtitle="Policies issued as a share of the leads created in each period. Dashed: recent cohorts, still maturing."
      legend={[{ key: 'settled', label: 'Lead → policy %', color: c.brand }]}
      table={
        <DataTable head={['Period', 'Leads', 'Issued', 'Conversion']}
          rows={rows.map((r) => [r.long, r.created, r.issued, r.rate == null ? '—' : `${r.rate}%`])} />
      }
    >
      {rows.every((r) => !r.created) ? (
        <ChartEmpty>No leads created in these {rows.length} periods.</ChartEmpty>
      ) : (
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid {...gridProps(c)} />
            <XAxis dataKey="label" {...axisProps(c)} interval={desktop || rows.length <= 6 ? 0 : 1} />
            <YAxis {...axisProps(c)} width={40} tickFormatter={(v: number) => `${v}%`} allowDecimals={false} />
            <Tooltip
              cursor={{ stroke: c.line }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as (typeof rows)[number];
                return (
                  <div className="rounded-lg border border-line bg-canvas p-3 text-[13px] shadow-sm">
                    <p className="font-medium">{r.long}</p>
                    <p>{r.rate == null ? 'No leads' : `${r.rate}% · ${r.issued} of ${r.created} leads`}</p>
                  </div>
                );
              }}
            />
            <Line type="monotone" dataKey="settled" stroke={c.brand} strokeWidth={2} dot={{ r: 3, fill: c.brand, stroke: c.canvas, strokeWidth: 2 }}
              activeDot={{ r: 5 }} connectNulls isAnimationActive={animate()} />
            <Line type="monotone" dataKey="young" stroke={c.brand} strokeWidth={2} strokeDasharray="5 4"
              dot={{ r: 3, fill: c.canvas, stroke: c.brand, strokeWidth: 2 }} activeDot={{ r: 5 }} connectNulls
              isAnimationActive={animate()} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      )}
    </ChartCard>
  );
}
