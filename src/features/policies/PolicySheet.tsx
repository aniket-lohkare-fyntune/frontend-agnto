import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import { ArrowRight, BadgeCheck, Building2, Car, ExternalLink, FilePenLine, FileText, FileWarning, FileX2, Paperclip, PencilLine, Repeat, RotateCcw, UserRound, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiProblem, problemMessage } from '../../lib/api';
import { PERMS, useAuth, useMe } from '../../lib/auth';
import { BUSINESS_TYPE, CASE_STAGE, LOB, LOB_INFO, hasPremiumPaymentTerm, oneTimePaymentOnly } from '../../lib/enums';
import { currencyAmountText, date, dateTime, moneyText, plainDate } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Facts } from '../../ui/Facts';
import { FileDrop, type UploadedFile } from '../../ui/FileDrop';
import { formatBytes } from '../../ui/fileChecks';
import { PdfPreview } from '../../ui/PdfPreview';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner, Spinner } from '../../ui/Spinner';
import { useToast } from '../../ui/Toast';
import { useIsDesktop } from '../../ui/useIsDesktop';
import { uploadWithProgress } from '../../lib/upload';
import { isStale, openDocument, useCaseOptions, useDocumentUrl, useFormDefinition } from '../cases/api';
import { caseFormValues, visibleSections } from '../cases/progress';
import { SectionSummary } from '../cases/ReviewSubmit';
import { PaymentsPanel } from '../payments/PaymentsPanel';
import { RecordPaymentSheet } from '../payments/RecordPaymentSheet';
import type { CaseDocument } from '../cases/types';
import { useAddPolicyDocument, usePolicy } from './api';
import { displayValue } from './correctionValues';
import { CorrectPolicySheet } from './CorrectPolicySheet';
import { ReinstateFlow } from './ReinstateSheet';
import { blockedLine } from './reinstateText';
import { EndorseSheet } from '../endorsements/EndorseSheet';
import { STATUS_LABEL, reasonsText } from '../endorsements/model';
import { FollowUpBanner } from '../endorsements/FollowUpBanner';
import { EndorsementHistory } from './EndorsementHistory';
import { endorsementHistory, hasDifferences, originalFormValues, premiumLine, type Reading } from './endorsed';
import { usePolicyEndorsements } from '../endorsements/api';
import { usePolicyVersion } from '../endorsements/api';
import { CLAIM_STATUS, EVENT_KIND } from '../claims/labels';
import { PolicySections } from './PolicySections';
import { canReportClaim, useOpenPolicyRenewal } from './usePolicyRowActions';
import { ClaimMiniList } from '../claims/ClaimBits';
import { usePolicyClaims, useClaimAccess } from '../claims/api';
import { BrokerageSection } from '../brokerage/BrokerageSection';
import { LifeStatusCard } from '../servicing/LifeStatusCard';
import { ServicingPanel } from '../servicing/ServicingPanel';
import { CaptureServicingSheet } from '../servicing/ServicingSheets';
import { KIND, STATUS as SERVICING_STATUS } from '../servicing/types';
import type { CorrectionLine, LinkedPolicy, PolicyCorrection, PolicyCoverage, PolicyDetail, PolicyHistoryEntry, PolicyInsured, PolicyNominee } from './types';
import { ProductName, productText } from '../cases/ProductName';

/** Follow-up banners shown at once on the sheet. */
const FOLLOW_UP_BANNERS = 3;
const TABS = ['Overview', 'Insured', 'Premium & payments', 'Documents', 'Endorsements', 'Servicing', 'Claims', 'History'];
/** Amounts arrive as JSON numbers; shown as rupees with paise only when there are some. */
const SERVICING_EVENT = {
  REQUESTED: 'request taken',
  SUBMITTED: 'sent to the insurer',
  ACCEPTED: 'accepted by the insurer',
  REJECTED: 'rejected by the insurer',
  WITHDRAWN: 'withdrawn',
  APPLIED: 'applied to the policy',
  REFUND_UPDATED: 'refund updated',
  REINSTATED: 'reinstated',
} as const;
const RENEWAL_COMPONENT: Record<string, string> = { OWN_DAMAGE: 'Own damage', THIRD_PARTY: 'Third party', POLICY: 'Policy' };
const todayIsoDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const rupees = (v?: number | null) => (v == null ? undefined : moneyText(String(v)));

/** `/policies/:policyId`: one issued policy (S7.3), a route child so its URL can be shared. */
export function PolicySheet() {
  const { policyId } = useParams();
  const navigate = useNavigate();
  const { search, key } = useLocation();
  const policy = usePolicy(policyId);
  const close = () => (key !== 'default' ? navigate(-1) : navigate({ pathname: '/policies', search }));
  const p = policy.data;
  const notFound = policy.error instanceof ApiProblem && policy.error.status === 404;

  if (p) return <PolicyDetailSheet key={p.id} p={p} refreshing={policy.isFetching} onClose={close} />;

  return (
    <Sheet open onClose={close} wide title="Policy">
      {policy.isLoading ? (
        <PageSpinner />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <Alert>{notFound ? 'This policy doesn’t exist or isn’t one you can see.' : problemMessage(policy.error)}</Alert>
          {!notFound && (
            <Button variant="secondary" onClick={() => policy.refetch()}>
              Try again
            </Button>
          )}
        </div>
      )}
    </Sheet>
  );
}

type PolicyAction = 'cancel' | 'correct' | 'endorse' | 'record-payment' | 'reinstate';
/** The Premium & payments tab. */
const PREMIUM_TAB = 2;

function policyPaymentLabel(p: PolicyDetail) {
  return p.policy ? `policy ${p.policy.policyNumber}` : p.caseReference;
}

