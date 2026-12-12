import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { problemMessage } from '../../lib/api';
import { compactMoney, moneyText } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { ChartCard, ChartEmpty, DataTable, Swatch } from '../../ui/charts/ChartCard';
import { animate, axisProps, cursorFill, gridProps } from '../../ui/charts/chartTheme';
import { slotColor, useChartColors } from '../../ui/charts/useChartColors';
import { ChipGroup } from '../../ui/ChipGroup';
import { useIsDesktop } from '../../ui/useIsDesktop';
import { segmentLabel } from './labels';
import { foldForChart, foldTop, OTHER } from './seriesColors';
import type { Portfolio } from './types';

type Measure = 'gross' | 'policies';
const MEASURES = [{ value: 'gross' as const, label: '₹ Premium' }, { value: 'policies' as const, label: 'Policies' }];
/** Bars before "Other" in the mix; insurers show fewer, as their names are long. */
const MIX_BARS = 8;
const INSURER_BARS = 5;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface Share {
  key: string;
  label: string;
  policies: number;
  gross: number;
}

/** The in-force book today (period-independent): size, mix, insurers and when it comes up for renewal. */
export function PortfolioSection({ portfolio, slots }: { portfolio: UseQueryResult<Portfolio>; slots: Map<string, number> }) {
  if (portfolio.error) return <Alert>{problemMessage(portfolio.error)}</Alert>;
  const p = portfolio.data;
  if (!p) return portfolio.isLoading ? <div className="h-80 animate-pulse rounded-xl bg-rail" /> : null;
  const perHolder = p.policyholders ? Math.round((p.policies / p.policyholders) * 100) / 100 : undefined;
  return (
    <section aria-labelledby="book-title" className="flex flex-col gap-4">
      <div>
        <h2 id="book-title" className="text-lg font-medium">Your book today</h2>
        <p className="text-sm text-muted">Booked policies in force now (premium as booked, before endorsements). Only the line of business filter applies.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Policies in force" value={String(p.policies)} />
        <Tile label="In-force premium" value={compactMoney(p.grossPremium)} exact={moneyText(String(p.grossPremium))} />
        <Tile label="Policyholders" value={String(p.policyholders)} />
        <Tile label="Policies per holder" value={perHolder == null ? '—' : String(perHolder)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Shares
          title={p.splitLevel === 'GROUP' ? 'Mix by line of business' : 'Mix by LOB'}
          items={p.mix.map((m) => ({ ...m, label: segmentLabel(p.splitLevel === 'GROUP' ? 'GROUP' : 'LOB', m.key) }))}
          bars={MIX_BARS}
          slots={slots}
          colorOf={(key, c) => slotColor(c, key === OTHER ? -1 : slots.get(key))}
        />
        <Shares
          title="Insurers"
          items={p.insurers.map((i) => ({ key: i.id, label: i.name, policies: i.policies, gross: i.gross }))}
          bars={INSURER_BARS}
          colorOf={(key, c) => (key === OTHER ? c.other : c.brand)}
        />
      </div>
      <ExpiryLadder p={p} />
    </section>
  );
}

function Tile({ label, value, exact }: { label: string; value: string; exact?: string }) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-line p-3">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="truncate text-xl font-semibold tabular-nums" title={exact}>{value}</span>
    </div>
  );
}

/**
 * Horizontal bars of share, largest first: the top `bars` and an "Other" bar, with every row behind "Show all".
 * Labels sit in a fixed column and truncate, so long LOB and insurer names never push the bars off a phone.
 */
