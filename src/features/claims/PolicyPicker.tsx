import { useQuery } from '@tanstack/react-query';
import { FileSearch } from 'lucide-react';
import { useCallback, useState } from 'react';
import { api, problemMessage, type Page } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { CASE_STAGE, LOB } from '../../lib/enums';
import { plainDate } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { EmptyState } from '../../ui/EmptyState';
import { SearchInput } from '../../ui/SearchInput';
import { PageSpinner } from '../../ui/Spinner';
import type { PolicySummary } from '../policies/types';
import { claimsEnabledFor } from './api';

/**
 * Finds an issued or cancelled policy by its number, the customer's name or mobile, or the vehicle's registration.
 * A policy of a LOB that claims are not switched on for is listed but cannot be chosen.
 */
export function PolicyPicker({ onPick, lob, initialQuery = '' }: { onPick: (policy: PolicySummary) => void; lob?: string; initialQuery?: string }) {
  const { can } = useAuth();
  const [text, setText] = useState(initialQuery);
  const [q, setQ] = useState(initialQuery);
  const search = useCallback((v: string) => setQ(v), []);
  const found = useQuery({
    queryKey: ['claims', 'policy-picker', q, lob ?? ''],
    queryFn: ({ signal }) => api<Page<PolicySummary>>('/policies', { query: { q, lob, size: 8 }, signal }),
    enabled: q.length >= 2 && can(PERMS.policyRead),
  });
  const rows = found.data?.content ?? [];
  return (
    <div className="flex flex-col gap-3">
      <SearchInput label="Find the policy" placeholder="Policy number, customer name or mobile, vehicle number" clearLabel="Clear policy search"
        value={text} onChange={setText} onSearch={search} />
      {!can(PERMS.policyRead) && <p className="text-sm text-muted">You need policy access to select an issued policy before recording a claim.</p>}
      {found.isFetching && <PageSpinner />}
      {found.error && <Alert>{problemMessage(found.error)}</Alert>}
      {can(PERMS.policyRead) && q.length < 2 && (
        q ? <p role="status" className="text-sm text-muted">Enter at least 2 characters to search.</p>
          : <EmptyState icon={FileSearch} title="Search for the policy">Find the issued policy by policy number, customer name or mobile, or vehicle number.</EmptyState>
      )}
      {q.length >= 2 && found.isFetched && !found.isFetching && !found.error && !rows.length && (
        <div role="status">
          <EmptyState icon={FileSearch} title={`No policy matches “${q}”`}>Try another policy number, customer name or mobile, or vehicle number.</EmptyState>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line" aria-label="Matching policies">
          {rows.map((p) => {
            const enabled = claimsEnabledFor(p.lob);
            return (
              <li key={p.id}>
                <button type="button" disabled={!enabled} onClick={() => onPick(p)}
                  className="flex min-h-14 w-full flex-col gap-0.5 px-4 py-3 text-left enabled:hover:bg-rail disabled:opacity-60">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{p.policyNumber}</span>
                    {p.stage === 'CANCELLED' && <Badge tone="danger">{CASE_STAGE.CANCELLED ?? 'Cancelled'}</Badge>}
                  </span>
                  <span className="text-sm">{p.proposerName}</span>
                  <span className="text-sm text-muted">
                    {[p.insurerName, LOB[p.lob] ?? p.lob, p.registrationNumber, p.coverStartsOn && `${plainDate(p.coverStartsOn)} – ${plainDate(p.coverEndsOn)}`].filter(Boolean).join(' · ')}
                  </span>
                  {!enabled && <span className="text-[13px] text-warn">Claims aren’t switched on for {LOB[p.lob] ?? p.lob} yet.</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
