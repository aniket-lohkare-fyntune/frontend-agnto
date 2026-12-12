import type { UseQueryResult } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { problemMessage } from '../../lib/api';
import { compactMoney, moneyText } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { ChartCard, ChartEmpty, DataTable, Swatch, type LegendItem } from '../../ui/charts/ChartCard';
import { animate, axisProps, cursorFill, gridProps } from '../../ui/charts/chartTheme';
import { slotColor, useChartColors } from '../../ui/charts/useChartColors';
import { ChipGroup } from '../../ui/ChipGroup';
import { useIsDesktop } from '../../ui/useIsDesktop';
import { comparisonText, periodLabel, shortLabel } from './grain';
import { segmentLabel, SPLIT_NAME } from './labels';
import { foldForChart, OTHER } from './seriesColors';
import type { PerformanceTrend, SplitLevel, TrendBucket } from './types';

type Measure = 'gross' | 'policies';
type Split = 'segments' | 'business';

/** Charts and tooltips show at most this many coloured segments, plus Other. */
const CHART_SEGMENTS = 5;
/** The detail table shows this many rows before "Show all". */
const TABLE_ROWS = 8;

interface Row {
  from: string;
  label: string;
  long: string;
  /** The current period, still running: drawn hatched. */
  soFar: boolean;
  [segment: string]: number | string | boolean;
}

/**
 * Booked business per period: stacked bars by segment (LOB group, LOB inside a filtered group, or new vs renewal),
 * as premium or policy count. Tapping a bar opens that period. The current period is drawn hatched ("so far").
 */
