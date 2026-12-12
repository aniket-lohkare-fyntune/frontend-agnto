import { useQueries } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight, ChevronDown, Plus, Unlink } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api, problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { initials } from '../../lib/format';
import type { PartyDetail } from '../leads/types';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { FilterChips } from '../../ui/FilterChips';
import { PageSpinner } from '../../ui/Spinner';
import { useToast } from '../../ui/Toast';
import { useIsDesktop } from '../../ui/useIsDesktop';
import { RELATIONS, relationFrom, useCustomerMutation, useSuggestions, type FamilyBranch, type FamilyEdge, type FamilyNode, type Suggestion } from './api';
import { PageControls } from './CustomerControls';
import { CustomerPolicies } from './CustomerPolicies';
import { RelationshipSheet } from './RelationshipSheet';

export function FamilyPanel({ customer }: { customer: PartyDetail }) {
  const { can } = useAuth();
  const isDesktop = useIsDesktop();
  const [view, setView] = useState<'graph' | 'list'>('list');
  // Phones always get the list; the graph needs desktop width.
  const showGraph = isDesktop && view === 'graph';
  const [branches, setBranches] = useState([{ id: customer.id, page: 0 }]);
  const [selected, setSelected] = useState(customer.id);
  const [linking, setLinking] = useState(false);
  const [ending, setEnding] = useState<FamilyEdge>();
  const [banner, setBanner] = useState<string>();
  const queries = useQueries({ queries: branches.map(branch => ({ queryKey: ['customers', branch.id, 'family', branch.page], queryFn: () => api<FamilyBranch>(`/customers/${branch.id}/family`, { query: { page: branch.page } }) })) });
  const nodes = new Map<string, FamilyNode>(); const edges = new Map<string, FamilyEdge>();
  queries.forEach(query => { query.data?.nodes.forEach(n => nodes.set(n.customer.id, n)); query.data?.edges.forEach(e => edges.set(e.id, e)); });
  const member = nodes.get(selected);
  // Loaded so far: a branch with more pages makes the count a lower bound.
  const partial = queries.some(query => query.data?.hasMore);
  const edgeCount = `${edges.size}${partial ? '+' : ''}`;
  const directEdges = [...edges.values()].filter(edge => edge.fromPartyId === customer.id || edge.toPartyId === customer.id);
  const mutation = useCustomerMutation((edge: FamilyEdge) => api(`/parties/${customer.id}/relationships/${edge.id}`, { method: 'DELETE' }));
  const toast = useToast();
  const expand = (id: string, page = 0) => { if (!branches.some(b => b.id === id && b.page === page)) setBranches(previous => [...previous, { id, page }]); };
  const unlink = async () => { if (!ending) return; setBanner(undefined); try { await mutation.mutateAsync(ending); setEnding(undefined); setBranches([{ id: customer.id, page: 0 }]); setSelected(customer.id); toast('Relationship ended'); } catch (error) { setBanner(problemMessage(error)); } };
  return <div className="flex flex-col gap-5">
    <section aria-labelledby="relationship-heading" className="min-w-0 rounded-xl border border-line bg-canvas">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4">
        <div className="min-w-0">
          <h2 id="relationship-heading" className="flex items-center gap-2 font-semibold">Relationships <Badge>{edgeCount}</Badge></h2>
          <p className="mt-1 text-sm text-muted">Linked customers and how they are related.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {edges.size > 0 && (
            <div className="hidden md:block">
              <FilterChips label="Relationship view" variant="segmented" value={view} onChange={(next) => setView(next ?? 'list')}
                options={[{ value: 'list', label: 'List' }, { value: 'graph', label: 'Graph' }]} />
            </div>
          )}
          {can(PERMS.partyUpdate) && <Button onClick={() => setLinking(true)} className="shrink-0"><Plus className="size-4" /> Add relationship</Button>}
        </div>
      </header>
      {banner && <Alert>{banner}</Alert>}
      {queries[0]?.isLoading ? <PageSpinner /> : <>
        {queries.map((query, i) => query.error && <Alert key={i}>{problemMessage(query.error)} <Button variant="secondary" onClick={() => query.refetch()}>Try again</Button></Alert>)}
        {showGraph && nodes.size > 0 && (
          <div className="p-4">
            <p className="mb-3 text-sm text-muted">Select a member to view their policies and expand their relationships.</p>
            <FamilyGraph nodes={[...nodes.values()]} edges={[...edges.values()]} root={customer.id} selected={selected} onSelect={setSelected} />
          </div>
        )}
        {queries[0]?.data && edges.size === 0 && <p className="px-4 py-5 text-sm text-muted">No relationships recorded yet. Add a relationship or review a suggestion from a policy.</p>}
        {!showGraph && edges.size > 0 && <RelationshipList edges={[...edges.values()]} nodes={nodes} partial={partial} onSelect={setSelected} />}
        <div className="flex flex-wrap gap-2 px-4 empty:hidden [&:not(:empty)]:py-3">{member?.canOpen && !branches.some(b => b.id === selected) && nodes.size < 100 && <Button variant="secondary" onClick={() => expand(selected)}>Expand {member.customer.displayName}</Button>}
          {queries.map((query, i) => query.data?.hasMore && !branches.some(b => b.id === branches[i].id && b.page === branches[i].page + 1) && <Button key={`${branches[i].id}-${branches[i].page}`} variant="secondary" onClick={() => expand(branches[i].id, branches[i].page + 1)}>More links for {nodes.get(branches[i].id)?.customer.displayName}</Button>)}
        </div>
      </>}
    </section>
    {!queries[0]?.isLoading && <>
      {member?.canOpen && <section className="rounded-xl border border-line p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{member.customer.displayName}’s policies</h3><Link className="text-sm font-medium text-brand hover:underline" to={`/customers/${selected}`}>Open Customer 360</Link></div><CustomerPolicies key={selected} id={selected} /></section>}
      {nodes.size >= 100 && <p className="text-sm text-muted">Open a member’s Customer 360 to continue exploring this family.</p>}
      {can(PERMS.partyUpdate) && (
        <details className="group rounded-xl border border-line bg-canvas">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-rail [&::-webkit-details-marker]:hidden">
            <span>Manage direct relationships</span>
            <Badge>{directEdges.length}</Badge>
            <ChevronDown aria-hidden className="ml-auto size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="border-t border-line px-4">
            {directEdges.length ? (
              <ul className="divide-y divide-line">
                {directEdges.map(edge => {
                  const otherId = edge.fromPartyId === customer.id ? edge.toPartyId : edge.fromPartyId;
                  const name = nodes.get(otherId)?.customer.displayName ?? 'Restricted profile';
                  const relation = RELATIONS[relationFrom(edge, customer.id)];
                  return (
                    <li key={edge.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <div className="min-w-0">
                        <p className="break-words font-medium">{name}</p>
                        {relation && <p className="text-muted">{relation}</p>}
                      </div>
                      <Button variant="secondary" onClick={() => setEnding(edge)}>
                        <Unlink aria-hidden className="size-4" /> End relationship
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="py-3 text-sm text-muted">No direct relationships to manage.</p>}
          </div>
        </details>
      )}
    </>}
    <RelationshipSuggestions id={customer.id} />
    {linking && <RelationshipSheet customer={customer} onClose={() => setLinking(false)} />}
    <ConfirmDialog open={!!ending} title="End this relationship?" onClose={() => { if (!mutation.isPending) setEnding(undefined); }} actions={<><Button variant="secondary" disabled={mutation.isPending} onClick={() => setEnding(undefined)}>Keep relationship</Button><Button variant="danger" loading={mutation.isPending} onClick={unlink}>End relationship</Button></>}>The active link will be removed from both profiles. Relationship history and policies remain available.</ConfirmDialog>
  </div>;
}

/** Table on desktop, one row per link on phones; names select the member below, the arrow opens their Customer 360. */
function RelationshipList({ edges, nodes, partial, onSelect }: { edges: FamilyEdge[]; nodes: Map<string, FamilyNode>; partial: boolean; onSelect: (id: string) => void }) {
  const memberName = (node?: FamilyNode) => {
    const name = node?.customer.displayName ?? 'Restricted profile';
    return node?.canOpen ? (
      <button type="button" className="min-w-0 break-words text-left font-medium text-brand hover:underline"
        aria-label={`View ${name}`} onClick={() => onSelect(node.customer.id)}>{name}</button>
    ) : <span className="min-w-0 break-words text-muted">{name}</span>;
  };
  const openLink = (node?: FamilyNode) => node?.canOpen && (
    <Link to={`/customers/${node.customer.id}`} aria-label={`Open profile for ${node.customer.displayName}`} className="grid size-10 shrink-0 place-items-center rounded-lg text-brand hover:bg-brand-soft">
      <ArrowUpRight aria-hidden className="size-4" />
    </Link>
  );
  const relationOf = (edge: FamilyEdge) => {
    const relation = RELATIONS[relationFrom(edge, edge.toPartyId)];
    return relation ? `${relation} of` : edge.type.toLowerCase().replaceAll('_', ' ');
  };
  return (
    <>
      <ul className="divide-y divide-line md:hidden">
        {edges.map(edge => (
          <li key={edge.id} className="flex items-center gap-2 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1">
              {memberName(nodes.get(edge.fromPartyId))}
              <p className="mt-0.5 flex flex-wrap items-center gap-1 text-muted">{relationOf(edge)} {memberName(nodes.get(edge.toPartyId))}</p>
            </div>
            {openLink(nodes.get(edge.toPartyId))}
          </li>
        ))}
      </ul>
      <table className="hidden w-full table-fixed text-left text-sm md:table">
        <thead className="border-b border-line bg-rail text-muted">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">Customer</th>
            <th scope="col" className="px-4 py-3 font-medium">Relationship</th>
            <th scope="col" className="px-4 py-3 font-medium">Related customer</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {edges.map(edge => {
            const from = nodes.get(edge.fromPartyId);
            const to = nodes.get(edge.toPartyId);
            return (
              <tr key={edge.id} className="hover:bg-rail/40">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    {from?.customer.displayName && <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-medium text-brand">{initials(from.customer.displayName)}</span>}
                    {memberName(from)}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <Badge className="whitespace-normal!">{relationOf(edge)}</Badge>
                    <ArrowRight aria-hidden className="size-3 shrink-0 text-muted" />
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    {memberName(to)}
                    {openLink(to)}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p role="status" className="border-t border-line px-4 py-3 text-sm text-muted">
        Showing {edges.length} {partial ? 'loaded ' : ''}{edges.length === 1 ? 'relationship' : 'relationships'}
      </p>
    </>
  );
}

function FamilyGraph({ nodes, edges, root, selected, onSelect }: { nodes: FamilyNode[]; edges: FamilyEdge[]; root: string; selected: string; onSelect: (id: string) => void }) {
  const layout = useMemo(() => {
    const generations = new Map([[root, 0]]); const queue = [root];
    for (let i = 0; i < queue.length; i++) for (const edge of edges.filter(e => e.fromPartyId === queue[i] || e.toPartyId === queue[i])) {
      const other = edge.fromPartyId === queue[i] ? edge.toPartyId : edge.fromPartyId;
      if (generations.has(other)) continue;
      const delta = edge.type === 'PARENT_OF' ? (edge.fromPartyId === queue[i] ? 1 : -1) : 0;
      generations.set(other, generations.get(queue[i])! + delta); queue.push(other);
    }
    const levels = [...new Set(nodes.map(n => generations.get(n.customer.id) ?? 0))].sort((a, b) => a - b);
    const width = Math.max(720, ...levels.map(level => nodes.filter(n => (generations.get(n.customer.id) ?? 0) === level).length * 230));
    const positions = new Map<string, { x: number; y: number }>();
    levels.forEach((level, row) => { const group = nodes.filter(n => (generations.get(n.customer.id) ?? 0) === level); group.forEach((node, col) => positions.set(node.customer.id, { x: (col + 0.5) * width / group.length, y: row * 175 + 75 })); });
    return { width, height: Math.max(180, levels.length * 175), positions };
  }, [nodes, edges, root]);
  return <div className="hidden overflow-auto rounded-xl border border-line bg-rail/40 md:block" role="region" aria-label="Family relationship graph" tabIndex={0}><div className="relative" style={{ width: layout.width, height: layout.height }}>
    <svg className="absolute inset-0" width={layout.width} height={layout.height} aria-hidden="true">{edges.map(edge => { const from = layout.positions.get(edge.fromPartyId), to = layout.positions.get(edge.toPartyId); if (!from || !to) return null; const same = from.y === to.y; const mid = same ? from.y + 68 : (from.y + to.y) / 2; return <g key={edge.id}><path d={same ? `M${from.x},${from.y + 36} V${mid} H${to.x} V${to.y + 36}` : `M${from.x},${from.y} V${mid} H${to.x} V${to.y}`} fill="none" className="stroke-brand/35" strokeWidth={2} /><text x={(from.x + to.x) / 2} y={mid - 7} textAnchor="middle" className="fill-muted text-[11px]">{edge.type === 'PARENT_OF' ? 'Parent → child' : edge.type.toLowerCase().replaceAll('_', ' ')}</text></g>; })}</svg>
    {nodes.map(node => { const position = layout.positions.get(node.customer.id)!; return <button type="button" key={node.customer.id} disabled={!node.canOpen} onClick={() => onSelect(node.customer.id)} aria-pressed={selected === node.customer.id} aria-label={`${node.customer.displayName}${node.canOpen ? ', view policies' : ', restricted profile'}`} className={`absolute flex min-h-20 w-48 -translate-x-1/2 -translate-y-1/2 flex-col justify-center rounded-xl border bg-canvas px-3 py-2 text-left shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-default disabled:bg-rail ${selected === node.customer.id ? 'border-brand ring-1 ring-brand' : 'border-line hover:border-brand'}`} style={{ left: position.x, top: position.y }}><span className="break-words text-sm font-semibold">{node.customer.displayName}</span><span className="mt-1 text-xs text-muted">{node.customer.id === root ? 'Current customer' : !node.canOpen ? 'Restricted profile' : node.customer.mobile ?? 'View policies'}</span></button>; })}
  </div></div>;
}

function RelationshipSuggestions({ id }: { id: string }) {
  const { can } = useAuth(); const toast = useToast();
  const [page, setPage] = useState(0); const [chosen, setChosen] = useState<{ suggestion: Suggestion; accept: boolean }>(); const [error, setError] = useState<string>();
  const query = useSuggestions(id, page);
  const mutation = useCustomerMutation(({ suggestion, accept }: { suggestion: Suggestion; accept: boolean }) => api(`/customers/${id}/relationship-suggestions/${suggestion.insuredItemId}`, { method: 'POST', body: { relationCode: suggestion.relationCode, sourceVersion: suggestion.sourceVersion, accept } }));
  const review = async () => { if (!chosen) return; setError(undefined); try { await mutation.mutateAsync(chosen); setChosen(undefined); setPage(0); toast(chosen.accept ? 'Family relationship confirmed' : 'Suggestion dismissed'); } catch (e) { setError(problemMessage(e)); } };
  return <section className="border-t border-line pt-4"><h3 className="font-semibold">Relationships suggested by policies</h3><p className="mt-1 text-sm text-muted">Review recorded policy relationships before adding them to the family tree.</p>
    {query.isLoading ? <PageSpinner /> : query.error ? <Alert>{problemMessage(query.error)} <Button variant="secondary" onClick={() => query.refetch()}>Try again</Button></Alert> : <>
      {!query.data?.content.length && <p className="mt-3 text-sm text-muted">No missing relationships to review.</p>}
      <ul className="mt-3 divide-y divide-line">{query.data?.content.map(s => <li key={`${s.insuredItemId}-${s.relationCode}`} className="py-3 text-sm"><p><strong>{s.memberName}</strong> is recorded as <strong>{s.relationLabel.toLowerCase()}</strong> of {s.proposerName}.</p><Link className="text-brand hover:underline" to={s.phase === 'POLICY' ? `/policies/${s.caseId}` : `/cases/${s.caseId}`}>{s.reference}</Link>{s.previouslyEnded && <p className="mt-1 text-warning">A relationship between these customers was previously ended. Confirm before restoring it.</p>}{!s.relation && <p className="mt-1 text-muted">Extended relationship: resolve the family connections manually.</p>}{can(PERMS.partyUpdate) && <div className="mt-2 flex gap-2"><Button variant="secondary" disabled={!s.relation} onClick={() => { setError(undefined); setChosen({ suggestion: s, accept: true }); }}>Confirm relationship</Button><Button variant="ghost" onClick={() => { setError(undefined); setChosen({ suggestion: s, accept: false }); }}>Dismiss</Button></div>}</li>)}</ul>
      {query.data && query.data.totalPages > 1 && <PageControls {...query.data} page={page} onChange={setPage} />}
    </>}
    <ConfirmDialog open={!!chosen} title={chosen?.accept ? 'Confirm this family relationship?' : 'Dismiss this suggestion?'} onClose={() => { if (!mutation.isPending) setChosen(undefined); }} actions={<><Button variant="secondary" disabled={mutation.isPending} onClick={() => setChosen(undefined)}>Cancel</Button><Button loading={mutation.isPending} onClick={review}>{chosen?.accept ? 'Add family relationship' : 'Dismiss suggestion'}</Button></>}>{chosen && <p>{chosen.suggestion.memberName} · {chosen.suggestion.relationLabel} of {chosen.suggestion.proposerName}. Source: {chosen.suggestion.reference}.</p>}{error && <Alert>{error}</Alert>}</ConfirmDialog>
  </section>;
}
