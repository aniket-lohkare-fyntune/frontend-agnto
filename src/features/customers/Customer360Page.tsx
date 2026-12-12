import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, ChevronRight, GitMerge, TriangleAlert } from 'lucide-react';
import { api, problemMessage, type Page } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { LOB, STAGE, type Stage } from '../../lib/enums';
import { date } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DetailPage } from '../../ui/DetailPage';
import { PageSpinner } from '../../ui/Spinner';
import { CustomerDetails } from '../leads/party/CustomerDetails';
import type { PartyDetail } from '../leads/types';
import type { CaseSummary } from '../cases/types';
import { useOverview, type Overview } from './api';
import { CustomerPoliciesTab } from './CustomerPolicies';
import { FamilyPanel } from './FamilyPanel';
import { MergeCustomersSheet } from './MergeCustomersSheet';
import { PossibleDuplicatesSheet } from './PossibleDuplicatesSheet';
import { PageControls } from './CustomerControls';
import { RecordDocuments } from '../documents/RecordDocuments';
import { ClaimMiniList } from '../claims/ClaimBits';
import { anyClaimsLob, useClaimAccess, useCustomerClaims } from '../claims/api';
import { ButtonLink } from '../../ui/Button';

export function Customer360Page() {
  const { customerId = '' } = useParams();
  return <CustomerWorkspace key={customerId} id={customerId} />;
}
function CustomerWorkspace({ id }: { id: string }) {
  const { can } = useAuth(); const claimAccess = useClaimAccess(); const query = useOverview(id); const [merging, setMerging] = useState(false); const [duplicates, setDuplicates] = useState(false);
  const customer = query.data?.customer;
  useEffect(() => { document.title = `${customer?.displayName ?? (query.error ? 'Customer unavailable' : 'Customer 360')} — brocore`; }, [customer?.displayName, query.error]);
  if (query.isLoading || query.error || !customer) return <>
    <Link to="/customers" className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-brand hover:underline"><ArrowLeft className="size-4" /> Customers</Link>
    {query.isLoading ? <PageSpinner /> : <Alert>{problemMessage(query.error)} <Button variant="secondary" onClick={() => query.refetch()}>Try again</Button></Alert>}
  </>;
  return <>
    <DetailPage backTo="/customers" backLabel="Customers" title={customer.displayName}
      avatar={<Avatar name={customer.displayName} size="lg" />}
      subtitle={<>{customer.type === 'PERSON' ? 'Individual' : 'Company'} · {customer.mobile ? <a href={`tel:${customer.mobile}`} className="font-medium text-brand hover:underline">{customer.mobile}</a> : customer.email ?? 'No contact details'}</>}
      actions={<>{claimAccess.report && anyClaimsLob() && <ButtonLink variant="secondary" to={`/claims/new?customerId=${id}`}>Record claim</ButtonLink>}{can(PERMS.partyMerge) && <Button variant="secondary" onClick={() => setMerging(true)}><GitMerge className="size-4" /> Merge customer</Button>}</>}
      titleAccessory={customer.possibleDuplicate && (
        <button type="button" onClick={() => setDuplicates(true)} aria-label="Review possible duplicates" className="rounded-full">
          <Badge tone="warn" className="cursor-pointer gap-1 underline-offset-2 hover:underline">
            <TriangleAlert aria-hidden className="size-3.5 shrink-0" /> Possible duplicate <ChevronRight aria-hidden className="size-3.5 shrink-0" />
          </Badge>
        </button>
      )}
      badges={customer.verified && <Badge tone="success">Identity verified</Badge>}
      tabs={[
        { id: 'overview', label: 'Overview', content: <OverviewTab id={id} overview={query.data} /> },
        { id: 'policies', label: 'Policies', content: <CustomerPoliciesTab id={id} /> },
        { id: 'family', label: customer.type === 'PERSON' ? 'Family & relationships' : 'Relationships', content: <FamilyPanel customer={customer} /> },
        { id: 'claims', label: 'Claims', hidden: !claimAccess.read, content: <CustomerClaims partyId={id} /> },
        { id: 'documents', label: 'Documents', content: <RecordDocuments path={`/customers/${id}`} canEdit={can(PERMS.partyUpdate)} /> },
        { id: 'opportunities', label: 'Leads & proposals', content: <CustomerOpportunities customer={customer} /> },
      ]} />
    {merging && <MergeCustomersSheet customer={customer} onClose={() => setMerging(false)} />}
    {duplicates && <PossibleDuplicatesSheet customer={customer} onClose={() => setDuplicates(false)} />}
  </>;
}

