import { CalendarClock, ClipboardCheck, Copy, FilePenLine, FilePlus2, Link2, MessageSquarePlus, MessageSquareWarning, UserRoundPlus, UserRoundSearch } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiProblem, problemMessage } from '../../lib/api';
import { LOB } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button, ButtonLink } from '../../ui/Button';
import { DetailPage } from '../../ui/DetailPage';
import { RowActions } from '../../ui/RowActions';
import { PageSpinner } from '../../ui/Spinner';
import { useToast } from '../../ui/Toast';
import { useIsDesktop } from '../../ui/useIsDesktop';
import { useClaim } from './api';
import { ClaimBadges, coverText } from './ClaimBits';
import { insurerMoneyLine } from './insurerModel';
import { supplementaryRoute } from './intakeModel';
import { backTarget, claimCurrency, dueState, nextActionLine, statusText } from './labels';
import { AssignSheet, ContactSheet, DismissSheet, LinkPolicySheet, LinkSheet, NextActionSheet, QUICK_CLAIM_SHEETS, UnlinkDialog, type ClaimSheetName } from './sheets/ClaimSheets';
import { InsurerUpdateSheet } from './sheets/InsurerUpdateSheet';
import { RaiseQuerySheet } from './sheets/QuerySheets';
import { ActivityTab } from './tabs/ActivityTab';
import { DocumentsTab } from './tabs/DocumentsTab';
import { OverviewTab } from './tabs/OverviewTab';
import { PeopleCoverTab } from './tabs/PeopleCoverTab';
import { QueriesTab } from './tabs/QueriesTab';
import type { ClaimAction, ClaimDuplicate, ClaimLink, ClaimLinkKind } from './types';

/** A sheet over the claim page, with what it was opened for. */
export type OpenSheet =
  | { name: Exclude<ClaimSheetName, 'link'> | 'linkPolicy' | 'insurerUpdate' | 'raiseQuery' }
  | { name: 'link'; initial?: { id: string; text: string; kind?: ClaimLinkKind } }
  | { name: 'dismiss'; other: ClaimDuplicate }
  | { name: 'unlink'; link: ClaimLink };

const REQUIRES: Record<ClaimSheetName, ClaimAction[]> = {
  assign: ['ASSIGN', 'ASSIGN_TO_ME'],
  next: ['SET_NEXT_ACTION'],
  contact: ['LOG_CONTACT'],
  link: ['LINK_CLAIM'],
};

/** Tabs of the earlier claims design, so old links still land somewhere sensible. */
const TAB_ALIASES = { requirements: 'documents', submissions: 'queries', money: 'overview' };

const NOT_FOUND = 'This claim doesn’t exist or isn’t one you can see.';

/** `/claims/:claimId`: one claim, its next action and the tabs of what is recorded about it. */
export function ClaimPage() {
  const { claimId = '' } = useParams();
  return <ClaimWorkspace key={claimId} id={claimId} />;
}

