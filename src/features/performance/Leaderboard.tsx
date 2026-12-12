import { ArrowDown, ArrowUp, Minus, Search, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth, useMe } from '../../lib/auth';
import { compactMoney, moneyText } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { EmptyState } from '../../ui/EmptyState';
import { controlClass } from '../../ui/TextInput';
import { LEADERBOARD_PAGE, useLeaderboard } from './api';
import { comparisonText, periodLabel, type PerformanceState, type RankBy } from './grain';
import { rateText } from './labels';
import type { Leaderboard as Board, LeaderRow } from './types';

const RANK_BY: { value: RankBy; label: string; permission: string }[] = [
  { value: 'PREMIUM', label: 'Premium', permission: PERMS.policyRead },
  { value: 'POLICIES', label: 'Policies', permission: PERMS.policyRead },
  { value: 'CONVERSION', label: 'Conversion', permission: PERMS.leadRead },
  { value: 'RETENTION', label: 'Retention', permission: PERMS.renewalWork },
];

/** Search shows once the team is bigger than one page. */
const SEARCH_FROM = LEADERBOARD_PAGE;

/**
 * Everyone the caller can see, ranked for the period on the server and paged ("Show more"). The caller's own row is
 * always shown, pinned under the list when it is not loaded. Tapping a person narrows the whole page to them.
 */
export function Leaderboard({ state, onRankBy, onPick }: {
  state: PerformanceState;
  onRankBy: (rankBy: RankBy) => void;
  onPick: (userId: string, name: string) => void;
}) {
  const { can } = useAuth();
  const me = useMe();
  const options = RANK_BY.filter((o) => can(o.permission));
  const rankBy = options.some((o) => o.value === state.rankBy) ? state.rankBy : options[0]?.value;
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 300);
  const board = useLeaderboard({ ...state, rankBy: rankBy ?? 'PREMIUM' }, q, !!rankBy);
  if (!rankBy) return null;

  const pages = board.data?.pages ?? [];
  const first: Board | undefined = pages[0];
  const rows = pages.flatMap((p) => p.rows);
  const mine = first?.me;
  const mineLoaded = !!mine && rows.some((r) => r.userId === mine.userId);

  return (
    <section aria-labelledby="board-title" className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="board-title" className="text-lg font-medium">Team leaderboard</h2>
          {first && (
            <p className="text-[13px] text-muted">
              {first.total} {first.total === 1 ? 'person' : 'people'} · {periodLabel(first.period.grain, first.period.from)}
              {first.period.toDate ? ' so far' : ''} · rank change {comparisonText(first.period)}
            </p>
          )}
        </div>
        {options.length > 1 && <ChipGroup label="Rank by" options={options} value={rankBy} onChange={onRankBy} />}
      </header>

      {(first?.total ?? 0) > SEARCH_FROM && (
        <div className="relative max-w-sm">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Find a person"
            aria-label="Find a person on the leaderboard" className={controlClass(false, 'pl-9')} />
        </div>
      )}

      {board.error && <Alert>{problemMessage(board.error)}</Alert>}
      {board.isLoading && <div className="h-48 animate-pulse rounded-lg bg-rail" />}
      {first && !rows.length && (
        <EmptyState icon={Trophy} title={q ? 'Nobody matches' : 'Nobody to rank yet'}>
          {q ? 'Try another name.' : 'People appear here once they are part of your team.'}
        </EmptyState>
      )}

      {first && rows.length > 0 && (
        <ol className="flex flex-col divide-y divide-line">
          {rows.map((r) => (
            <Row key={r.userId} row={r} board={first} self={r.userId === me.user.id} onPick={onPick} />
          ))}
        </ol>
      )}

      {board.hasNextPage && (
        <Button variant="secondary" className="self-start" loading={board.isFetchingNextPage} onClick={() => board.fetchNextPage()}>
          Show more
        </Button>
      )}

      {first && mine && !mineLoaded && !q && (
        <div className="border-t-2 border-line pt-2">
          <p className="mb-1 text-[13px] text-muted">You</p>
          <ol><Row row={mine} board={first} self onPick={onPick} /></ol>
        </div>
      )}
    </section>
  );
}

function Row({ row, board, self, onPick }: { row: LeaderRow; board: Board; self: boolean; onPick: (id: string, name: string) => void }) {
  const leader = board.leaderValue ?? 0;
  const share = row.eligible && leader > 0 && row.value != null ? row.value / leader : 0;
  return (
    <li>
      <button type="button" onClick={() => onPick(row.userId, row.name)}
        className={`grid w-full grid-cols-[2.25rem_auto_1fr_auto] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-rail ${self ? 'bg-brand-soft' : ''}`}
        aria-label={`${row.name}: ${row.rank ? `rank ${row.rank}` : 'not ranked'}, ${valueText(board, row)}. Show their performance`}>
        <span className="text-center text-lg font-semibold tabular-nums">{row.rank ?? '—'}</span>
        <Avatar name={row.name} size="sm" />
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="truncate font-medium" title={row.name}>{row.name}{self ? ' (you)' : ''}</span>
            <Movement row={row} />
          </span>
          <span className="h-1.5 rounded-full bg-rail">
            <span className="block h-1.5 rounded-full bg-brand" style={{ width: `${Math.max(share * 100, row.value ? 2 : 0)}%` }} />
          </span>
          <span className="truncate text-[13px] text-muted">{secondaryText(board, row)}</span>
        </span>
        <span className="text-right font-semibold tabular-nums" title={exactText(board, row)}>{valueText(board, row)}</span>
      </button>
    </li>
  );
}

/** Rank change against the previous period, in words as well as an arrow. */
function Movement({ row }: { row: LeaderRow }) {
  if (!row.rank) return null;
  if (!row.previousRank) return <span className="shrink-0 text-[13px] text-brand-strong">New</span>;
  const moved = row.previousRank - row.rank;
  if (moved === 0) {
    return <span className="inline-flex shrink-0 items-center text-[13px] text-muted"><Minus aria-hidden className="size-3" /><span className="sr-only">Same rank</span></span>;
  }
  const up = moved > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex shrink-0 items-center gap-0.5 text-[13px] ${up ? 'text-stage-done' : 'text-danger'}`}>
      <Icon aria-hidden className="size-3" />{Math.abs(moved)}
      <span className="sr-only">{up ? ' places up' : ' places down'}</span>
    </span>
  );
}

function valueText(b: Board, r: LeaderRow): string {
  if (!r.eligible) return '—';
  switch (b.rankBy) {
    case 'PREMIUM': return compactMoney(r.value ?? 0);
    case 'POLICIES': return String(r.value ?? 0);
    default: return rateText(r.value);
  }
}

function exactText(b: Board, r: LeaderRow): string | undefined {
  return b.rankBy === 'PREMIUM' && r.value != null ? moneyText(String(r.value)) : undefined;
}

function secondaryText(b: Board, r: LeaderRow): string {
  switch (b.rankBy) {
    case 'PREMIUM': return `${r.policies ?? 0} policies`;
    case 'POLICIES': return compactMoney(r.premium ?? 0);
    case 'CONVERSION':
      return r.eligible ? `${r.cohortIssued ?? 0} of ${r.cohortLeads ?? 0} leads` : `Too few to rank: ${r.cohortLeads ?? 0} of ${b.minCohort} leads`;
    case 'RETENTION': {
      const closed = (r.renewed ?? 0) + (r.renewalLost ?? 0);
      return r.eligible ? `${r.renewed ?? 0} of ${closed} renewals kept` : `Too few to rank: ${closed} of ${b.minRenewals} renewals`;
    }
  }
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}
