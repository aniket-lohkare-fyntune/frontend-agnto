import { CalendarX } from 'lucide-react';
import type { ReactNode } from 'react';
import { problemMessage } from '../../lib/api';
import { compactMoney, moneyText } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { DeltaPill, type Direction } from '../../ui/charts/DeltaPill';
import { EmptyState } from '../../ui/EmptyState';
import { PageSpinner } from '../../ui/Spinner';
import { PerformanceLink } from '../performance/PerformanceLink';
import { useRecap } from './api';
import { avgText } from './recapLabels';
import { RecapScoreboard } from './RecapScoreboard';
import type { DashboardRecap, RecapMetric, RecapMetricKey } from './types';

/** IST calendar date as YYYY-MM-DD (en-CA formats that way). */
const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

/** Today against the previous 6 days' average: "Up 50% vs 6-day avg 12"; "New" when the average is zero. */
function VsAverage({ total, average, unit = '' }: { total: number; average: number; unit?: string }) {
  const direction: Direction = total === average ? 'flat' : average === 0 ? 'new' : total > average ? 'up' : 'down';
  const pct = average ? `${Math.round((Math.abs(total - average) / average) * 100)}%` : undefined;
  return <DeltaPill direction={direction} amount={pct} against={`vs 6-day avg ${avgText(average)}${unit}`} />;
}

function HeroCard({ title, value, exact, change, detail }: { title: string; value: string; exact?: string; change: ReactNode; detail?: ReactNode }) {
  return (
    <article className="flex min-w-0 flex-col gap-2 rounded-xl border border-line p-4">
      <h3 className="text-[13px] text-muted">{title}</h3>
      <p className="truncate text-3xl font-semibold" title={exact}>{value}</p>
      {change}
      {detail && <p className="text-[13px] text-muted">{detail}</p>}
    </article>
  );
}

/** The day's three headline figures: calls made, policies issued and premium collected. */
function HeroCards({ recap }: { recap: DashboardRecap }) {
  const find = (key: RecapMetricKey): RecapMetric | undefined =>
    recap.sections.flatMap((s) => s.metrics).find((m) => m.key === key);
  const calls = find('CALLS');
  const issued = find('ISSUED');
  const collected = find('COLLECTED');
  const you = (text: ReactNode) => (recap.teamScope ? <>by you: {text}</> : undefined);
  const cards = [
    calls && (
      <HeroCard key="calls" title="Calls" value={String(calls.total)}
        change={<VsAverage total={calls.total} average={calls.average} />} detail={you(calls.mine)} />
    ),
    issued && (
      <HeroCard key="issued" title="Policies issued" value={String(issued.total)}
        change={<VsAverage total={issued.total} average={issued.average} />}
        detail={<>
          {issued.total === 0 && !!issued.endorsementAmount
            ? <>0 issued · endorsements {compactMoney(issued.endorsementAmount)}</>
            : <>
              {issued.totalAmount != null && <>{compactMoney(issued.totalAmount)} premium</>}
              {!!issued.endorsementAmount && <span className="text-[13px] text-muted"> (incl. endorsements {compactMoney(issued.endorsementAmount)})</span>}
            </>}
          {recap.teamScope && <>{(issued.totalAmount != null || issued.total === 0) && ' · '}by you: {issued.mine}</>}
        </>} />
    ),
    collected?.totalAmount != null && (
      <HeroCard key="collected" title="Collected" value={compactMoney(collected.totalAmount)} exact={moneyText(String(collected.totalAmount))}
        change={<VsAverage total={collected.total} average={collected.average} unit=" payments" />}
        detail={<>
          {collected.total} {collected.total === 1 ? 'payment' : 'payments'}
          {recap.teamScope && <> · by you: {compactMoney(collected.mineAmount ?? 0)}</>}
        </>} />
    ),
  ].filter(Boolean);
  if (!cards.length) return null;
  return (
    <div role="group" aria-label="Day at a glance" className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 [&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-span-1">
      {cards}
    </div>
  );
}

export function RecapView() {
  const recap = useRecap(istToday());
  if (recap.isLoading) return <PageSpinner />;
  if (recap.error) return <Alert>{problemMessage(recap.error)}</Alert>;
  if (!recap.data) return null;
  const data = recap.data;
  const empty = data.sections.every((s) => s.metrics.every((m) => m.total === 0 && (m.totalAmount ?? 0) === 0));

  return (
    <>
      <p className="-mt-2 flex flex-wrap items-baseline justify-between gap-2 pb-4 text-[15px]">
        Here&apos;s your day so far
        <PerformanceLink />
      </p>
      {empty ? (
        <EmptyState icon={CalendarX} title="Nothing logged yet today">
          Switch to Plan to see what&apos;s due.
        </EmptyState>
      ) : (
        <>
          <HeroCards recap={data} />
          <RecapScoreboard recap={data} />
        </>
      )}
    </>
  );
}