function PolicyDetailSheet({ p, refreshing, onClose }: { p: PolicyDetail; refreshing: boolean; onClose: () => void }) {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const canEndorse = p.stage === 'ISSUED' && can(PERMS.endorsementRaise);
  const canReinstate = !!p.reinstatement?.available && can(PERMS.servicingDecide);
  const [tab, setTab] = useState(0);
  const [action, setAction] = useState<PolicyAction | null>(() =>
    canEndorse && params.get('do') === 'endorse' ? 'endorse' : canReinstate && params.get('do') === 'reinstate' ? 'reinstate' : null,
  );

  // A list row's Endorse action can open this drawer on entry or while the policy is already open.
  useEffect(() => {
    if (!params.has('do')) return;
    if (params.get('do') === 'endorse' && canEndorse) setAction('endorse');
    if (params.get('do') === 'reinstate' && canReinstate) setAction('reinstate');
    const next = new URLSearchParams(params);
    next.delete('do');
    setParams(next, { replace: true });
  }, [params, setParams, canEndorse, canReinstate]);

  const closeAction = () => setAction(null);
  return (
    <>
      <Sheet
        open={!action}
        keepMounted
        onClose={onClose}
        wide
        title={`Policy ${p.policy?.policyNumber ?? p.caseReference}`}
      >
        <PolicyBody p={p} refreshing={refreshing} canEndorse={canEndorse} canReinstate={canReinstate} tab={tab} onTab={setTab} onAction={setAction} />
      </Sheet>
      {action === 'record-payment' && <RecordPaymentSheet caseId={p.id} label={policyPaymentLabel(p)} onClose={closeAction} />}
      {action === 'reinstate' && <ReinstateFlow p={p} onClose={closeAction} onGoToPayment={() => setTab(PREMIUM_TAB)} />}
      {action === 'correct' && <CorrectPolicySheet policy={p} onClose={closeAction} />}
      {action === 'endorse' && <EndorseSheet policy={{ id: p.id, lob: p.lob, policyNumber: p.policy?.policyNumber }} onClose={closeAction} />}
      {action === 'cancel' && (
        <CaptureServicingSheet
          policyId={p.id}
          lob={p.lob}
          planTypeCode={p.planTypeCode}
          servicing={p.servicing}
          dependents={(p.ownDamagePolicies ?? []).filter((d) => d.stage === 'ISSUED')}
          onClose={closeAction}
        />
      )}
    </>
  );
}