export function PremiumTrend({ trend, slots, onSelect }: {
  trend: UseQueryResult<PerformanceTrend>;
  slots: Map<string, number>;
  onSelect: (from: string) => void;
}) {
  const c = useChartColors();
  const desktop = useIsDesktop();
  const hatch = useId().replace(/:/g, '');
  const [measure, setMeasure] = useState<Measure>('gross');
  const [split, setSplit] = useState<Split>('segments');

  if (trend.error) return <Alert>{problemMessage(trend.error)}</Alert>;
  const t = trend.data;
  if (!t?.current) return trend.isLoading ? <div className="h-80 animate-pulse rounded-xl bg-rail" /> : null;

  const level: SplitLevel = split === 'business' ? 'BUSINESS_TYPE' : t.splitLevel;
  const keys = segmentKeys(t, split, slots);
  const colorOf = (key: string) => (split === 'business'
    ? (key === 'NEW' ? c.series[0] : c.series[2])
    : slotColor(c, key === OTHER ? -1 : slots.get(key)));
  const last = t.series.length - 1;
  const rows: Row[] = t.series.map((b, i) => ({
    from: b.from,
    label: shortLabel(t.period.grain, b.from),
    long: periodLabel(t.period.grain, b.from),
    soFar: i === last && t.period.toDate,
    ...values(b, split, measure, keys),
  }));
  const format = (v: number) => (measure === 'gross' ? compactMoney(v) : String(v));
  const legend: LegendItem[] = keys.map((k) => ({ key: k, label: segmentLabel(level, k), color: colorOf(k) }));

  const measures = [{ value: 'gross' as const, label: '₹ Premium' }, { value: 'policies' as const, label: 'Policies' }];
  const splits = [
    { value: 'segments' as const, label: `By ${SPLIT_NAME[t.splitLevel]}` },
    { value: 'business' as const, label: 'New vs renewal' },
  ];

  return (
    <ChartCard
      title={measure === 'gross' ? 'Premium booked' : 'Policies booked'}
      subtitle={`Last ${t.series.length} periods${t.period.toDate ? '; the hatched bar is so far' : ''}. Tap a bar to open that period.`}
      actions={
        <>
          <ChipGroup label="Measure" options={measures} value={measure} onChange={setMeasure} />
          {t.splitLevel !== 'BUSINESS_TYPE' && <ChipGroup label="Split" options={splits} value={split} onChange={setSplit} />}
        </>
      }
      legend={legend}
      table={
        <DataTable
          head={['Period', ...keys.map((k) => segmentLabel(level, k)), 'Total']}
          rows={rows.map((r) => [r.long + (r.soFar ? ' (so far)' : ''), ...keys.map((k) => format(Number(r[k] ?? 0))),
            format(keys.reduce((n, k) => n + Number(r[k] ?? 0), 0))])}
        />
      }
      footer={<SplitDetail trend={t} slots={slots} />}
    >
      {t.series.every((b) => !b.booked?.policies) ? (
        <ChartEmpty className="h-64">No policies booked in these {t.series.length} periods.</ChartEmpty>
      ) : (
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="22%"
            onClick={(e) => {
              const i = e?.activeTooltipIndex == null ? -1 : Number(e.activeTooltipIndex);
              if (i >= 0 && i < rows.length && i !== last) onSelect(rows[i].from);
            }}>
            <defs>
              {keys.map((k) => (
                <pattern key={k} id={`${hatch}-${k}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" fill={colorOf(k)} fillOpacity={0.3} />
                  <rect width="3" height="6" fill={colorOf(k)} />
                </pattern>
              ))}
            </defs>
            <CartesianGrid {...gridProps(c)} />
            <XAxis dataKey="label" {...axisProps(c)} interval={desktop || rows.length <= 6 ? 0 : 1} />
            <YAxis {...axisProps(c)} width={52} tickFormatter={(v: number) => format(v)} allowDecimals={false} />
            <Tooltip cursor={cursorFill(c)} content={(p) => <TrendTooltip active={p.active} payload={p.payload} rows={rows} keys={keys} level={level} colorOf={colorOf} format={format} />} />
            {keys.map((k) => (
              // A 1px canvas edge on each segment leaves a 2px gap between stacked segments.
              <Bar key={k} dataKey={k} stackId="booked" fill={colorOf(k)} stroke={c.canvas} strokeWidth={1}
                isAnimationActive={animate()} cursor="pointer">
                {rows.map((r) => <Cell key={r.from} fill={r.soFar ? `url(#${hatch}-${k})` : colorOf(k)} />)}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      )}
      <p className="mt-2 text-[13px] text-muted">
        {periodLabel(t.period.grain, t.period.from)}: {measure === 'gross' ? moneyText(String(t.current.gross)) : `${t.current.policies} policies`}{' '}
        {comparisonText(t.period)}: {measure === 'gross' ? moneyText(String(t.previous?.gross ?? 0)) : `${t.previous?.policies ?? 0} policies`}
      </p>
    </ChartCard>
  );
}

/** The segments drawn: the server's top five + OTHER, with any segment lacking a colour slot folded into OTHER. */
function segmentKeys(t: PerformanceTrend, split: Split, slots: Map<string, number>): string[] {
  if (split === 'business') return ['NEW', 'RENEWAL'];
  const totals = new Map<string, number>();
  for (const b of t.series) for (const s of b.split ?? []) totals.set(s.key, (totals.get(s.key) ?? 0) + s.policies);
  const ranked = [...totals].sort((a, b) => (slots.get(a[0]) ?? 99) - (slots.get(b[0]) ?? 99) || b[1] - a[1]).map(([k]) => k);
  const folded = foldForChart(ranked, CHART_SEGMENTS, (k) => k, slots, () => OTHER);
  return folded.filter((k, i) => folded.indexOf(k) === i);
}

function values(b: TrendBucket, split: Split, measure: Measure, keys: string[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
  if (split === 'business') {
    out.NEW = measure === 'gross' ? b.booked?.grossNew ?? 0 : b.booked?.policiesNew ?? 0;
    out.RENEWAL = measure === 'gross' ? b.booked?.grossRenewal ?? 0 : b.booked?.policiesRenewal ?? 0;
    return out;
  }
  for (const s of b.split ?? []) {
    const key = keys.includes(s.key) ? s.key : OTHER;
    out[key] = (out[key] ?? 0) + (measure === 'gross' ? s.gross : s.policies);
  }
  return out;
}

function TrendTooltip({ active, payload, rows, keys, level, colorOf, format }: {
  active?: boolean;
  payload?: readonly { payload?: unknown }[];
  rows: Row[];
  keys: string[];
  level: SplitLevel;
  colorOf: (k: string) => string;
  format: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as Row;
  const i = rows.indexOf(row);
  const total = (r: Row) => keys.reduce((n, k) => n + Number(r[k] ?? 0), 0);
  const before = i > 0 ? total(rows[i - 1]) : undefined;
  return (
    <div className="min-w-44 rounded-lg border border-line bg-canvas p-3 text-[13px] shadow-sm">
      <p className="mb-1.5 font-medium">{row.long}{row.soFar ? ' (so far)' : ''}</p>
      <ul className="flex flex-col gap-0.5">
        {[...keys].reverse().filter((k) => Number(row[k])).map((k) => (
          <li key={k} className="flex items-center gap-1.5">
            <Swatch color={colorOf(k)} />
            <span className="max-w-32 truncate">{segmentLabel(level, k)}</span>
            <span className="ml-auto pl-3 tabular-nums">{format(Number(row[k]))}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 flex border-t border-line pt-1.5 font-medium">
        Total<span className="ml-auto pl-3 tabular-nums">{format(total(row))}</span>
      </p>
      {before != null && <p className="text-muted">Period before: {format(before)}</p>}
    </div>
  );
}

/** Every segment of the period against the previous one: the top rows, then all on request. */
function SplitDetail({ trend, slots }: { trend: PerformanceTrend; slots: Map<string, number> }) {
  const c = useChartColors();
  const [all, setAll] = useState(false);
  const details = (trend.splitDetail ?? []).filter((d) => d.policies || d.previousPolicies);
  if (!details.length) return null;
  const shown = all ? details : details.slice(0, TABLE_ROWS);
  const level = trend.splitLevel;
  return (
    <div className="border-t border-line pt-3">
      <h4 className="mb-1 text-sm font-medium">Policies booked by {SPLIT_NAME[level]}</h4>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="text-[13px] text-muted">
              <th scope="col" className="py-1.5 pr-4 text-left font-medium">{level === 'BUSINESS_TYPE' ? 'Business' : 'Line'}</th>
              <th scope="col" className="py-1.5 pr-4 text-right font-medium">This period</th>
              <th scope="col" className="py-1.5 pr-4 text-right font-medium">Before</th>
              <th scope="col" className="py-1.5 text-right font-medium">Change</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((d) => {
              const change = d.policies - d.previousPolicies;
              return (
                <tr key={d.key} className="border-t border-line">
                  <th scope="row" className="max-w-[12rem] py-1.5 pr-4 text-left font-normal">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Swatch color={slotColor(c, slots.get(d.key))} />
                      <span className="truncate" title={segmentLabel(level, d.key)}>{segmentLabel(level, d.key)}</span>
                    </span>
                  </th>
                  <td className="py-1.5 pr-4 text-right tabular-nums" title={moneyText(String(d.gross))}>{d.policies}</td>
                  <td className="py-1.5 pr-4 text-right tabular-nums" title={moneyText(String(d.previousGross))}>{d.previousPolicies}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {change === 0 ? '±0' : `${change > 0 ? '▲ +' : '▼ −'}${Math.abs(change)}`}
                    <span className="sr-only">{change > 0 ? ' up' : change < 0 ? ' down' : ''}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {details.length > TABLE_ROWS && (
        <button type="button" onClick={() => setAll(!all)} className="mt-2 text-sm font-medium text-brand hover:underline">
          {all ? 'Show fewer' : `Show all ${details.length}`}
        </button>
      )}
    </div>
  );
}