function OverviewTab({ id, overview }: { id: string; overview: Overview | undefined }) {
  return <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
    <section className="rounded-xl border border-line p-4 md:p-5">
      <h2 className="font-semibold">Customer details</h2>
      <div className="mt-4"><CustomerDetails partyId={id} /></div>
    </section>
    <PolicyPortfolioCard overview={overview} />
  </div>;
}

function PolicyPortfolioCard({ overview }: { overview: Overview | undefined }) {
  return <section className="flex h-full flex-col rounded-xl border border-line p-4 md:p-5">
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-semibold">Policy portfolio</h2>
      {overview?.policyCount != null && <span className="rounded-full bg-rail px-2.5 py-0.5 text-[13px] font-medium tabular-nums text-muted">{overview.policyCount} {overview.policyCount === 1 ? 'policy' : 'policies'}</span>}
    </div>
    {overview?.policyCount == null ? <p className="mt-3 text-sm text-muted">Policy access is required to view this summary.</p> : <>
      <dl className="mt-4 grid grid-cols-2 divide-x divide-line rounded-lg bg-rail/50">
        <div className="px-4 py-3"><dt className="text-[13px] text-muted">Proposer or insured</dt><dd className="mt-0.5 text-2xl font-semibold tabular-nums">{overview.policyCount}</dd></div>
        <div className="px-4 py-3"><dt className="text-[13px] text-muted">Renewals in 30 days</dt><dd className="mt-0.5 text-2xl font-semibold tabular-nums">{overview.renewalCount}</dd></div>
      </dl>
      <h3 className="mt-5 mb-1 text-sm font-semibold">Upcoming renewals</h3>
      {!overview.upcomingRenewals.length ? <p className="py-2 text-sm text-muted">No renewals due in the next 30 days.</p> : <ul className="divide-y divide-line">{overview.upcomingRenewals.map(p => <li key={p.id} className="py-3 text-sm"><Link className="font-medium text-brand hover:underline" to={`/policies/${p.id}`}>{p.policyNumber}</Link><p className="text-muted">{p.insurerName} · {p.coverEndsOn && date(p.coverEndsOn)}</p></li>)}</ul>}
    </>}
  </section>;
}

function CustomerOpportunities({ customer }: { customer: PartyDetail }) {
  const { can } = useAuth(); const [page, setPage] = useState(0);
  const query = useQuery({ queryKey: ['customers', customer.id, 'proposals', page], queryFn: () => api<Page<CaseSummary>>(`/customers/${customer.id}/proposals`, { query: { page, size: 25 } }), enabled: can(PERMS.caseRead) });
  return <div className="grid gap-6 md:grid-cols-2"><section><h2 className="mb-3 font-semibold">Leads</h2><ul className="divide-y divide-line">{customer.leads?.map(lead => <li key={lead.id} className="py-3"><Link className="text-sm font-medium text-brand hover:underline" to={`/leads/${lead.id}`}>{LOB[lead.lob]} · {STAGE[lead.stage as Stage] ?? lead.stage}</Link></li>)}</ul>{!customer.leads?.length && <p className="text-sm text-muted">No visible leads for this customer.</p>}</section><section><h2 className="mb-3 font-semibold">Proposals</h2>{!can(PERMS.caseRead) ? <p className="text-sm text-muted">Proposal access is required.</p> : query.isLoading ? <PageSpinner /> : query.error ? <Alert>{problemMessage(query.error)} <Button variant="secondary" onClick={() => query.refetch()}>Try again</Button></Alert> : <><ul className="divide-y divide-line">{query.data?.content.map(proposal => <li key={proposal.id} className="py-3 text-sm"><Link className="font-medium text-brand hover:underline" to={`/proposals/${proposal.id}`}>{proposal.caseReference}</Link><p className="text-muted">{LOB[proposal.lob]} · {proposal.stage.replaceAll('_', ' ').toLowerCase()}</p></li>)}</ul>{!query.data?.content.length && <p className="text-sm text-muted">No visible proposals for this customer.</p>}{query.data && query.data.totalPages > 1 && <PageControls {...query.data} page={page} onChange={setPage} />}</>}</section></div>;
}

function CustomerClaims({ partyId }: { partyId: string }) {
  const [page, setPage] = useState(0);
  const claims = useCustomerClaims(partyId, page);
  if (claims.isLoading) return <PageSpinner />;
  if (claims.error) return <Alert>{problemMessage(claims.error)} <Button variant="secondary" onClick={() => claims.refetch()}>Try again</Button></Alert>;
  return <>
    <ClaimMiniList rows={claims.data?.content ?? []} empty="No visible claims for this customer." />
    {claims.data && claims.data.totalPages > 1 && <PageControls {...claims.data} page={page} onChange={setPage} />}
  </>;
}