function PolicyBody({ p, refreshing, canEndorse, canReinstate, tab, onTab: setTab, onAction }: {
  p: PolicyDetail;
  refreshing: boolean;
  canEndorse: boolean;
  canReinstate: boolean;
  tab: number;
  onTab: (tab: number) => void;
  onAction: (action: PolicyAction) => void;
}) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const openEndorsements = p.endorsements?.open ?? [];
  const servicing = p.servicing;
  const expired = p.stage === 'ISSUED' && !!servicing?.expiredOn;
  const canCancel = p.stage === 'ISSUED' && !expired && can(PERMS.servicingRequest) && !servicing?.activeRequestId;
  const openRenewal = useOpenPolicyRenewal();
  const renewable = can(PERMS.renewalWork) && p.renewable;
  const renew = () => openRenewal.open(p.id);
  const claimAccess = useClaimAccess();
  const claimsTab = claimAccess.read;
  const approvedCount = p.endorsements?.approvedCount ?? 0;
  // Rejected and withdrawn endorsements are history too: the tab shows for them as well (the list is cached for the tab).
  const allEndorsements = usePolicyEndorsements(p.id);
  const endorsementsTab = approvedCount > 0 || openEndorsements.length > 0 || (allEndorsements.data?.length ?? 0) > 0;
  const labels = TABS.filter((t) => (t !== 'Claims' || claimsTab) && (t !== 'Endorsements' || endorsementsTab)).map((t) =>
    t === 'Documents' ? `Documents (${p.documents.length})` : t === 'Endorsements' ? `Endorsements (${approvedCount}${openEndorsements.length ? ` · ${openEndorsements.length} open` : ''})` : t,
  );
  // "Original | Current" once an endorsement was approved (and the server kept the original values).
  const toggleable = approvedCount > 0 && hasDifferences(p.originalValues);
  const [reading, setReading] = useState<Reading>('current');
  // Approvals the caller still has follow-ups for (the server checks the latest three), newest first.
  const pendingFollowUps = endorsementHistory(p.timeline).filter((e) => e.endorsement?.followUpsPending);
  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="truncate text-xl font-semibold">{p.proposerName ?? p.caseReference}</span>
            <Badge tone={p.stage === 'ISSUED' && !expired ? 'success' : p.stage === 'CANCELLED' && p.supersededBy ? 'danger' : 'neutral'}>{p.stage === 'CANCELLED' && p.supersededBy ? 'Cancelled: Superseded' : CASE_STAGE[p.stage] ?? p.stage}</Badge>
            {expired && <Badge tone="warn">Expired {date(servicing?.expiredOn)}</Badge>}
            {p.booked && <Badge>Booked directly</Badge>}
          </p>
          <p className="mt-0.5 truncate text-sm text-muted">{[p.insurerName, LOB[p.lob], [productText(p.productName, p.productNameInCatalogue), p.variantName].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {refreshing && <Spinner className="size-4 text-muted" aria-label="Refreshing" />}
          {claimAccess.report && canReportClaim(p) && (
            <Button variant="secondary" size="lg" onClick={() => navigate(`/claims/new?policyId=${p.id}`)}>
              <FileWarning className="size-4" aria-hidden />
              <span>Record claim</span>
            </Button>
          )}
          {renewable && (
            <Button variant="secondary" size="lg" loading={openRenewal.isPending} onClick={renew}>
              <Repeat className="size-4" aria-hidden />
              <span>Renewal</span>
            </Button>
          )}
          {canReinstate && (
            <Button variant="secondary" size="lg" onClick={() => onAction('reinstate')}>
              <RotateCcw className="size-4" aria-hidden />
              <span>Reinstate policy</span>
            </Button>
          )}
          {canCancel && (
            <Button variant="secondary" size="lg" onClick={() => onAction('cancel')}>
              <FileX2 className="size-4" aria-hidden />
              <span>Cancel or exit</span>
            </Button>
          )}
          {canEndorse && (
            <Button variant="secondary" size="lg" onClick={() => onAction('endorse')}>
              <FilePenLine className="size-4" aria-hidden />
              <span>Endorse</span>
            </Button>
          )}
          {p.stage === 'ISSUED' && can(PERMS.policyCorrect) && (
            <Button variant="secondary" size="lg" onClick={() => onAction('correct')}>
              <PencilLine className="size-4" aria-hidden />
              <span>Correct details</span>
            </Button>
          )}
        </div>
      </header>
      {can(PERMS.leadRead) && <Link to={`/customers/${p.proposerPartyId}`} className="inline-flex min-h-10 items-center text-sm font-medium text-brand hover:underline">Open Customer 360</Link>}
      {openEndorsements.map((e) => (
        <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand-strong">
          <p className="min-w-0">
            Endorsement open: <span className="font-semibold">{reasonsText(e.reasons)}</span> · {STATUS_LABEL[e.status]}{e.assigneeName && ` · ${e.assigneeName}`}
            {e.raisedAt && <span className="block text-brand-strong/80">Raised {date(e.raisedAt)}{e.raisedBy && ` by ${e.raisedBy}`}</span>}
          </p>
          <Link to={`/endorsements/${e.id}`} className="inline-flex min-h-10 items-center font-semibold underline">{e.editable ? 'Continue' : 'View'}</Link>
        </div>
      ))}
      {pendingFollowUps.slice(0, FOLLOW_UP_BANNERS).map((e) => (
        <FollowUpBanner key={e.endorsement!.endorsementId} endorsementId={e.endorsement!.endorsementId} label={pendingFollowUps.length > 1 ? `Endorsement ${e.endorsement!.endorsementNumber ?? `#${e.ordinal}`}` : undefined} />
      ))}
      {toggleable && <ReadingToggle value={reading} onChange={setReading} />}
      {servicing?.scheduledEffectiveOn && (
        <p role="status" className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          The insurer accepted the {servicing.activeRequestKind ? KIND[servicing.activeRequestKind].toLowerCase() : 'cancellation'}: cover ends from {date(servicing.scheduledEffectiveOn)}.
        </p>
      )}
      {servicing?.activeRequestStatus && !servicing.scheduledEffectiveOn && (
        <p role="status" className="rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand-strong">
          {servicing.activeRequestKind ? KIND[servicing.activeRequestKind] : 'Request'}: {SERVICING_STATUS[servicing.activeRequestStatus].toLowerCase()}. The policy stays in force until the insurer accepts.
        </p>
      )}
      {p.stage === 'ISSUED' && servicing?.freeLookApplicable && servicing.freeLookEndsOn && servicing.freeLookEndsOn >= todayIsoDate() && !servicing.activeRequestId && (
        <p className="text-sm text-muted">Free look open until {date(servicing.freeLookEndsOn)}.</p>
      )}
      <TabGroup selectedIndex={tab} onChange={setTab}>
        {/* Scrolls sideways at 390px rather than squeezing five labels. */}
        <TabList className="-mx-4 flex overflow-x-auto overflow-y-hidden border-b border-line px-4 md:mx-0 md:px-0">
          {labels.map((t) => (
            <Tab key={t} className="-mb-px min-h-11 shrink-0 whitespace-nowrap border-b-2 border-transparent px-3 py-3 text-[15px] font-medium text-muted outline-none data-focus:bg-rail data-selected:border-brand data-selected:text-brand md:grow md:basis-0">
              {t}
            </Tab>
          ))}
        </TabList>
        <TabPanels className="pt-4">
          <TabPanel>
            <OverviewTab p={p} reading={toggleable ? reading : 'current'} />
          </TabPanel>
          <TabPanel>
            <InsuredTab p={p} reading={toggleable ? reading : 'current'} />
          </TabPanel>
          <TabPanel>
            <PremiumTab p={p} onRecordPayment={() => onAction('record-payment')} />
          </TabPanel>
          <TabPanel>
            <DocumentsTab p={p} />
          </TabPanel>
          {endorsementsTab && (
            <TabPanel>
              <EndorsementHistory p={p} />
            </TabPanel>
          )}
          <TabPanel>
            <div className="flex flex-col gap-4">
              {LOB_INFO[p.lob]?.group === 'LIFE' && <LifeStatusCard policyId={p.id} />}
              <ServicingPanel policyId={p.id} />
            </div>
          </TabPanel>
          {claimsTab && (
            <TabPanel>
              <PolicyClaims policyId={p.id} />
            </TabPanel>
          )}
          <TabPanel>
            <HistoryTab p={p} />
          </TabPanel>
        </TabPanels>
      </TabGroup>
    </div>
  );
}

function OverviewTab({ p, reading }: { p: PolicyDetail; reading: Reading }) {
  const { can } = useAuth();
  const cover = p.coverStartsOn ? `${date(p.coverStartsOn)}${p.coverEndsOn ? ` – ${date(p.coverEndsOn)}` : ''}` : undefined;
  // The cancellation event (the timeline is newest first).
  const cancelled = p.stage === 'CANCELLED'
    ? p.timeline?.find((t) => t.kind === 'STATUS' && t.event?.toStage === 'CANCELLED') ?? { occurredAt: '' }
    : undefined;
  const ownerChanged = !!p.originalValues?.originalProposerPartyId;
  return (
    <div className="flex flex-col gap-5">
      {reading === 'original' && <OriginalOverview p={p} />}
      {reading === 'current' && ownerChanged && (
        <Alert tone="info">
          Owner changed by endorsement. {can(PERMS.leadRead) && <Link to={`/customers/${p.originalValues!.originalProposerPartyId}`} className="font-semibold underline">Open the original owner</Link>}
        </Alert>
      )}
      {p.policy && (
        <div role="status" className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm ${cancelled ? 'bg-danger-soft text-danger' : 'bg-stage-done-soft text-stage-done'}`}>
          <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <span className="font-semibold">Policy {p.policy.policyNumber}</span>
            {p.policy.certificateNumber ? ` · certificate ${p.policy.certificateNumber}` : ''} · issued {date(p.policy.issuedOn)} · booked {date(p.policy.bookedOn)}
            {cancelled && <> · <span className="font-semibold">cancelled{cancelled.occurredAt ? ` ${date(cancelled.occurredAt.slice(0, 10))}` : ''}</span></>}
          </p>
        </div>
      )}
      {p.stage === 'CANCELLED' && <CancelledNotes p={p} />}
      <Facts
        rows={[
          ['Policy number', <span className="tabular-nums">{p.policy?.policyNumber}</span>],
          ['Certificate number', p.policy?.certificateNumber],
          ['Cover note', p.policy?.coverNoteNumber],
          ['Insurer', p.insurerName],
          ['Product', <ProductName name={p.productName} inCatalogue={p.productNameInCatalogue} />],
          ['UIN', p.productUin],
          ['Variant', p.variantName],
          ['Plan type', p.planTypeLabel],
          ['Business type', BUSINESS_TYPE[p.businessType] ?? p.businessType],
          ['Cover', cover],
          // Only a policy without insured item cards (marine cargo) needs the overview line; locations, people and
          // worker groups show as cards.
          ...(p.insuredSummary && p.insured.length === 0 && p.totalLives == null ? ([['Insured', p.insuredSummary]] as [string, string][]) : []),
          ...(p.totalSumInsured != null ? ([['Total sum insured', rupees(p.totalSumInsured)]] as [string, string | undefined][]) : []),
          ...(p.totalLives != null ? ([['Lives covered', `${p.totalLives} ${p.totalLives === 1 ? 'life' : 'lives'}`]] as [string, string][]) : []),
          ...(p.odCoverEndsOn ? ([['Own damage ends', date(p.odCoverEndsOn)]] as [string, string][]) : []),
          ...(p.tpCoverEndsOn ? ([['Third party ends', date(p.tpCoverEndsOn)]] as [string, string][]) : []),
          ...(p.activeTpPolicy
            ? ([['Third-party cover', <LinkedPolicyLink policy={p.activeTpPolicy} ends="TP ends" />]] as [string, ReactNode][])
            : []),
          ...(p.ownDamagePolicies ?? []).map(
            (od) => ['Own damage renewed by', <LinkedPolicyLink policy={od} ends="ends" />] as [string, ReactNode],
          ),
          ['Owner', p.ownerName],
          ['Reference', <span className="tabular-nums">{p.caseReference}</span>],
        ]}
      />
    </div>
  );
}

const BLOCKED_TEXT = (p: PolicyDetail): ReactNode => {
  const r = p.reinstatement;
  const blocked = r?.blockedBy ?? [];
  if (blocked.includes('SUPERSEDED') && !blocked.includes('WINDOW_CLOSED'))
    return (
      <>
        Replaced by{' '}
        {p.supersededBy ? <Link to={`/policies/${p.supersededBy.policyId}`} className="font-semibold text-brand hover:underline">{p.supersededBy.policyNumber ?? 'the renewal'}</Link> : 'a renewal'}
      </>
    );
  return blockedLine(blocked, r?.windowEndsOn);
};

/** A cancelled policy: why and from when, and why it cannot be reinstated (when it cannot). */
function CancelledNotes({ p }: { p: PolicyDetail }) {
  const c = p.cancellation;
  const blocked = p.reinstatement && !p.reinstatement.available ? BLOCKED_TEXT(p) : undefined;
  if (!c && !blocked && !p.reinstatement?.available) return null;
  return (
    <div className="flex flex-col gap-1 text-sm">
      {c && (c.reasonLabel || c.effectiveOn) && (
        <p>
          {c.reasonLabel && <>Reason: <span className="font-medium">{c.reasonLabel}</span></>}
          {c.reasonLabel && c.effectiveOn && ' · '}
          {c.effectiveOn && <>effective {plainDate(c.effectiveOn)}</>}
        </p>
      )}
      {p.reinstatement?.available && p.reinstatement.windowEndsOn && <p className="text-muted">Reinstate until {plainDate(p.reinstatement.windowEndsOn)}</p>}
      {blocked && <p className="text-muted">{blocked}</p>}
    </div>
  );
}

/** The customer, cover and premium as issued (`versions/original`), above the facts of the policy now. */
function OriginalOverview({ p }: { p: PolicyDetail }) {
  const { can } = useAuth();
  const v = usePolicyVersion(p.id, 'original');
  if (v.isLoading) return <PageSpinner />;
  if (v.error || !v.data) return <Alert>{problemMessage(v.error)}</Alert>;
  const o = v.data;
  const changedOwner = !!p.originalValues?.originalProposerPartyId;
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line p-4" aria-label="As issued">
      <p className="text-sm text-muted">As issued. The facts below are as they are now.</p>
      <Facts rows={[
        [changedOwner ? 'Original owner' : 'Customer', changedOwner && can(PERMS.leadRead) ? <Link to={`/customers/${p.originalValues!.originalProposerPartyId}`} className="font-semibold text-brand hover:underline">{o.proposerName ?? 'Open'}</Link> : o.proposerName],
        ['Cover', o.coverStartsOn ? `${plainDate(o.coverStartsOn)}${o.coverEndsOn ? ` – ${plainDate(o.coverEndsOn)}` : ''}` : undefined],
        ['Gross premium', rupees(o.premium?.grossPremium)],
      ]} />
      {changedOwner && <p className="text-sm font-medium text-brand-strong">Owner changed by endorsement.</p>}
    </section>
  );
}

/** Another policy linked through the active TP; a cancelled third-party cover is called out. */
function LinkedPolicyLink({ policy, ends }: { policy: LinkedPolicy; ends: string }) {
  return (
    <span className="flex flex-col">
      <Link to={`/policies/${policy.id}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand hover:underline">
        {policy.policyNumber ?? 'Policy'} <ArrowRight className="size-4" aria-hidden />
      </Link>
      <span className="text-[13px] text-muted">
        {[policy.planTypeLabel, policy.coverEndsOn ? `${ends} ${date(policy.coverEndsOn)}` : undefined].filter(Boolean).join(' · ')}
      </span>
      {policy.stage === 'CANCELLED' && <span className="text-[13px] font-medium text-danger">This policy is cancelled</span>}
    </span>
  );
}

/** Original | Current: the values as issued, or as they stand after the approved endorsements. */
function ReadingToggle({ value, onChange }: { value: Reading; onChange: (r: Reading) => void }) {
  return (
    <div role="radiogroup" aria-label="Show the policy as" className="flex w-fit gap-1 rounded-full bg-rail p-1">
      {(['current', 'original'] as const).map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          onClick={() => onChange(r)}
          className={`min-h-10 rounded-full px-4 text-sm font-medium ${value === r ? 'bg-canvas text-brand shadow-sm' : 'text-muted hover:text-ink'}`}
        >
          {r === 'current' ? 'Current' : 'Original'}
        </button>
      ))}
    </div>
  );
}

function InsuredTab({ p, reading }: { p: PolicyDetail; reading: Reading }) {
  // The full record as captured, from the form definition (labels from the registry), below the structured cards.
  const def = useFormDefinition(p.lob, 'ISSUE');
  const values = useMemo(() => (def.data ? caseFormValues(def.data, p.sections) : undefined), [def.data, p.sections]);
  // An endorsed policy opens on the full record, where the original values are marked.
  const endorsed = !!p.originalValues && (p.endorsements?.approvedCount ?? 0) > 0;
  const [all, setAll] = useState(endorsed);
  const shownValues = useMemo(() => (values && reading === 'original' ? originalFormValues(values, p.originalValues) : values), [values, reading, p.originalValues]);
  if (endorsed && reading === 'original')
    return (
      <div className="flex flex-col gap-4">
        <Alert tone="info">The policy as it was issued. Members and nominees an endorsement later removed are marked; ones it added are left out.</Alert>
        {def.data && shownValues && <PolicySections def={def.data} values={shownValues} context={p.context} reading="original" ov={p.originalValues} />}
        {def.error && <Alert>{problemMessage(def.error)}</Alert>}
      </div>
    );
  return (
    <div className="flex flex-col gap-4">
      {p.insured.length === 0 && p.nominees.length === 0 && !p.coverages?.length && p.totalLives == null && <p className="text-sm text-muted">No insured items recorded.</p>}
      {p.insured.length === 0 && (!!p.coverages?.length || p.totalLives != null) && <PolicyCoverCard p={p} />}
      {p.insured.map((item) => (
        <InsuredCard key={item.id} item={item} />
      ))}
      {p.nominees.length > 0 && (
        <section className="rounded-xl border border-line p-4">
          <h3 className="mb-2 font-semibold">Nominees</h3>
          <NomineeList nominees={p.nominees} />
        </section>
      )}
      {def.data && values && (
        <>
          <Button variant="ghost" className="self-start" onClick={() => setAll((v) => !v)} aria-expanded={all}>
            {all ? 'Hide the full record' : 'Show everything recorded'}
          </Button>
          {all && endorsed && <PolicySections def={def.data} values={values} context={p.context} reading="current" ov={p.originalValues} />}
          {all && !endorsed &&
            visibleSections(def.data, values, p.context).map((s) => (
              <SectionSummary key={s.code} def={def.data!} section={s} values={values} context={p.context} problems={[]} editable={false} onJump={() => {}} />
            ))}
        </>
      )}
      {def.error && <Alert>{problemMessage(def.error)}</Alert>}
    </div>
  );
}

/** A policy without insured items (group health): its lives and the covers of the whole policy. */
function PolicyCoverCard({ p }: { p: PolicyDetail }) {
  return (
    <section className="rounded-xl border border-line p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand" aria-hidden>
          <Building2 className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{p.proposerName ?? 'Policy cover'}</h3>
          <p className="text-sm text-muted">{p.totalLives != null ? `${p.totalLives} ${p.totalLives === 1 ? 'life' : 'lives'} covered` : p.insuredSummary ?? 'Cover of the whole policy'}</p>
        </div>
      </div>
      {!!p.coverages?.length && (
        <ul className="mt-3 divide-y divide-line">
          {p.coverages.map((c) => (
            <CoverRow key={c.id} c={c} />
          ))}
        </ul>
      )}
    </section>
  );
}

function InsuredCard({ item }: { item: PolicyInsured }) {
  const Icon = item.kind === 'VEHICLE' ? Car : item.kind === 'PROPERTY' ? Building2 : item.kind === 'EMPLOYEE_GROUP' ? UsersRound : UserRound;
  return (
    <section className="rounded-xl border border-line p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand" aria-hidden>
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{item.title ?? 'Insured'}</h3>
          <p className="text-sm text-muted">{[item.relationLabel, item.registrationNumber].filter(Boolean).join(' · ') || (item.kind === 'VEHICLE' ? 'Vehicle' : item.kind === 'PROPERTY' ? 'Location' : item.kind === 'EMPLOYEE_GROUP' ? 'Worker group' : 'Insured person')}</p>
        </div>
      </div>
      {item.coverages.length > 0 && (
        <ul className="mt-3 divide-y divide-line">
          {item.coverages.map((c) => (
            <CoverRow key={c.id} c={c} />
          ))}
        </ul>
      )}
      {item.nominees.length > 0 && (
        <div className="mt-3">
          <p className="text-[13px] text-muted">Nominees</p>
          <NomineeList nominees={item.nominees} />
        </div>
      )}
    </section>
  );
}

function CoverRow({ c }: { c: PolicyCoverage }) {
  // Travel covers are in the policy's sum insured currency (USD, EUR, ...); the rest in rupees.
  const value = c.sumInsured ?? c.limitAmount;
  const amount = value == null ? undefined : currencyAmountText(String(value), c.currency);
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
      <span className="font-medium">{c.label ?? c.code}</span>
      <span className="text-sm tabular-nums">
        {amount ?? ''}
        {c.endsOn ? <span className="text-muted">{amount ? ' · ' : ''}until {date(c.endsOn)}</span> : null}
      </span>
    </li>
  );
}