function ClaimWorkspace({ id }: { id: string }) {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const wide = useIsDesktop();
  const claimQuery = useClaim(id);
  const claim = claimQuery.data;
  const [params, setParams] = useSearchParams();
  const state = (location.state ?? {}) as { from?: string; quick?: boolean };
  const { to: back, label: backLabel } = backTarget(state.from);

  // Started from a list row or link (`?do=`): that sheet opens straight away, and closing it returns to where we came from.
  const [quick] = useState<ClaimSheetName | undefined>(() => {
    const requested = params.get('do') as ClaimSheetName | null;
    return requested && QUICK_CLAIM_SHEETS.includes(requested) ? requested : undefined;
  });
  const [sheet, setSheet] = useState<OpenSheet>();
  const [fromQuick, setFromQuick] = useState(false);
  const tried = useRef(false);
  useEffect(() => {
    if (!params.has('do')) return;
    const next = new URLSearchParams(params);
    next.delete('do');
    setParams(next, { replace: true, state: location.state });
  }, [params, setParams, location.state]);
  useEffect(() => {
    if (!claim || !quick || tried.current) return;
    tried.current = true;
    if (REQUIRES[quick].some((a) => claim.allowedActions.includes(a))) {
      setSheet({ name: quick } as OpenSheet);
      setFromQuick(true);
    } else {
      toast('You can’t do that on this claim.', 'error');
      if (state.quick) navigate(back, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claim, quick]);

  useEffect(() => {
    document.title = `${claim ? claim.reference : 'Claim'} — brocore`;
  }, [claim]);

  const notFound = claimQuery.error instanceof ApiProblem && claimQuery.error.status === 404;
  if (claimQuery.isLoading || !claim)
    return (
      <>
        <Link to={back} className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-brand hover:underline">← {backLabel}</Link>
        {claimQuery.isLoading ? (
          <PageSpinner />
        ) : (
          <div className="flex flex-col items-start gap-3">
            <Alert>{notFound ? NOT_FOUND : problemMessage(claimQuery.error)}</Alert>
            {!notFound && <Button variant="secondary" onClick={() => void claimQuery.refetch()}>Try again</Button>}
          </div>
        )}
      </>
    );

  const can = (a: ClaimAction) => claim.allowedActions.includes(a);
  const open = (s: OpenSheet) => { setFromQuick(false); setSheet(s); };
  const close = () => setSheet(undefined);
  const done = () => {
    close();
    if (fromQuick) navigate(back);
  };
  const dismiss = () => {
    close();
    if (fromQuick) navigate(back);
  };
  const copyStatus = () =>
    navigator.clipboard.writeText(statusText(claim)).then(
      () => toast('Status copied — paste it into WhatsApp or email'),
      () => toast('Could not copy the status', 'error'),
    );

  const canAssign = can('ASSIGN') || can('ASSIGN_TO_ME');
  const draft = claim.intakeState === 'DRAFT';
  // Buttons from `md`; on a phone everything is in the one menu.
  const inline = new Set(['edit', 'assign', 'next', 'contact']);
  const items = [
    { key: 'edit', label: 'Edit intake', icon: FilePenLine, onSelect: () => navigate(`/claims/${claim.id}/intake`), hidden: !can('EDIT') || draft },
    { key: 'assign', label: 'Assign', icon: UserRoundPlus, onSelect: () => open({ name: 'assign' }), hidden: !canAssign },
    { key: 'next', label: 'Set next action', icon: CalendarClock, onSelect: () => open({ name: 'next' }), hidden: !can('SET_NEXT_ACTION') },
    { key: 'contact', label: 'Log contact', icon: MessageSquarePlus, onSelect: () => open({ name: 'contact' }), hidden: !can('LOG_CONTACT') },
    { key: 'copy', label: 'Copy status text', icon: Copy, onSelect: () => void copyStatus() },
    { key: 'raiseQuery', label: 'Raise insurer query', icon: MessageSquareWarning, onSelect: () => open({ name: 'raiseQuery' }), hidden: !can('RAISE_QUERY') },
    { key: 'link', label: 'Link claim', icon: Link2, onSelect: () => open({ name: 'link' }), hidden: !can('LINK_CLAIM') },
    { key: 'supplementary', label: 'Record supplementary claim', icon: FilePlus2, onSelect: () => navigate(supplementaryRoute(claim), { state: { from: location.pathname } }), hidden: !can('LINK_CLAIM') || draft },
    { key: 'linkPolicy', label: 'Link policy', icon: UserRoundSearch, onSelect: () => open({ name: 'linkPolicy' }), hidden: !can('LINK_POLICY') },
  ].map((a) => ({ ...a, hidden: a.hidden || (wide && inline.has(a.key)) }));

  const title = `${claim.reference} · ${claim.customerName ?? 'Customer not known'}`;
  const cover = coverText(claim);
  const due = dueState(claim.nextActionDueAt);
  const money = insurerMoneyLine(claim.insurerUpdate);
  const subtitle = (
    <>
      <span className="block">{cover || (claim.lob ? LOB[claim.lob] : 'Benefit not chosen yet')}</span>
      {!draft && (
        <span className="mt-0.5 block">
          <span className="font-medium text-ink">Next: </span>
          <span className={due === 'overdue' ? 'font-medium text-danger' : ''}>
            {claim.nextAction ? nextActionLine(claim) : 'No next action set'}
            {due === 'overdue' && ' · overdue'}
          </span>
          {claim.handlerName ? <> · {claim.handlerName}</> : <> · Unassigned</>}
        </span>
      )}
      {!draft && money && <span className="mt-0.5 block tabular-nums" data-testid="header-money">{money}</span>}
    </>
  );
  const badges = (
    <span className="flex flex-wrap items-center gap-1.5">
      <ClaimBadges c={claim} concernNames />
      {/* The status says "Query raised" already; a count is worth a badge only when there are several. */}
      {!!claim.openQueries && (claim.status !== 'QUERY_RAISED' || claim.openQueries > 1) && (
        <Badge tone="warn">{claim.openQueries === 1 ? '1 open query' : `${claim.openQueries} open queries`}</Badge>
      )}
    </span>
  );

  return (
    <>
      <DetailPage
        backTo={back}
        backLabel={backLabel}
        title={title}
        subtitle={subtitle}
        badges={badges}
        tabAliases={TAB_ALIASES}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {can('RECORD_INSURER_UPDATE') && !draft && <Button onClick={() => open({ name: 'insurerUpdate' })}>Record insurer update</Button>}
            {draft && can('EDIT') && (
              <ButtonLink to={`/claims/${claim.id}/intake`} size="lg"><ClipboardCheck className="size-4" /> Record claim</ButtonLink>
            )}
            {wide && can('EDIT') && !draft && (
              <ButtonLink to={`/claims/${claim.id}/intake`} variant="secondary"><FilePenLine className="size-4" /> Edit intake</ButtonLink>
            )}
            {wide && canAssign && <Button variant="secondary" onClick={() => open({ name: 'assign' })}><UserRoundPlus className="size-4" /> Assign</Button>}
            {wide && can('SET_NEXT_ACTION') && <Button variant="secondary" onClick={() => open({ name: 'next' })}><CalendarClock className="size-4" /> Next action</Button>}
            {wide && can('LOG_CONTACT') && <Button variant="secondary" onClick={() => open({ name: 'contact' })}><MessageSquarePlus className="size-4" /> Log contact</Button>}
            <RowActions label={claim.reference} actions={items} />
          </div>
        }
        tabs={[
          { id: 'overview', label: 'Overview', content: <OverviewTab claim={claim} open={open} /> },
          { id: 'documents', label: 'Documents', content: <DocumentsTab claim={claim} />, hidden: draft },
          { id: 'queries', label: 'Queries', content: <QueriesTab claim={claim} />, hidden: draft },
          { id: 'people', label: 'People & cover', content: <PeopleCoverTab claim={claim} open={open} /> },
          { id: 'activity', label: 'Activity', content: <ActivityTab claimId={claim.id} route={claim.route} benefitCode={claim.benefitCode} lob={claim.lob} currency={claimCurrency(claim.details, claim.policySnapshot)} /> },
        ]}
      />
      {claimQuery.isRefetching && <span className="sr-only" role="status">Refreshing</span>}
      {sheet?.name === 'insurerUpdate' && <InsurerUpdateSheet claim={claim} onClose={dismiss} onDone={done} />}
      {sheet?.name === 'assign' && <AssignSheet claim={claim} onClose={dismiss} onDone={done} />}
      {sheet?.name === 'next' && <NextActionSheet claim={claim} onClose={dismiss} onDone={done} />}
      {sheet?.name === 'contact' && <ContactSheet claim={claim} onClose={dismiss} onDone={done} />}
      {sheet?.name === 'link' && <LinkSheet claim={claim} initial={sheet.initial} onClose={dismiss} onDone={done} />}
      {sheet?.name === 'dismiss' && <DismissSheet claim={claim} other={sheet.other} onClose={dismiss} onDone={done} />}
      {sheet?.name === 'linkPolicy' && <LinkPolicySheet claim={claim} onClose={dismiss} onDone={done} />}
      {sheet?.name === 'raiseQuery' && <RaiseQuerySheet claim={claim} onClose={dismiss} onDone={done} />}
      {sheet?.name === 'unlink' && <UnlinkDialog claim={claim} link={sheet.link} onClose={dismiss} onDone={done} />}
    </>
  );
}
