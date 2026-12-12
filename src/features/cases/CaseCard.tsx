import { ChevronRight, FilePlus2, FileText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { CASE_STAGE, LOB } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { useToast } from '../../ui/Toast';
import { Spinner } from '../../ui/Spinner';
import { useCaseDetails, useFormDefinition, useLeadCases, useWithdrawOpen } from './api';
import { caseStatusLine } from './outcome';
import { draftLeft, pendingText, stageTone } from './progress';
import type { CaseSummary } from './types';
import { productText } from './ProductName';

const OPEN_STAGES = ['PROPOSAL_IN_PROGRESS', 'PROPOSAL_SUBMITTED', 'UNDER_REVIEW'];

/** Where a case opens: drafts in the form, everything else in its case sheet (stage, requirements, history). */
export const casePath = (c: { id: string; stage: string }) => (c.stage === 'PROPOSAL_IN_PROGRESS' ? `/cases/${c.id}` : `/proposals/${c.id}`);

/** One case: reference, insurer, product, stage, and what is pending ("Draft · 3 sections left"). */
export function CaseCard({ summary: c, left, showCustomer, returnTo, won }: { summary: CaseSummary; left?: number; showCustomer?: boolean; returnTo?: string; won?: boolean }) {
  const pending = pendingText(c.stage, left, c.stageChangedAt);
  // "Returned: Documents missing" / "Under review · 2 requirements pending with customer".
  const status = caseStatusLine(c);
  return (
    <li>
      <Link
        to={casePath(c)}
        state={returnTo ? { returnTo } : undefined}
        className="flex min-h-16 items-center gap-3 rounded-xl border border-line bg-canvas p-4 hover:border-brand/50 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand" aria-hidden>
          <FileText className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="font-semibold">{showCustomer && c.proposerName ? c.proposerName : c.insurerName}</p>
            <Badge tone={stageTone(c.stage)}>{CASE_STAGE[c.stage] ?? c.stage}</Badge>
            {won && <Badge tone="brand">{c.policyNumber ? `Won · Policy ${c.policyNumber}` : 'Won'}</Badge>}
          </div>
          <p className="truncate text-sm text-muted">
            {[showCustomer ? c.insurerName : undefined, [productText(c.productName, c.productNameInCatalogue), c.variantName].filter(Boolean).join(' '), showCustomer ? LOB[c.lob] : undefined].filter(Boolean).join(' · ')}
          </p>
          {status && (
            <p className={`mt-0.5 truncate text-[13px] font-semibold ${status.tone === 'danger' ? 'text-danger' : status.tone === 'warn' ? 'text-warn' : 'text-brand-strong'}`}>{status.text}</p>
          )}
          <p className="mt-0.5 text-[13px] text-muted">
            <span className="tabular-nums">{c.caseReference}</span> · {pending}
          </p>
        </div>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

/** Sections left per draft, from the drafts' details (fetched once and shared with the form's cache). */
export function useDraftProgress(cases: CaseSummary[] | undefined, lobHint?: string) {
  const drafts = useMemo(() => (cases ?? []).filter((c) => c.stage === 'PROPOSAL_IN_PROGRESS'), [cases]);
  const details = useCaseDetails(drafts.map((d) => d.id));
  // Drafts on one lead share its LOB; on Today they may differ, so each LOB's form is loaded as needed.
  const lobs = [...new Set(drafts.map((d) => d.lob))];
  const first = useFormDefinition(lobHint ?? lobs[0], 'PROPOSAL');
  const second = useFormDefinition(lobHint ? undefined : lobs[1], 'PROPOSAL');
  const third = useFormDefinition(lobHint ? undefined : lobs[2], 'PROPOSAL');
  const defs = [first.data, second.data, third.data].filter(Boolean);
  const left = new Map<string, number | undefined>();
  drafts.forEach((d, i) => left.set(d.id, draftLeft(defs.find((f) => f!.lob === d.lob), details[i]?.data)));
  return left;
}

/** The lead's proposals, shown on the lead sheet (story S5.6). Renders nothing until there is one. */
export function LeadCases({ leadId, lob, wonRecordId, onStart }: { leadId: string; lob: string; /** The policy that won the lead (`wonInsuranceRecordId`). */ wonRecordId?: string | null; onStart?: () => void }) {
  const location = useLocation();
  const { can } = useAuth();
  const toast = useToast();
  const withdrawOpen = useWithdrawOpen(leadId);
  const [confirming, setConfirming] = useState(false);
  const cases = useLeadCases(leadId);
  const left = useDraftProgress(cases.data, lob);
  if (cases.isLoading)
    return (
      <p className="flex items-center gap-2 text-sm text-muted" role="status">
        <Spinner className="size-4" /> Loading proposals…
      </p>
    );
  if (cases.error) return <Alert>{problemMessage(cases.error)}</Alert>;
  if (!cases.data?.length) return null;
  const winner = wonRecordId ? cases.data.find((c) => c.id === wonRecordId) : undefined;
  const stillOpen = winner ? cases.data.filter((c) => c.id !== winner.id && OPEN_STAGES.includes(c.stage)).length : 0;
  const canWithdraw = can(PERMS.caseSubmit);
  const withdrawOthers = async () => {
    try {
      const r = await withdrawOpen.mutateAsync({ exceptCaseId: winner?.id, reasonCode: 'ANOTHER_CASE_ISSUED' });
      toast(r.withdrawn === 1 ? '1 proposal withdrawn' : `${r.withdrawn} proposals withdrawn`);
      setConfirming(false);
    } catch (e) {
      toast(problemMessage(e), 'error');
    }
  };
  return (
    <section aria-labelledby="lead-cases">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="lead-cases" className="text-lg font-medium">
          Proposals <span className="text-sm font-normal text-muted">{cases.data.length}</span>
        </h2>
        {onStart && (
          <button type="button" onClick={onStart} className="-mr-2 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft">
            <FilePlus2 className="size-4" /> Start another
          </button>
        )}
      </div>
      {stillOpen > 0 && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          <p role="status">{stillOpen === 1 ? '1 proposal still open' : `${stillOpen} proposals still open`} after the lead was won.</p>
          {canWithdraw && <Button variant="secondary" size="md" onClick={() => setConfirming(true)}>Withdraw the others</Button>}
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {cases.data.map((c) => (
          <CaseCard key={c.id} summary={c} left={left.get(c.id)} returnTo={location.pathname + location.search} won={c.id === winner?.id} />
        ))}
      </ul>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Withdraw the other proposals?"
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={() => setConfirming(false)} disabled={withdrawOpen.isPending}>Keep open</Button>
            <Button variant="danger" size="lg" loading={withdrawOpen.isPending} onClick={() => void withdrawOthers()}>Withdraw {stillOpen === 1 ? 'it' : 'them'}</Button>
          </>
        }
      >
        {stillOpen === 1 ? 'The other open proposal' : `The ${stillOpen} other open proposals`} on this lead will be withdrawn. The won policy is not affected.
      </ConfirmDialog>
    </section>
  );
}
