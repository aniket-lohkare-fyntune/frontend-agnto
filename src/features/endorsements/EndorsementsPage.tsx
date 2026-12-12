import { FilePenLine, Play, RefreshCw, Send, SlidersHorizontal, UserRoundPlus, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { mayLand, useLandingView } from '../../lib/landingView';
import { LOB } from '../../lib/enums';
import { date } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { FilterChips } from '../../ui/FilterChips';
import { PageHeader } from '../../ui/PageHeader';
import { RowActions } from '../../ui/RowActions';
import { SearchInput } from '../../ui/SearchInput';
import { PageSpinner } from '../../ui/Spinner';
import { AssignEndorsementSheet, SendEndorsementSheet, WithdrawEndorsementSheet, type Target } from './ActionSheets';
import { useEndorsementList, useEndorsementSummary } from './api';
import { AgeTag, rowFacts, StatusBadge } from './EndorsementBits';
import { EndorsementFilterSheet } from './EndorsementFilterSheet';
import { filterCount, isOpen, filtersToParams, LANDING_FALLBACKS, MIN_SEARCH, numberText, parseFilters, reasonsText, statusTabs, TABS } from './model';
import type { EndorsementFilters, EndorsementRow, EndorsementTab } from './types';

type Sheet = { kind: 'assign' | 'withdraw' | 'send'; row: EndorsementRow };

const targetOf = (r: EndorsementRow): Target => ({
  id: r.id,
  version: r.version,
  label: `${numberText(r)} · ${r.policyNumber ?? r.coverNoteNumber ?? ''} · ${r.customerName ?? ''}`.replace(/ · $/, ''),
  assigneeUserId: r.assigneeUserId,
  assigneeName: r.assigneeName,
});

/** The endorsement queue: Mine / Unassigned / All, filters in the URL, keyset "Load more". */
export function EndorsementsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const canRaise = can(PERMS.endorsementRaise);
  const canAssign = can(PERMS.endorsementAssign);
  // A raiser opens on Mine, unless it is empty and another tab isn't (see useLandingView); others on All.
  const baseTab: EndorsementTab = canRaise ? 'mine' : 'all';
  // Only a bare URL lands elsewhere: a tab, status, search or filter in it keeps the usual tab.
  const [bareUrl] = useState(() => mayLand(params));
  const landing = useLandingView(baseTab, !bareUrl || baseTab !== 'mine', LANDING_FALLBACKS);
  const defaultTab = landing.view;
  const filters = parseFilters(params, defaultTab);
  const query = filters.q ?? '';
  const [text, setText] = useState(query);
  const [filtering, setFiltering] = useState(false);
  const [sheet, setSheet] = useState<Sheet>();
  useEffect(() => setText((t) => (t.trim() === query ? t : query)), [query]);

  // SearchInput re-runs its timer when onSearch changes, so keep it stable and read the URL through a ref.
  const live = useRef({ params, setParams, defaultTab, settle: landing.settle });
  live.current = { params, setParams, defaultTab, settle: landing.settle };
  const write = useCallback((patch: Partial<EndorsementFilters>) => {
    const { params: current, setParams: update, defaultTab: fallback, settle } = live.current;
    settle(); // any change the user makes locks the tab on screen; a later landing pick must not switch it
    update(filtersToParams({ ...parseFilters(current, fallback), ...patch }, fallback), { replace: true });
  }, []);
  const search = useCallback((value: string) => {
    const { params: current, defaultTab: fallback } = live.current;
    if ((parseFilters(current, fallback).q ?? '') === value) return;
    write({ q: value || undefined });
  }, [write]);

  const list = useEndorsementList(filters, !landing.pending);
  const summary = useEndorsementSummary(filters.status);
  const tabCounts = summary.data && !summary.isPlaceholderData ? summary.data : undefined;
  const { offer } = landing;
  useEffect(() => {
    if (tabCounts) offer(TABS.map((t) => ({ value: t.value, count: tabCounts[t.value] })));
    else if (summary.failureCount > 0) offer([]); // first failed attempt: keep the usual tab rather than wait out retries
  }, [tabCounts, summary.failureCount, offer]);
  const rows = list.data?.pages.flatMap((p) => p.content) ?? [];
  const counted = !!summary.data && !summary.isPlaceholderData && !filters.lob && !filters.aged && !filters.q;
  const extra = filterCount(filters);
  const dirty = extra > 0 || !!filters.q;
  const shortSearch = !!filters.q && filters.q.length < MIN_SEARCH;
  const clearAll = () => { setText(''); write({ q: undefined, status: 'OPEN', lob: undefined, aged: undefined }); };

  const tabOptions = TABS.map((t) => ({ ...t, count: counted && summary.data ? summary.data[t.value] : undefined }));
  const open = (r: EndorsementRow) => navigate(`/endorsements/${r.id}`);
  const actions = (r: EndorsementRow) => {
    const work = r.editable;
    return (
      <RowActions
        label={`Endorsement ${numberText(r)} on ${r.policyNumber ?? 'policy'}`}
        actions={[
          { key: 'continue', label: work ? 'Continue' : 'View', icon: Play, onSelect: () => open(r) },
          { key: 'assign', label: 'Assign', icon: UserRoundPlus, onSelect: () => setSheet({ kind: 'assign', row: r }), hidden: !canAssign || !isOpen(r.status) },
          { key: 'send', label: 'Mark as sent', icon: Send, onSelect: () => setSheet({ kind: 'send', row: r }), hidden: !r.editable || r.status !== 'DRAFT' },
          { key: 'withdraw', label: 'Withdraw', icon: Undo2, danger: true, onSelect: () => setSheet({ kind: 'withdraw', row: r }), hidden: !work },
        ]}
      />
    );
  };

  return (
    <>
      <PageHeader
        title="Endorsements"
        subtitle="Mid-term changes the insurer makes to issued policies. Brocore records what the insurer's letter says."
        actions={
          <Button variant="ghost" onClick={() => { void list.refetch(); void summary.refetch(); }} loading={list.isRefetching && !list.isFetchingNextPage} aria-label="Refresh endorsements">
            <RefreshCw className="size-4" />
            <span className="hidden md:inline">Refresh</span>
          </Button>
        }
      />
      {summary.data && summary.data.aged > 0 && !(summary.data.withInsurerAged > 0) && (
        <p role="status" className="mb-4 flex flex-wrap items-center gap-x-3 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          <span>{summary.data.aged} {summary.data.aged === 1 ? 'endorsement has' : 'endorsements have'} been open for 30+ days.</span>
          {!filters.aged && <button type="button" className="font-semibold underline" onClick={() => write({ aged: true, status: 'OPEN', tab: 'all' })}>Show them</button>}
        </p>
      )}
      {summary.data && summary.data.withInsurerAged > 0 && (
        <p role="status" className="mb-4 flex flex-wrap items-center gap-x-3 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          <span>{summary.data.withInsurerAged} {summary.data.withInsurerAged === 1 ? 'endorsement has' : 'endorsements have'} been with the insurer for 30+ days.</span>
          {!(filters.aged && filters.status === 'WITH_INSURER') && <button type="button" className="font-semibold underline" onClick={() => write({ aged: true, status: 'WITH_INSURER', tab: 'all' })}>Show them</button>}
        </p>
      )}
      <div className="mb-5 flex flex-col gap-4">
        <FilterChips label="Queue" variant="underline" value={filters.tab} onChange={(v) => v && write({ tab: v })} options={tabOptions} />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchInput label="Search endorsements" placeholder="Endorsement or policy number, or customer name" clearLabel="Clear endorsement search"
            value={text} onChange={setText} onSearch={search} />
          <Button variant="secondary" className="self-start sm:self-auto" onClick={() => setFiltering(true)} aria-label={extra ? `More filters, ${extra} applied` : 'More filters'}>
            <SlidersHorizontal className="size-4" /> More filters{extra > 0 && <span className="tabular-nums">· {extra}</span>}
          </Button>
          {dirty && <Button variant="ghost" onClick={clearAll}>Clear filters</Button>}
        </div>
        {shortSearch && <p className="text-sm text-muted">Type at least {MIN_SEARCH} characters to search.</p>}
        <FilterChips label="Status" value={filters.status} onChange={(v) => write({ status: v })} options={statusTabs(filters.status)} />
        {filters.lob && (
          <p className="text-sm text-muted">Line of business: <span className="font-medium text-ink">{LOB[filters.lob] ?? filters.lob}</span>{' '}
            <button type="button" className="font-medium text-brand hover:underline" onClick={() => write({ lob: undefined })}>Remove</button></p>
        )}
      </div>

      <div className="min-h-64">
        {list.isLoading || landing.pending ? (
          <PageSpinner />
        ) : list.error && !list.data ? (
          <div className="flex flex-col items-start gap-3">
            <Alert>{problemMessage(list.error)}</Alert>
            <Button variant="secondary" onClick={() => void list.refetch()}>Try again</Button>
          </div>
        ) : !rows.length ? (
          <EmptyState icon={FilePenLine} title={dirty ? 'No endorsements match' : 'No endorsements in this view'}>
            {dirty ? 'Nothing fits the search and filters.' : 'Start one from a policy: open the ⋯ menu on an issued policy and choose Endorse.'}
            {dirty && <div className="mt-3"><Button variant="secondary" onClick={clearAll}>Clear filters</Button></div>}
          </EmptyState>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-xl border border-line xl:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-rail text-muted">
                  <tr>
                    {['Endorsement / policy', 'Customer', 'LOB / insurer', 'Reasons', 'Raised', 'Assigned to', 'Status', ''].map((h, i) => (
                      <th key={i} scope="col" className="px-4 py-3 font-medium">{h || <span className="sr-only">Actions</span>}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.id} className="cursor-pointer align-top hover:bg-rail/60" onClick={() => open(r)}>
                      <td className="px-4 py-4">
                        <Link to={`/endorsements/${r.id}`} onClick={(e) => e.stopPropagation()} className={`font-semibold hover:underline ${r.endorsementNumber ? '' : 'text-muted'}`}>
                          {numberText(r)}
                        </Link>
                        <p className="text-muted">{r.policyNumber ?? r.coverNoteNumber}</p>
                      </td>
                      <td className="px-4 py-4">{r.customerName}</td>
                      <td className="px-4 py-4"><p>{LOB[r.lob] ?? r.lob}</p><p className="text-muted">{r.insurerName}</p></td>
                      <td className="max-w-56 px-4 py-4">{reasonsText(r.reasons)}</td>
                      <td className="whitespace-nowrap px-4 py-4"><p>{date(r.raisedAt)}</p><p className="text-muted">{r.raisedByName}</p></td>
                      <td className="px-4 py-4">{r.assigneeName ?? <span className="text-muted">Unassigned</span>}</td>
                      <td className="px-4 py-4"><div className="flex flex-col items-start gap-1"><StatusBadge status={r.status} entryMode={r.entryMode} /><AgeTag days={r.ageingDays} aged={r.aged} /></div></td>
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>{actions(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line xl:hidden">
              {rows.map((r) => (
                <li key={r.id} className="flex cursor-pointer items-start gap-2 py-4" onClick={() => open(r)}>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/endorsements/${r.id}`} onClick={(e) => e.stopPropagation()} className={`font-semibold ${r.endorsementNumber ? '' : 'text-muted'}`}>{numberText(r)}</Link>
                      <StatusBadge status={r.status} entryMode={r.entryMode} />
                      <AgeTag days={r.ageingDays} aged={r.aged} />
                    </div>
                    <p className="text-sm">{r.customerName}</p>
                    <p className="text-sm text-muted">{rowFacts(r)}</p>
                    <p className="text-sm">{reasonsText(r.reasons)}</p>
                    <p className="text-sm text-muted">Raised {date(r.raisedAt)}{r.raisedByName && ` by ${r.raisedByName}`} · {r.assigneeName ?? 'Unassigned'}</p>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>{actions(r)}</div>
                </li>
              ))}
            </ul>
            {list.hasNextPage && (
              <div className="mt-5 flex justify-center">
                <Button variant="secondary" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>Load more</Button>
              </div>
            )}
            {list.error && <div className="mt-4"><Alert>{problemMessage(list.error)}</Alert></div>}
          </>
        )}
      </div>
      {filtering && <EndorsementFilterSheet filters={filters} onClose={() => setFiltering(false)} onApply={(patch) => { write(patch); setFiltering(false); }} />}
      {sheet?.kind === 'assign' && <AssignEndorsementSheet target={targetOf(sheet.row)} onClose={() => setSheet(undefined)} />}
      {sheet?.kind === 'send' && <SendEndorsementSheet target={targetOf(sheet.row)} onClose={() => setSheet(undefined)} />}
      {sheet?.kind === 'withdraw' && <WithdrawEndorsementSheet target={targetOf(sheet.row)} onClose={() => setSheet(undefined)} />}
    </>
  );
}
