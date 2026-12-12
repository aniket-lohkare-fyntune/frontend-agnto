import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { GitMerge, UserRound } from 'lucide-react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import type { PartyType } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Field } from '../../ui/Field';
import { PageHeader } from '../../ui/PageHeader';
import { DEFAULT_PERIOD } from '../../lib/period';
import { PeriodSummary } from '../../ui/PeriodSummary';
import { Select } from '../../ui/SelectField';
import { PageSpinner } from '../../ui/Spinner';
import { useCustomers, useCustomerSummary } from './api';
import { CustomerSearch, PageControls } from './CustomerControls';
import { MergeCustomersSheet } from './MergeCustomersSheet';
import { ContactButtons } from '../leads/ContactButtons';

export function CustomersPage() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [type, setType] = useState<PartyType>();
  const [page, setPage] = useState(0);
  const [merging, setMerging] = useState(false);
  const search = useCallback((value: string) => { setQ(value); setPage(0); }, []);
  const query = useCustomers(q, type, page);
  const summary = useCustomerSummary(DEFAULT_PERIOD);
  const kpi = summary.data;
  useEffect(() => { document.title = 'Customers — brocore'; }, []);
  return <>
    <PageHeader title="Customers" subtitle="Customer profiles, policy portfolios and family relationships." actions={can(PERMS.partyMerge) && <Button variant="secondary" onClick={() => setMerging(true)}><GitMerge className="size-4" /> Merge customers</Button>} />
    {summary.error && !kpi && <div className="mb-5"><Alert>{problemMessage(summary.error)}</Alert></div>}
    {/* Portfolio facts rather than filters, so they stay one line of text. */}
    {kpi && <PeriodSummary title={`${kpi.total} customers`} items={[
      ...(kpi.withInForcePolicy != null ? [{ value: kpi.withInForcePolicy, label: 'with a policy in force' }] : []),
      ...(kpi.singlePolicy != null ? [{ value: kpi.singlePolicy, label: 'with a single policy' }] : []),
      { value: kpi.created, label: 'added this month' },
    ]} />}
    <div className="mb-5 grid gap-3 md:grid-cols-[1fr_14rem]"><CustomerSearch onSearch={search} /><Field label="Customer type" htmlFor="customer-type"><Select<PartyType | 'ALL'> id="customer-type" value={type ?? 'ALL'} options={[{ value: 'ALL', label: 'All customers' }, { value: 'PERSON', label: 'Individuals' }, { value: 'ORGANISATION', label: 'Company' }]} onChange={value => { setType(value === 'ALL' ? undefined : value ?? undefined); setPage(0); }} /></Field></div>
    {query.isLoading ? <PageSpinner /> : query.error ? <Alert>{problemMessage(query.error)} <Button variant="secondary" onClick={() => query.refetch()}>Try again</Button></Alert> : query.data?.content.length ? <>
      <ul className="divide-y divide-line border-y border-line">{query.data.content.map(p => <li key={p.id} className="flex items-center gap-2 pr-2"><Link to={`/customers/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-4 hover:bg-rail focus-visible:outline-2 focus-visible:outline-brand"><Avatar name={p.displayName} size="sm" /><div className="min-w-0 flex-1"><p className="break-words font-semibold">{p.displayName}</p><p className="break-words text-sm text-muted">{p.mobile ?? p.email ?? 'No contact details'} · {p.type === 'PERSON' ? 'Individual' : 'Company'}</p></div>{p.possibleDuplicate && <Badge tone="warn">Possible duplicate</Badge>}</Link><ContactButtons mobile={p.mobile} /></li>)}</ul>
      <PageControls {...query.data} page={page} onChange={setPage} />
    </> : <EmptyState icon={UserRound} title={q ? 'No matching customers' : 'No customers yet'}>{q ? 'Try another name, mobile number or email.' : 'Customers appear here once a policy is issued to them, as proposer or insured member.'}</EmptyState>}
    {merging && <MergeCustomersSheet onClose={() => setMerging(false)} />}
  </>;
}
