import { ChevronRight, UserRoundSearch } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { LOB, STAGE, type Lob, type Stage } from '../../lib/enums';
import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/EmptyState';
import { PageSpinner } from '../../ui/Spinner';
import { usePartyLeads, usePartySearch } from './api';

/** Search is by customer: find the person, then pick which of their leads to open. */
export function CustomerResults({ q }: { q: string }) {
  const { data = [], isLoading } = usePartySearch(q);
  const [openId, setOpenId] = useState<string>();

  if (q.trim().length < 2) return <p className="py-6 text-center text-sm text-muted">Type at least 2 characters</p>;
  if (isLoading) return <PageSpinner />;
  if (!data.length)
    return (
      <EmptyState icon={UserRoundSearch} title={`No customers match “${q}”`}>
        Check the spelling or search by mobile number.
      </EmptyState>
    );

  return (
    <ul className="divide-y divide-line">
      {data.map((p) => (
        <li key={p.id}>
          <button type="button" onClick={() => setOpenId(openId === p.id ? undefined : p.id)} className="flex w-full items-center gap-3 py-3 text-left" aria-expanded={openId === p.id}>
            <Avatar name={p.displayName} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{p.displayName}</span>
              <span className="block text-sm text-muted">{p.mobile ?? p.email ?? '—'}</span>
            </span>
            <ChevronRight className={`size-4 text-muted transition-transform ${openId === p.id ? 'rotate-90' : ''}`} />
          </button>
          {openId === p.id && <PartyLeads partyId={p.id} />}
        </li>
      ))}
    </ul>
  );
}

function PartyLeads({ partyId }: { partyId: string }) {
  const { data, isLoading } = usePartyLeads(partyId);
  if (isLoading) return <p className="pb-3 pl-12 text-sm text-muted">Loading leads…</p>;
  if (!data?.length) return <p className="pb-3 pl-12 text-sm text-muted">No leads for this customer yet.</p>;
  return (
    <ul className="pb-3 pl-12">
      {data.map((l) => (
        <li key={l.id}>
          <Link to={`/leads/${l.id}`} className="flex justify-between rounded-lg px-3 py-2 text-sm hover:bg-brand-soft">
            <span className="font-medium text-brand">{LOB[l.lob as Lob]}</span>
            <span className="text-muted">{STAGE[l.stage as Stage] ?? l.stage}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
