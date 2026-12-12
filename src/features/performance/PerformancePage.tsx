import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useId, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { PERMS, useAuth, useMe } from '../../lib/auth';
import { LOB, LOB_GROUP, lobsByGroup } from '../../lib/enums';
import { ChipGroup } from '../../ui/ChipGroup';
import { SearchSelect, type SearchOption } from '../../ui/SearchSelect';
import { istDate } from '../today/mode';
import { usePortfolio, usePerformanceTrend, useFunnel } from './api';
import { ConversionFunnel } from './ConversionFunnel';
import {
  GRAINS, periodLabel, periodStart, readState, stepPeriod, writeState, type Grain, type PerformanceState, type PerformanceView,
} from './grain';
import { HeadlineCards } from './HeadlineCards';
import { Leaderboard } from './Leaderboard';
import { PortfolioSection } from './PortfolioSection';
import { PremiumTrend } from './PremiumTrend';
import { assignSlots } from './seriesColors';

const VIEWS: { value: PerformanceView; label: string }[] = [
  { value: 'PERIOD', label: 'Period' },
  { value: 'PORTFOLIO', label: 'Portfolio' },
];

/**
 * How the business is doing, in two views switched like Today's Plan / Recap. Period: headline numbers against the previous period, the premium trend,
 * the lead → policy funnel and, for managers, the team leaderboard. Portfolio: the in-force book today, which no
 * period changes. Every choice (the view too) lives in the URL so a view can be shared; each section loads, fails and
 * hides (without permission) on its own.
 */
export function PerformancePage() {
  const { can } = useAuth();
  const me = useMe();
  const [search] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const state = useMemo(() => readState(search), [search]);
  const ownerName = (location.state as { ownerName?: string } | null)?.ownerName;

  const policies = can(PERMS.policyRead);
  const renewals = can(PERMS.renewalWork);
  const leads = can(PERMS.leadRead);
  const trend = usePerformanceTrend(state, policies || renewals);
  const funnel = useFunnel(state, leads);
  const portfolio = usePortfolio(state, policies);

  const update = (patch: Partial<PerformanceState>, ownerLabel?: string) => {
    const next = { ...state, ...patch };
    navigate({ search: new URLSearchParams(writeState(next)).toString() },
      { state: next.owner ? { ownerName: ownerLabel ?? ownerName } : null });
  };

  // Colours follow the in-force book, so a segment keeps its colour across periods and measures.
  const slots = useMemo(() => assignSlots(
    (portfolio.data?.mix ?? []).map((m) => m.key),
    (trend.data?.splitDetail ?? []).map((d) => d.key),
  ), [portfolio.data, trend.data]);

  // Without policy read there is no book to show, so no switch either.
  const view = policies ? state.view : 'PERIOD';

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3 pb-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-brand">Performance</h1>
          <p className="text-sm text-muted">
            {view === 'PERIOD' ? 'How a period went against the one before, and how leads convert.' : 'Your book of business in force today.'}
          </p>
        </div>
        {policies && <ChipGroup label="Performance view" options={VIEWS} value={view} onChange={(v) => update({ view: v })} />}
      </header>

      <Controls state={state} onChange={update} period={view === 'PERIOD'} />

      {state.owner && (
        <div className="mb-4 flex">
          <span className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-full bg-brand-soft py-1 pr-1 pl-3 text-sm text-brand-strong">
            <span className="truncate">Viewing {ownerName ? `${ownerName}'s` : 'one person’s'} performance</span>
            <button type="button" onClick={() => update({ owner: undefined })} aria-label="Back to everyone"
              className="grid size-7 shrink-0 place-items-center rounded-full hover:bg-canvas">
              <X className="size-4" />
            </button>
          </span>
        </div>
      )}

      {view === 'PERIOD' ? (
        <div className="flex flex-col gap-6">
          <HeadlineCards trend={trend} funnel={funnel} slots={slots} />
          {policies && <PremiumTrend trend={trend} slots={slots} onSelect={(from) => update({ at: from })} />}
          {leads && <ConversionFunnel funnel={funnel} />}
          {me.teamScope && !state.owner && (
            <Leaderboard state={state} onRankBy={(rankBy) => update({ rankBy })}
              onPick={(userId, name) => update({ owner: userId }, name)} />
          )}
        </div>
      ) : (
        <PortfolioSection portfolio={portfolio} slots={slots} />
      )}
    </>
  );
}

/** The period stepper and size (left out on the Portfolio view) and the line of business picker. */
function Controls({ state, onChange, period = true }: {
  state: PerformanceState;
  onChange: (patch: Partial<PerformanceState>) => void;
  period?: boolean;
}) {
  const today = istDate(new Date());
  const current = periodStart(state.grain, today);
  const shown = state.at ?? current;
  const isCurrent = shown >= current;
  const step = (n: number) => {
    const next = stepPeriod(state.grain, shown, n);
    onChange({ at: next >= current ? undefined : next });
  };
  const chooseGrain = (grain: Grain) => {
    const at = state.at ? periodStart(grain, state.at) : undefined;
    onChange({ grain, at: at && at < periodStart(grain, today) ? at : undefined });
  };

  const lobOptions = useMemo(() => {
    const options: SearchOption[] = [];
    for (const [group, lobs] of lobsByGroup()) {
      options.push({ value: `group:${group}`, label: `All ${LOB_GROUP[group]}`, group: LOB_GROUP[group] });
      if (lobs.length > 1) {
        for (const lob of lobs) options.push({ value: `lob:${lob}`, label: LOB[lob], group: LOB_GROUP[group] });
      }
    }
    return options;
  }, []);
  const lobId = useId();
  const lobValue = state.lob ? `lob:${state.lob}` : state.group ? `group:${state.group}` : null;
  const chooseLob = (value: string | null) => {
    if (!value) return onChange({ group: undefined, lob: undefined });
    const [kind, key] = value.split(':');
    onChange(kind === 'group' ? { group: key, lob: undefined } : { lob: key, group: undefined });
  };

  return (
    <div className="mb-5 flex flex-col gap-3 border-b border-line pb-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
      {period && <ChipGroup label="Period size" options={GRAINS} value={state.grain} onChange={chooseGrain} />}
      <div className="flex flex-wrap items-center gap-3">
        {period && <div className="flex items-center gap-1" role="group" aria-label="Period">
          <button type="button" onClick={() => step(-1)} aria-label="Previous period"
            className="grid size-10 place-items-center rounded-full border border-line hover:bg-rail">
            <ChevronLeft className="size-4" />
          </button>
          <span aria-live="polite" className="min-w-[9.5rem] px-2 text-center text-sm font-medium tabular-nums">
            {periodLabel(state.grain, shown)}{isCurrent ? ' · so far' : ''}
          </span>
          <button type="button" onClick={() => step(1)} disabled={isCurrent} aria-label="Next period"
            className="grid size-10 place-items-center rounded-full border border-line hover:bg-rail disabled:opacity-40 disabled:hover:bg-transparent">
            <ChevronRight className="size-4" />
          </button>
        </div>}
        <div className="w-full sm:w-64">
          <label htmlFor={lobId} className="sr-only">Line of business</label>
          <SearchSelect id={lobId} value={lobValue} onChange={chooseLob} options={lobOptions} clearable
            placeholder="All lines of business" emptyText={(q) => `No line of business matches “${q}”`} />
        </div>
      </div>
    </div>
  );
}