function Shares({ title, items, bars, slots, colorOf }: {
  title: string;
  items: Share[];
  bars: number;
  /** When given, bars are coloured by slot and anything without a colour folds into Other. */
  slots?: Map<string, number>;
  colorOf: (key: string, c: ReturnType<typeof useChartColors>) => string;
}) {
  const c = useChartColors();
  const [measure, setMeasure] = useState<Measure>('gross');
  const [all, setAll] = useState(false);
  const sorted = [...items].sort((a, b) => b[measure] - a[measure] || a.label.localeCompare(b.label));
  const total = sorted.reduce((n, i) => n + i[measure], 0);
  const merge = (rest: Share[]): Share => ({
    key: OTHER,
    label: `Other (${rest.length})`,
    policies: rest.reduce((n, r) => n + r.policies, 0),
    gross: rest.reduce((n, r) => n + r.gross, 0),
  });
  const shown = all ? sorted : slots ? foldForChart(sorted, bars, (s) => s.key, slots, merge) : foldTop(sorted, bars, merge);
  const format = (v: number) => (measure === 'gross' ? compactMoney(v) : String(v));
  const max = Math.max(...shown.map((s) => s[measure]), 1);

  return (
    <ChartCard
      title={title}
      subtitle={`Share of ${measure === 'gross' ? 'booked premium of policies in force' : 'booked policies in force'}`}
      actions={<ChipGroup label={`${title} measure`} options={MEASURES} value={measure} onChange={setMeasure} />}
      table={
        <DataTable head={['Name', 'Policies', 'Premium', 'Share']}
          rows={sorted.map((s) => [s.label, s.policies, moneyText(String(s.gross)), total ? `${Math.round((s[measure] / total) * 100)}%` : '—'])} />
      }
      footer={shown.length < sorted.length || all ? (
        <button type="button" onClick={() => setAll(!all)} className="self-start text-sm font-medium text-brand hover:underline">
          {all ? 'Show fewer' : `Show all ${sorted.length}`}
        </button>
      ) : undefined}
    >
      {!sorted.length ? (
        <p className="py-8 text-center text-sm text-muted">No policies in force.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((s) => {
            const share = total ? s[measure] / total : 0;
            return (
              <li key={s.key} className="grid grid-cols-[7rem_1fr_auto] items-center gap-2 text-sm sm:grid-cols-[10rem_1fr_auto]"
                title={`${s.label}: ${s.policies} policies, ${moneyText(String(s.gross))}`}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <Swatch color={colorOf(s.key, c)} />
                  <span className="truncate">{s.label}</span>
                </span>
                <span className="h-3 rounded-full bg-rail">
                  <span className="block h-3 rounded-full" style={{ width: `${(s[measure] / max) * 100}%`, backgroundColor: colorOf(s.key, c) }} />
                </span>
                <span className="flex w-28 justify-end gap-1.5 tabular-nums">
                  {format(s[measure])}<span className="w-8 text-right text-[13px] text-muted">{Math.round(share * 100)}%</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </ChartCard>
  );
}

/** Policies whose cover ends in each of the next 12 months: the forward view of the book. */
function ExpiryLadder({ p }: { p: Portfolio }) {
  const c = useChartColors();
  const desktop = useIsDesktop();
  const [measure, setMeasure] = useState<Measure>('policies');
  const rows = p.expiring.map((m) => {
    const [y, mo] = m.month.split('-').map(Number);
    return { label: mo === 1 ? `Jan ${String(y % 100).padStart(2, '0')}` : MONTHS[mo - 1], long: `${MONTHS[mo - 1]} ${y}`, ...m };
  });
  const format = (v: number) => (measure === 'gross' ? compactMoney(v) : String(v));
  return (
    <ChartCard
      title="Coming up for renewal"
      subtitle="Policies in force whose cover ends in each of the next 12 months"
      actions={<ChipGroup label="Renewal measure" options={MEASURES} value={measure} onChange={setMeasure} />}
      table={<DataTable head={['Month', 'Policies', 'Premium']} rows={rows.map((r) => [r.long, r.policies, moneyText(String(r.gross))])} />}
    >
      {rows.every((r) => !r.policies) ? (
        <ChartEmpty>No policies in force end in the next 12 months.</ChartEmpty>
      ) : (
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="22%">
            <CartesianGrid {...gridProps(c)} />
            <XAxis dataKey="label" {...axisProps(c)} interval={desktop ? 0 : 1} />
            <YAxis {...axisProps(c)} width={52} tickFormatter={(v: number) => format(v)} allowDecimals={false} />
            <Tooltip
              cursor={cursorFill(c)}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as (typeof rows)[number];
                return (
                  <div className="rounded-lg border border-line bg-canvas p-3 text-[13px] shadow-sm">
                    <p className="font-medium">{r.long}</p>
                    <p>{r.policies} policies · {moneyText(String(r.gross))}</p>
                  </div>
                );
              }}
            />
            <Bar dataKey={measure} fill={c.brand} radius={[4, 4, 0, 0]} isAnimationActive={animate()} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      )}
    </ChartCard>
  );
}