function NomineeList({ nominees }: { nominees: PolicyNominee[] }) {
  return (
    <ul className="divide-y divide-line">
      {nominees.map((n) => (
        <li key={n.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
          <span className="font-medium">
            {n.name ?? '—'}
            {n.relationLabel ? <span className="font-normal text-muted"> · {n.relationLabel}</span> : null}
          </span>
          <span className="text-sm text-muted">
            {n.sharePercent != null ? `${n.sharePercent}%` : ''}
            {n.appointeeName ? ` · appointee ${n.appointeeName}` : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

function PremiumTab({ p, onRecordPayment }: { p: PolicyDetail; onRecordPayment: () => void }) {
  const pr = p.premium;
  const line = premiumLine(pr.grossPremium, pr.endorsementPremium);
  const paymentTerm = pr.schedule
    ? pr.schedule.paymentTerm === 'SINGLE'
      ? 'Single premium'
      : pr.schedule.paymentTerm === 'LIMITED'
        ? `${pr.schedule.paymentTermYears} years from inception`
        : 'Throughout policy term'
    : undefined;
  const breakdownComponents = pr.components.filter((c) => c.kind !== 'TAX' || pr.taxAmount == null);
  return (
    <div className="flex flex-col gap-5">
      {line && <p className="rounded-xl bg-brand-soft px-4 py-3 text-sm font-medium text-brand-strong">{line}</p>}
      <section aria-labelledby="payment-schedule" className="rounded-xl border border-line p-4">
        <h3 id="payment-schedule" className="mb-3 font-semibold">Payment schedule</h3>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-4">
          <div className="min-w-0">
            <dt className="text-[13px] text-muted">Payment frequency</dt>
            <dd className="mt-0.5 font-medium">{pr.paymentFrequencyLabel ?? '—'}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[13px] text-muted">Premium per installment</dt>
            <dd className="mt-0.5 font-medium text-brand tabular-nums">{pr.schedule ? moneyText(String(pr.schedule.instalmentPremium)) : '—'}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[13px] text-muted">Schedule starts from</dt>
            <dd className="mt-0.5 font-medium tabular-nums">{pr.schedule ? date(pr.schedule.currentDueOn) : '—'}</dd>
          </div>
          {hasPremiumPaymentTerm(p.lob) && (
            <div className="min-w-0">
              <dt className="text-[13px] text-muted">Premium payment term</dt>
              <dd className="mt-0.5 font-medium">{paymentTerm ?? '—'}</dd>
            </div>
          )}
        </dl>
      </section>
      {(breakdownComponents.length > 0 || pr.netPremium != null || pr.taxAmount != null || pr.grossPremium != null) && (
        <section aria-labelledby="premium-lines" className="rounded-xl border border-line p-4">
          <h3 id="premium-lines" className="mb-2 font-semibold">Premium breakdown</h3>
          <ul className="divide-y divide-line">
            {breakdownComponents.map((c) => (
              <li key={c.id} className="flex items-baseline justify-between gap-3 py-2.5">
                <span>
                  {c.label ?? c.code}
                  {c.ratePercent != null && <span className="text-muted"> · {c.ratePercent}%</span>}
                </span>
                <span className={`tabular-nums ${c.kind === 'DISCOUNT' ? 'text-stage-done' : ''}`}>
                  {c.kind === 'DISCOUNT' ? '− ' : ''}
                  {rupees(c.amount)}
                </span>
              </li>
            ))}
            {pr.netPremium != null && (
              <li className="flex items-baseline justify-between gap-3 py-2.5">
                <span>Net premium</span>
                <span className="font-medium tabular-nums">{rupees(pr.netPremium)}</span>
              </li>
            )}
            {pr.taxAmount != null && (
              <li className="flex items-baseline justify-between gap-3 py-2.5">
                <span>Tax</span>
                <span className="font-medium tabular-nums">{rupees(pr.taxAmount)}</span>
              </li>
            )}
            {pr.grossPremium != null && (
              <li className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="font-semibold text-brand">Gross premium</span>
                <span className="font-semibold text-brand tabular-nums">{rupees(pr.grossPremium)}</span>
              </li>
            )}
          </ul>
        </section>
      )}
      <PaymentsPanel caseId={p.id} label={policyPaymentLabel(p)} canRecord={p.stage === 'ISSUED' || !!p.reinstatement?.available}
        onRecordPayment={onRecordPayment}
        schedule={pr.schedule ? { schedule: pr.schedule, coverStart: p.coverStartsOn, coverEnd: p.coverEndsOn, recurringAllowed: LOB_INFO[p.lob]?.group !== 'MOTOR' && !oneTimePaymentOnly(p.lob), oneTimeOnly: oneTimePaymentOnly(p.lob), lob: p.lob } : undefined} />
      <BrokerageSection policyId={p.id} />
    </div>
  );
}

function DocumentsTab({ p }: { p: PolicyDetail }) {
  const { can } = useAuth();
  const toast = useToast();
  const isDesktop = useIsDesktop();
  const types = useCaseOptions('DOCUMENT_TYPE');
  const typeLabels = useMemo(() => new Map((types.data ?? []).map((t) => [t.value, t.label])), [types.data]);
  const add = useAddPolicyDocument(p.id);
  const [preview, setPreview] = useState<CaseDocument | undefined>(() => p.documents.find((d) => d.fieldKey === 'policy_document') ?? p.documents[0]);
  const [picked, setPicked] = useState<UploadedFile[]>([]);

  const attach = async (files: UploadedFile[]) => {
    setPicked(files);
    const fresh = files.filter((f) => !p.documents.some((d) => d.documentId === f.id));
    try {
      for (const f of fresh) await add.mutateAsync(f.id);
      if (fresh.length) toast(fresh.length === 1 ? 'Document added' : `${fresh.length} documents added`);
      setPicked([]);
    } catch (e) {
      toast(isStale(e) ? 'This policy changed — refreshed; add the file again' : problemMessage(e), 'error');
      setPicked([]);
    }
  };

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
      <div className="flex flex-col gap-4">
        {p.documents.length === 0 ? (
          <p className="text-sm text-muted">No documents on this policy.</p>
        ) : (
          <ul className="divide-y divide-line">
            {p.documents.map((d) => (
              <li key={d.id} className="flex min-h-14 items-center gap-3 py-2">
                <FileText className="size-5 shrink-0 text-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    className={`block min-h-11 max-w-full truncate text-left font-medium hover:underline ${preview?.id === d.id && isDesktop ? 'text-ink' : 'text-brand'}`}
                    aria-current={preview?.id === d.id && isDesktop ? 'true' : undefined}
                    onClick={() => (isDesktop ? setPreview(d) : openDocument(d.documentId).catch((e) => toast(problemMessage(e), 'error')))}
                  >
                    {d.name}
                  </button>
                  <p className="text-[13px] text-muted">
                    {[d.fieldKey === 'policy_document' ? 'Policy document' : d.documentType ? (typeLabels.get(d.documentType) ?? d.documentType) : 'Attachment', formatBytes(d.size), date(d.uploadedAt)]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openDocument(d.documentId).catch((e) => toast(problemMessage(e), 'error'))}
                  aria-label={`Open ${d.name} in a new tab`}
                  className="grid size-11 place-items-center rounded-lg text-muted hover:bg-rail"
                >
                  <ExternalLink className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {can(PERMS.documentUpload) && (
          <section aria-labelledby="add-document" className="flex flex-col gap-2">
            <h3 id="add-document" className="flex items-center gap-2 font-semibold">
              <Paperclip className="size-4" aria-hidden /> Add a document
            </h3>
            <FileDrop
              id="policy-document-add"
              value={picked}
              onChange={attach}
              upload={(file, onProgress, signal) => uploadWithProgress<UploadedFile>('/documents', file, onProgress, { signal })}
              accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
              capture="environment"
              maxBytes={20 * 1024 * 1024}
              disabled={add.isPending}
            />
          </section>
        )}
      </div>
      {isDesktop && preview && <DocumentPreview doc={preview} />}
    </div>
  );
}

function DocumentPreview({ doc }: { doc: CaseDocument }) {
  const file = useDocumentUrl(doc.documentId);
  if (file.loading)
    return (
      <p className="flex items-center gap-2 text-sm text-muted" role="status">
        <Spinner className="size-4" /> Loading {doc.name}…
      </p>
    );
  if (file.error || !file.url) return <Alert>{problemMessage(file.error)}</Alert>;
  return <PdfPreview url={file.url} contentType={file.type || doc.contentType} name={doc.name} className="h-[70vh]" />;
}

function HistoryTab({ p }: { p: PolicyDetail }) {
  const me = useMe();
  // The server sends status events and data corrections in one timeline, newest first.
  const entries: PolicyHistoryEntry[] = p.timeline ?? p.history.map((e) => ({ kind: 'STATUS', occurredAt: e.occurredAt, event: e }));
  if (!entries.length) return <p className="text-sm text-muted">No history.</p>;
  const by = (id: string | undefined, name?: string) => (id && id === me.user.id ? ' · by you' : id == null ? ` · by ${name ?? 'System'}` : name ? ` · by ${name}` : '');
  return (
    <ol className="flex flex-col gap-5" aria-label="History, newest first">
      {entries.map((entry) => {
        if (entry.kind === 'CORRECTION' && entry.correction) return <CorrectionEntry key={entry.correction.id} c={entry.correction} by={by(entry.correction.actorUserId, entry.correction.actorName)} />;
        if (entry.kind === 'RENEWAL' && entry.renewal) {
          const r = entry.renewal;
          return (
            <li key={`renewal-${r.direction}-${r.policyId}-${r.component ?? ''}`} className="flex gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand" aria-hidden>
                <Repeat className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {r.direction === 'FROM' ? 'Renewed from ' : 'Renewed as '}
                  <Link to={`/policies/${r.policyId}`} className="font-semibold text-brand hover:underline">
                    {r.policyNumber ?? r.caseReference ?? 'policy'}
                  </Link>
                  {r.statusLabel && r.statusLabel !== 'In force' && <span className="text-muted"> · {r.statusLabel}</span>}
                </p>
                <p className="text-sm text-muted">
                  {[r.component ? RENEWAL_COMPONENT[r.component] ?? r.component : undefined, r.expiresOn ? `cover ended ${date(r.expiresOn)}` : undefined].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-0.5 text-[13px] text-muted">{dateTime(entry.occurredAt)}</p>
              </div>
            </li>
          );
        }
        if (entry.kind === 'ENDORSEMENT' && entry.endorsement) {
          const x = entry.endorsement;
          return (
            <li key={`end-${x.endorsementId}`} className="flex gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand" aria-hidden>
                <FilePenLine className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">Endorsement {x.endorsementNumber ?? ''} approved</p>
                {x.reasons?.length ? <p className="text-sm">{reasonsText(x.reasons)}</p> : null}
                <p className="text-sm text-muted">
                  {[x.effectiveOn && `Effective ${plainDate(x.effectiveOn)}`, x.premiumChange && x.premiumChange !== 'NONE' && x.grossPremium != null ? `${x.premiumChange === 'REFUND' ? 'Refund' : 'Extra premium'} ${rupees(x.grossPremium)}` : undefined].filter(Boolean).join(' · ')}
                </p>
                <Link to={`/endorsements/${x.endorsementId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline">Open endorsement</Link>
                <p className="text-[13px] text-muted">
                  {dateTime(entry.occurredAt)}
                  {x.actorName ? ` · by ${x.actorName}` : ''}
                </p>
              </div>
            </li>
          );
        }
        if (entry.kind === 'CLAIM' && entry.claim) {
          const c = entry.claim;
          return (
            <li key={`claim-${c.claimId}-${c.kind}-${entry.occurredAt}`} className="flex gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warn-soft text-warn" aria-hidden>
                <FileWarning className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">Claim {c.claimReference ?? ''}: {EVENT_KIND[c.kind] ?? c.kind}{c.status ? ` · ${CLAIM_STATUS[c.status] ?? c.status}` : ''}</p>
                {c.note && <p className="mt-1 whitespace-pre-line text-[15px]">“{c.note}”</p>}
                <Link to={`/claims/${c.claimId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline">Open claim</Link>
                <p className="text-[13px] text-muted">
                  {dateTime(entry.occurredAt)}
                  {c.actorName ? ` · by ${c.actorName}` : ''}
                </p>
              </div>
            </li>
          );
        }
        if (entry.kind === 'SERVICING' && entry.servicing) {
          const s = entry.servicing;
          return (
            <li key={`${s.requestId}-${s.kind}-${entry.occurredAt}`} className="flex gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warn-soft text-warn" aria-hidden>
                <FileX2 className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{s.requestKind ? KIND[s.requestKind] : 'Request'}: {SERVICING_EVENT[s.kind]}</p>
                {s.note && <p className="mt-1 whitespace-pre-line text-[15px]">“{s.note}”</p>}
                <p className="mt-0.5 text-[13px] text-muted">
                  {dateTime(entry.occurredAt)}
                  {s.actorName ? ` · by ${s.actorName}` : ''}
                </p>
              </div>
            </li>
          );
        }
        const e = entry.event;
        if (!e) return null;
        return (
          <li key={e.id} className="flex gap-3">
            <span className={`grid size-9 shrink-0 place-items-center rounded-full ${e.toStage === 'ISSUED' ? 'bg-stage-done-soft text-stage-done' : 'bg-brand-soft text-brand'}`} aria-hidden>
              {e.toStage === 'ISSUED' ? <BadgeCheck className="size-4" /> : <ArrowRight className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {!e.fromStage ? (e.toStage === 'ISSUED' ? 'Policy booked' : 'Proposal started') : `${CASE_STAGE[e.fromStage]} → ${CASE_STAGE[e.toStage]}`}
              </p>
              {entry.reinstatement && <ReinstatementEntry x={entry.reinstatement} />}
              {e.reasonLabel && <p className="text-sm">{e.reasonLabel}</p>}
              {e.note && <p className="mt-1 whitespace-pre-line text-[15px]">“{e.note}”</p>}
              <p className="mt-0.5 text-[13px] text-muted">
                {dateTime(e.occurredAt)}
                {by(e.actorUserId, e.actorName)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** A STATUS entry that reinstated the policy: the date, the insurer's letter and the cover dates it changed. */
function ReinstatementEntry({ x }: { x: NonNullable<PolicyHistoryEntry['reinstatement']> }) {
  const toast = useToast();
  const changed = !!(x.previousCoverStartsOn || x.previousCoverEndsOn) && !!(x.coverStartsOn || x.coverEndsOn);
  return (
    <div className="flex flex-col">
      <p className="text-sm font-medium">Reinstated on {plainDate(x.reinstatedOn)}</p>
      {changed && (
        <p className="text-sm text-muted">
          Cover changed from {plainDate(x.previousCoverStartsOn)}–{plainDate(x.previousCoverEndsOn)} to {plainDate(x.coverStartsOn)}–{plainDate(x.coverEndsOn)}
        </p>
      )}
      <button
        type="button"
        onClick={() => openDocument(x.approvalDocumentId).catch((e) => toast(problemMessage(e), 'error'))}
        className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-brand hover:underline"
      >
        <Paperclip className="size-4" aria-hidden /> View letter
      </button>
    </div>
  );
}

/** A data correction: its reason and note, then every changed value as old → new with the field's label. */
function CorrectionEntry({ c, by }: { c: PolicyCorrection; by: string }) {
  const toast = useToast();
  return (
    <li className="flex gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-rail text-ink" aria-hidden>
        <PencilLine className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">Details corrected · {c.reasonLabel ?? c.reasonCode}</p>
        {c.note && <p className="mt-1 whitespace-pre-line text-[15px]">“{c.note}”</p>}
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line px-3">
          {c.lines.map((l, i) => (
            <CorrectionLineRow key={i} l={l} />
          ))}
        </ul>
        {c.documentId && (
          <button
            type="button"
            onClick={() => openDocument(c.documentId!).catch((e) => toast(problemMessage(e), 'error'))}
            className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
          >
            <Paperclip className="size-4" aria-hidden /> {c.documentName ?? 'Supporting document'}
          </button>
        )}
        <p className="mt-0.5 text-[13px] text-muted">
          {dateTime(c.occurredAt)}
          {by}
        </p>
      </div>
    </li>
  );
}

function CorrectionLineRow({ l }: { l: CorrectionLine }) {
  const where = l.itemTitle ?? (l.kind === 'FIELD' || l.kind === 'PREMIUM_COMPONENT' ? l.sectionLabel : undefined);
  return (
    <li className="py-2">
      <p className="text-[13px] text-muted">
        {l.fieldLabel}
        {where ? ` · ${where}` : ''}
      </p>
      <p className="flex flex-wrap items-center gap-x-2 break-words text-[15px]">
        <span className="text-muted line-through decoration-muted/60">{displayValue(l.oldValue)}</span>
        <ArrowRight className="size-3.5 shrink-0 text-muted" aria-label="became" />
        <span className="font-medium">{displayValue(l.newValue)}</span>
      </p>
    </li>
  );
}


function PolicyClaims({ policyId }: { policyId: string }) {
  const [page, setPage] = useState(0);
  const claims = usePolicyClaims(policyId, page);
  if (claims.isLoading) return <PageSpinner />;
  if (claims.error) return <Alert>{problemMessage(claims.error)}</Alert>;
  return (
    <div>
      <ClaimMiniList rows={claims.data?.content ?? []} empty="No claims reported on this policy." />
      {claims.data && claims.data.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-sm text-muted">Page {page + 1} of {claims.data.totalPages}</span>
          <Button variant="secondary" disabled={page + 1 >= claims.data.totalPages} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
