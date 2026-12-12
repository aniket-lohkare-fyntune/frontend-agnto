import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { problemMessage } from '../../lib/api';
import { compactMoney, moneyText } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { DeltaPill } from '../../ui/charts/DeltaPill';
import { Sparkline } from '../../ui/charts/Sparkline';
import { Swatch } from '../../ui/charts/ChartCard';
import { useChartColors, slotColor } from '../../ui/charts/useChartColors';
import { comparisonText, delta, pointsDelta } from './grain';
import { pointsText, rateText, segmentLabel } from './labels';
import { foldForChart, OTHER } from './seriesColors';
import type { PerformanceFunnel, PerformanceTrend, SegmentDetail } from './types';

/** The four headline numbers, each with its change against the previous period and a sparkline of the trend. */
export function HeadlineCards({ trend, funnel, slots }: {
  trend: UseQueryResult<PerformanceTrend>;
  funnel: UseQueryResult<PerformanceFunnel>;
  /** Colour slot per segment, from the in-force book (seriesColors.assignSlots). */
  slots: Map<string, number>;
}) {
  const t = trend.data;
  const f = funnel.data;
  const error = trend.error ?? funnel.error;
  const cards: ReactNode[] = [];

  // A current period is only partly over: leaving it out keeps the sparkline from ending in a false drop.
  const settled = <T,>(values: T[]) => (t?.period.toDate ? values.slice(0, -1) : values);
  if (t?.current && t.previous) {
    const against = comparisonText(t.period);
    cards.push(
      <Card key="premium" title="Premium booked" value={compactMoney(t.current.gross)} exact={moneyText(String(t.current.gross))}
        detail={`New ${compactMoney(t.current.grossNew)} · Renewal ${compactMoney(t.current.grossRenewal)}${t.current.endorsements ? ` · incl. endorsements ${compactMoney(t.current.endorsements)}` : ''}`}
        change={<Change now={t.current.gross} before={t.previous.gross} against={against} />}
        spark={settled(t.series.map((b) => b.booked?.gross))} />,
      <Card key="policies" title="Policies booked" value={String(t.current.policies)}
        detail={t.splitDetail && <LobSplit details={t.splitDetail} level={t.splitLevel} total={t.current.policies} slots={slots} />}
        change={<Change now={t.current.policies} before={t.previous.policies} against={against} />}
        spark={settled(t.series.map((b) => b.booked?.policies))} />,
    );
  }
  if (f) {
    const rate = f.current.created ? f.current.issued / f.current.created : undefined;
    const before = f.previous.created ? f.previous.issued / f.previous.created : undefined;
    cards.push(
      <Card key="conversion" title="Lead → policy" value={rateText(rate)}
        detail={`${f.current.issued} of ${f.current.created} new leads so far`}
        change={<PointsChange now={rate} before={before} against={comparisonText(f.period)} />}
        spark={f.series.map((p) => (p.created ? p.issued / p.created : undefined))} />,
    );
  }
  if (t?.currentRetention && t.previousRetention) {
    const r = t.currentRetention;
    cards.push(
      <Card key="retention" title="Renewal retention" value={rateText(r.rate)}
        detail={`${r.renewed} of ${r.renewed + r.lost} renewals kept`}
        change={<PointsChange now={r.rate} before={t.previousRetention.rate} against={comparisonText(t.period)} />}
        spark={settled(t.series.map((b) => b.retention?.rate))} />,
    );
  }

  return (
    <section aria-label="How you're doing">
      {error && <Alert>{problemMessage(error)}</Alert>}
      {cards.length > 0 && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards}</div>}
      {!cards.length && (trend.isLoading || funnel.isLoading) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-40 animate-pulse rounded-xl bg-rail" />)}
        </div>
      )}
    </section>
  );
}

function Card({ title, value, exact, detail, change, spark }: {
  title: string;
  value: string;
  /** The full figure, for the tooltip when `value` is shortened. */
  exact?: string;
  detail?: ReactNode;
  change: ReactNode;
  spark: (number | undefined)[];
}) {
  return (
    <article className="flex min-w-0 flex-col gap-2 rounded-xl border border-line p-4">
      <h3 className="text-[13px] text-muted">{title}</h3>
      <p className="truncate text-2xl font-semibold tabular-nums" title={exact}>{value}</p>
      {change}
      {detail && <div className="min-w-0 text-[13px] text-muted">{detail}</div>}
      <div className="mt-auto"><Sparkline values={spark} /></div>
    </article>
  );
}

function Change({ now, before, against }: { now: number; before: number; against: string }) {
  const d = delta(now, before);
  return <DeltaPill direction={d.direction} amount={d.pct != null ? `${d.pct}%` : undefined} against={against} />;
}

function PointsChange({ now, before, against }: { now?: number; before?: number; against: string }) {
  const points = pointsDelta(now, before);
  if (points == null) return <span className="text-[13px] text-muted">No rate to compare {against}</span>;
  const direction = points > 0 ? 'up' : points < 0 ? 'down' : 'flat';
  return <DeltaPill direction={direction} amount={pointsText(points)} against={against} />;
}

/** A thin stacked bar of policies by segment (top four + Other) with a legend of counts and changes. */
function LobSplit({ details, level, total, slots }: {
  details: SegmentDetail[];
  level: PerformanceTrend['splitLevel'];
  total: number;
  slots: Map<string, number>;
}) {
  const c = useChartColors();
  const shown = foldForChart(details.filter((d) => d.policies || d.previousPolicies), 4, (d) => d.key, slots, (rest) => ({
    key: OTHER,
    policies: rest.reduce((n, r) => n + r.policies, 0),
    previousPolicies: rest.reduce((n, r) => n + r.previousPolicies, 0),
    gross: 0,
    previousGross: 0,
  }));
  if (!total) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {shown.filter((d) => d.policies).map((d) => (
          <span key={d.key} style={{ width: `${(d.policies / total) * 100}%`, backgroundColor: slotColor(c, slots.get(d.key)) }} />
        ))}
      </div>
      <ul className="flex flex-col gap-0.5">
        {shown.map((d) => {
          const change = d.policies - d.previousPolicies;
          return (
            <li key={d.key} className="flex min-w-0 items-center gap-1.5">
              <Swatch color={slotColor(c, slots.get(d.key))} />
              <span className="truncate text-ink" title={segmentLabel(level, d.key)}>{segmentLabel(level, d.key)}</span>
              <span className="ml-auto shrink-0 tabular-nums text-ink">{d.policies}</span>
              <span className="w-12 shrink-0 text-right tabular-nums">
                {change === 0 ? '±0' : `${change > 0 ? '+' : '−'}${Math.abs(change)}`}
                <span className="sr-only"> vs the previous period</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
