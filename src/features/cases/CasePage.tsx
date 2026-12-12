import { useQueryClient } from '@tanstack/react-query';
import { usePlanCoverDates } from '../forms/planDates';
import { ArrowLeft, CloudOff, History, Repeat, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useBlocker, useLocation, useMatch, useNavigate, useParams, useSearchParams } from 'react-router';
import { problemMessage } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { BUSINESS_TYPE, CASE_STAGE, LOB } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button, ButtonLink } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { SaveIndicator, type SaveState } from '../../ui/SaveIndicator';
import { PageSpinner, Spinner } from '../../ui/Spinner';
import { useToast } from '../../ui/Toast';
import { useIsDesktop, useIsWideScreen } from '../../ui/useIsDesktop';
import { RegistryForm } from '../forms/RegistryForm';
import type { FileValue, FormDefinition, FormValues } from '../forms/types';
import { caseKeys, fetchCase, openDocument, useCase, useFormDefinition, useOfferedProducts, useSaveSection } from './api';
import { ChangeProductSheet } from './ChangeProductSheet';
import { caseEditable, useCaseAutosave, type AutosaveSnapshot, type CaseAutosave } from './autosave';
import { ReturnBanner } from './ReturnBanner';
import { LeadWonBanner } from './LeadWonBanner';
import { CaseActions } from './CaseActions';
import { ConflictBanner } from './ConflictBanner';
import { caseFormValues, stageTone } from './progress';
import { ReviewSubmit } from './ReviewSubmit';
import type { CaseDetail } from './types';
import { productText } from './ProductName';

/** `/cases/:caseId` (the form) and `/cases/:caseId/review`; one component, so the form and its autosave survive the switch. */
export function CasePage() {
  const { caseId } = useParams();
  const detail = useCase(caseId, true);
  const def = useFormDefinition(detail.data?.lob, 'PROPOSAL');
  // Bumped after a product change: the form and its autosave start again from the changed case (new header values).
  const [generation, setGeneration] = useState(0);

  // The form starts from the server's latest copy, not a cached one (the autosave's conflict checks start from it).
  if (detail.isLoading || (detail.isFetching && !detail.isFetchedAfterMount) || (detail.data && def.isLoading)) return <PageSpinner />;
  // A failed background refetch keeps the page (and the agent's edits); only a case that never loaded shows the error.
  const error = detail.error ?? def.error;
  if (!detail.data || !def.data)
    return (
      <div className="flex flex-col gap-4">
        <Alert>{problemMessage(error)}</Alert>
        <ButtonLink to="/" variant="secondary" className="self-start">
          Go to Today
        </ButtonLink>
      </div>
    );
  return <CaseWorkspace key={`${detail.data.id}:${generation}`} detail={detail.data} def={def.data} onReload={() => setGeneration((g) => g + 1)} />;
}

function toSaveState(snap: AutosaveSnapshot): SaveState {
  switch (snap.status) {
    case 'saving':
      return { status: 'saving' };
    case 'saved':
      return { status: 'saved', at: snap.savedAt ?? new Date() };
    case 'error':
      return { status: 'error', message: snap.message };
    case 'offline':
      return { status: 'offline' };
    default:
      return { status: 'idle' };
  }
}

function CaseWorkspace({ detail, def, onReload }: { detail: CaseDetail; def: FormDefinition; onReload: () => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const isDesktop = useIsDesktop();
  const isWideScreen = useIsWideScreen();
  const [params, setParams] = useSearchParams();
  const isReview = !!useMatch('/cases/:caseId/review');
  // The header values the form's rules read; a product change reloads the workspace with the new ones.
  const [context] = useState(() => detail.context);
  const form = useForm<FormValues>({ defaultValues: caseFormValues(def, detail.sections), mode: 'onTouched' });
  usePlanCoverDates(form, detail.lob, detail.planTypeCode);
  const save = useSaveSection(detail.id);
  const [changing, setChanging] = useState(false);
  // Warm the products on sale, so "Change product" opens with the case's current choice in place.
  useOfferedProducts(detail.allowedActions.includes('CHANGE_PRODUCT') ? detail.lob : undefined);

  const refetch = useCallback(async () => {
    const fresh = await fetchCase(detail.id);
    qc.setQueryData(caseKeys.detail(detail.id), fresh);
    return fresh;
  }, [qc, detail.id]);

  const { engine, snap, online } = useCaseAutosave({
    caseId: detail.id,
    tenantId: me.tenantId,
    userId: me.user.id,
    def,
    form,
    context,
    initial: detail,
    save: (code, payload, version) => save.mutateAsync({ code, payload, version }),
    refetch,
  });

  const editable = caseEditable(detail) && !snap.notEditable;
  const [offlineBannerDismissed, setOfflineBannerDismissed] = useState(false);
  const saveBeforeOffline = useRef<{ at: Date | undefined } | null>(null);
  const { dirty, savedAt, status } = snap;

  useEffect(() => {
    if (online) setOfflineBannerDismissed(false);
  }, [online]);

  useEffect(() => {
    if (!editable) {
      saveBeforeOffline.current = null;
    } else if (!online) {
      saveBeforeOffline.current ??= { at: savedAt };
    } else if (saveBeforeOffline.current && !dirty) {
      if (status === 'saved' && savedAt && savedAt !== saveBeforeOffline.current.at) {
        toast('Back online. Your changes are saved.');
      }
      saveBeforeOffline.current = null;
    }
  }, [editable, online, dirty, savedAt, status, toast]);

  // Underwriters correct a submitted proposal here (before issue); they go back to its case sheet, not to submit.
  const underwriting = detail.stage !== 'PROPOSAL_IN_PROGRESS';
  const step = params.get('section') ?? undefined;
  const base = `/cases/${detail.id}`;

  const setStep = useCallback(
    (code: string) =>
      setParams(
        (p) => {
          p.set('section', code);
          p.delete('focus');
          return p;
        },
        { replace: true, state: location.state },
      ),
    [setParams, location.state],
  );

  /** From the review (or a conflict banner): open a section of the form and focus a field. */
  const jump = useCallback(
    (code: string, focus?: string) => {
      const q = new URLSearchParams();
      if (code) q.set('section', code);
      if (focus) q.set('focus', focus);
      navigate({ pathname: base, search: q.toString() }, { state: location.state });
    },
    [navigate, base, location.state],
  );

  // Focus the field a review link pointed at, once its section is on screen.
  const focus = params.get('focus');
  useEffect(() => {
    if (isReview) return;
    const target = focus ?? (isDesktop && step ? `form-section-${step}` : null);
    if (!target) return;
    const t = setTimeout(() => {
      // A field without an element of its own id (a picker) falls back to its section.
      const field = focus ? document.getElementById(focus) ?? document.querySelector<HTMLElement>(`[name="${focus}"]`) : null;
      const el = field ?? (step ? document.getElementById(`form-section-${step}`) : null);
      if (!el) return;
      if (!focus && isDesktop && step) {
        const top = el.getBoundingClientRect().top;
        const scrollHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
        const atBottom = window.scrollY + window.innerHeight >= scrollHeight - 1;
        if ((top >= -40 && top <= 80) || atBottom) return;
      }
      el.scrollIntoView({ block: focus ? 'center' : 'start', behavior: 'auto' });
      if (field) field.focus({ preventScroll: true });
      else el.querySelector<HTMLElement>('h2[tabindex]')?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(t);
  }, [focus, step, isReview, isDesktop]);

  const onOpenFile = useCallback((f: FileValue) => {
    openDocument(f.id).catch((e) => toast(problemMessage(e), 'error'));
  }, [toast]);

  const saveState = toSaveState(snap);
  const indicator = <SaveIndicator state={saveState} onRetry={engine?.retry} />;
  const conflicts = Object.entries(snap.conflicts);
  // A case that left the draft stage is shown as its summary.
  if (!isReview && !caseEditable(detail)) return <Navigate to={detail.stage === 'PROPOSAL_IN_PROGRESS' ? `${base}/review` : `/proposals/${detail.id}`} replace />;

  return (
    <>
      {!online && editable && !offlineBannerDismissed && (
        <div className="fixed inset-x-4 top-[max(env(safe-area-inset-top),0.5rem)] z-50 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border border-warn/25 bg-warn-soft py-2 pr-2 pl-3 text-warn shadow-lg sm:pl-4 lg:inset-x-auto lg:right-6 lg:mx-0">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-warn/10">
            <CloudOff className="size-5" aria-hidden />
          </span>
          <div role="status" className="min-w-0 flex-1">
            <p className="text-sm font-semibold">You’re offline</p>
            <p className="text-xs leading-5 text-ink sm:text-sm">Keep working. Changes stay on this device and sync when you reconnect.</p>
          </div>
          <button
            type="button"
            aria-label="Dismiss offline message"
            onClick={() => setOfflineBannerDismissed(true)}
            className="grid size-11 shrink-0 place-items-center rounded-xl transition-colors hover:bg-warn/10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-warn"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
      )}
      <CaseHeader
        detail={detail}
        indicator={editable && isWideScreen ? indicator : null}
        engine={engine}
        isReview={isReview}
        returnTo={internalReturnTo(location.state)}
        onChangeProduct={editable && detail.allowedActions.includes('CHANGE_PRODUCT') ? () => setChanging(true) : undefined}
      />
      {changing && <ChangeProductSheet detail={detail} engine={engine} onClose={() => setChanging(false)} onChanged={onReload} />}

      <div className="mb-4 flex flex-col gap-3 empty:hidden">
        {detail.stage === 'PROPOSAL_IN_PROGRESS' && detail.lastReturn && <ReturnBanner lastReturn={detail.lastReturn} />}
        <LeadWonBanner detail={detail} engine={engine} onWithdrawn={() => navigate(detail.leadId ? `/leads/${detail.leadId}` : '/', { replace: true })} />
        {!isReview && detail.variantRequired && editable && !underwriting && (
          <Alert tone="info">
            Choose the {detail.productName ?? 'product'} variant before you submit.{' '}
            <button type="button" onClick={() => setChanging(true)} className="inline-flex min-h-11 items-center font-semibold underline">
              Choose variant
            </button>
          </Alert>
        )}
        {underwriting && editable && (
          <Alert tone="info">This proposal is with operations. Select Edit on a section to make corrections, then save that section.</Alert>
        )}
        {snap.restored && (
          <div role="status" className="flex items-start gap-3 rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand-strong">
            <History className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p className="flex-1">We put back changes from your last visit that hadn’t been saved. They are being saved now.</p>
            <button type="button" onClick={engine?.dismissRestored} className="-my-2 h-11 rounded-lg px-2 font-semibold hover:bg-canvas/60">
              OK
            </button>
          </div>
        )}
        {snap.notEditable && caseEditable(detail) && (
          <Alert>This proposal can’t be edited any more. Reload the page to see its latest state.</Alert>
        )}
        {conflicts.map(([code, theirs]) => (
          <ConflictBanner
            key={code}
            def={def}
            form={form}
            code={code}
            theirs={theirs}
            onKeepMine={() => engine?.keepMine(code)}
            onUseTheirs={() => engine?.useTheirs(code)}
            onOpen={isReview || step !== code ? () => (isReview ? jump(code) : setStep(code)) : undefined}
          />
        ))}
      </div>

      {isReview ? (
        <ReviewSubmit
          detail={detail}
          def={def}
          form={form}
          engine={engine}
          context={context}
          editable={editable && !underwriting}
          onJump={jump}
          onChangeProduct={detail.allowedActions.includes('CHANGE_PRODUCT') ? () => setChanging(true) : undefined}
        />
      ) : (
        <>
          <RegistryForm
            proposerPartyId={detail.proposerPartyId}
            definition={def}
            form={form}
            mode={isWideScreen ? 'long' : 'wizard'}
            action="SUBMIT"
            context={context}
            readOnly={!editable}
            sectionEditMode={underwriting && editable}
            step={step}
            onStepChange={setStep}
            validateOnNext={editable}
            onSectionLeave={async (code) => {
              if (!engine) return true;
              engine.saveNow(code);
              return engine.flush();
            }}
            onFinish={() => navigate(underwriting ? `/proposals/${detail.id}` : `${base}/review`, { state: location.state })}
            finishLabel={underwriting ? 'Done' : 'Review and submit'}
            onOpenFile={onOpenFile}
            status={isWideScreen ? undefined : indicator}
          />
        </>
      )}

      <LeaveGuard engine={engine} base={base} />
    </>
  );
}

function internalReturnTo(state: unknown): string | undefined {
  if (!state || typeof state !== 'object' || !('returnTo' in state)) return undefined;
  const { returnTo } = state;
  return typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : undefined;
}

function CaseHeader({
  detail,
  indicator,
  engine,
  isReview,
  returnTo,
  onChangeProduct,
}: {
  detail: CaseDetail;
  indicator: ReactNode;
  engine: CaseAutosave | null;
  isReview: boolean;
  returnTo?: string;
  onChangeProduct?: () => void;
}) {
  const back =
    isReview && detail.stage === 'PROPOSAL_IN_PROGRESS'
      ? { to: `/cases/${detail.id}`, label: 'Back to form', state: returnTo ? { returnTo } : undefined }
      : returnTo
        ? { to: returnTo, label: returnTo.startsWith('/proposals/') ? 'Back to proposal' : returnTo.startsWith('/leads/') ? 'Back to lead' : 'Back' }
        : detail.stage !== 'PROPOSAL_IN_PROGRESS'
          ? { to: `/proposals/${detail.id}`, label: 'Back to proposal' }
          : detail.leadId
            ? { to: `/leads/${detail.leadId}`, label: 'Back to lead' }
            : { to: '/', label: 'Today' };
  const mobileMeta = [
    LOB[detail.lob],
    detail.planTypeLabel,
    [productText(detail.productName, detail.productNameInCatalogue), detail.variantName].filter(Boolean).join(' '),
    detail.productUin ? `UIN ${detail.productUin}` : undefined,
    BUSINESS_TYPE[detail.businessType],
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <header className="mb-5 overflow-hidden rounded-2xl border border-line bg-canvas shadow-[0_1px_2px_rgba(31,36,48,0.04)]">
      <div className="lg:hidden">
        <div className="flex min-h-14 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <Link to={back.to} replace state={'state' in back ? back.state : undefined} className="-ml-2 inline-flex min-h-10 w-fit items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted transition-colors hover:bg-rail hover:text-brand">
            <ArrowLeft className="size-4" /> {back.label}
          </Link>
          <CaseActions detail={detail} engine={engine} />
        </div>
        <div className="px-4 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-ink">
              {isReview ? 'Review' : detail.businessType === 'RENEWAL' ? 'Renewal proposal' : 'Proposal'} {detail.caseReference}
            </h1>
            <Badge tone={stageTone(detail.stage)}>{CASE_STAGE[detail.stage] ?? detail.stage}</Badge>
          </div>
          <p className="mt-1 text-sm font-medium text-ink">
            {detail.proposerName ? `${detail.proposerName} · ` : ''}{detail.insurerName}
          </p>
          <p className="mt-2 text-xs leading-5 text-muted">{mobileMeta}</p>
          {onChangeProduct && (
            <button type="button" onClick={onChangeProduct} className="-ml-2 mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft">
              <Repeat className="size-4" aria-hidden /> Change product
            </button>
          )}
        </div>
      </div>
      <div className="hidden lg:block">
        <div className="flex min-h-14 items-center justify-between gap-3 border-b border-line px-4 py-2 sm:px-5">
          <Link to={back.to} replace state={'state' in back ? back.state : undefined} className="-ml-2 inline-flex min-h-10 w-fit items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted transition-colors hover:bg-rail hover:text-brand">
            <ArrowLeft className="size-4" /> {back.label}
          </Link>
          <div className="flex items-center gap-2 sm:justify-end">
            {indicator}
            <CaseActions detail={detail} engine={engine} />
          </div>
        </div>
        <div className="grid gap-4 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="min-w-0">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
              {isReview ? 'Submission review' : 'Proposal workspace'}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-ink md:text-2xl">
                {isReview ? 'Review' : detail.businessType === 'RENEWAL' ? 'Renewal proposal' : 'Proposal'} {detail.caseReference}
              </h1>
              <Badge tone={stageTone(detail.stage)}>{CASE_STAGE[detail.stage] ?? detail.stage}</Badge>
            </div>
            <p className="mt-1 truncate text-sm font-medium text-ink">
              {detail.proposerName ? `${detail.proposerName} · ` : ''}{detail.insurerName}
            </p>
          </div>
          <div className="flex min-w-0 items-center gap-3 lg:max-w-[23rem]">
            <div className="grid min-w-0 flex-1 grid-cols-2 divide-x divide-line rounded-xl border border-line bg-rail/50 px-3 py-2.5">
              <div className="min-w-0 pr-3">
                <p className="text-[11px] text-muted">Line of business</p>
                <p className="truncate text-sm font-semibold">{LOB[detail.lob]}</p>
              </div>
              <div className="min-w-0 pl-3">
                <p className="text-[11px] text-muted">Product</p>
                <p className="truncate text-sm font-semibold" title={[detail.productName, detail.variantName].filter(Boolean).join(' · ')}>
                  {[detail.productName, detail.variantName].filter(Boolean).join(' · ') || 'Not selected'}
                </p>
              </div>
            </div>
            {onChangeProduct && (
              <button
                type="button"
                onClick={onChangeProduct}
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-line bg-canvas px-3 text-sm font-semibold text-brand transition-colors hover:border-brand/40 hover:bg-brand-soft"
                aria-label="Change product"
                title="Change product"
              >
                <Repeat className="size-4" aria-hidden />
                <span>Change</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

/**
 * Leaving with unsaved changes: in-app navigation first tries to save (most of the time it simply waits for the
 * save in flight), and only asks when that fails; closing or reloading the tab gets the browser's own prompt.
 */
function LeaveGuard({ engine, base }: { engine: CaseAutosave | null; base: string }) {
  const blocker = useBlocker(({ nextLocation }) => !!engine?.hasUnsaved() && !nextLocation.pathname.startsWith(base));
  const [failed, setFailed] = useState(false);
  const latest = useRef(blocker);
  latest.current = blocker;

  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!engine?.hasUnsaved()) return;
      engine.persistNow();
      void engine.flush();
      e.preventDefault();
      // Older browsers show the prompt only when returnValue is set.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [engine]);

  useEffect(() => {
    if (blocker.state !== 'blocked' || !engine) return;
    let live = true;
    setFailed(false);
    engine.flush().then((ok) => {
      if (!live) return;
      if (ok) latest.current.proceed?.();
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [blocker.state, engine]);

  if (blocker.state !== 'blocked') return null;
  return (
    <ConfirmDialog
      open
      onClose={() => blocker.reset()}
      title={failed ? 'Your latest changes aren’t saved' : 'Saving your changes…'}
      actions={
        failed ? (
          <>
            <Button variant="secondary" size="lg" onClick={() => blocker.proceed()}>
              Leave anyway
            </Button>
            <Button size="lg" onClick={() => blocker.reset()}>
              Stay and retry
            </Button>
          </>
        ) : (
          <Button variant="secondary" size="lg" onClick={() => blocker.reset()}>
            Stay on this page
          </Button>
        )
      }
    >
      {failed ? (
        'We couldn’t reach the server. If you leave, the changes stay on this device and come back the next time you open this proposal.'
      ) : (
        <span className="flex items-center gap-2">
          <Spinner className="size-4" /> One moment, then we’ll take you there.
        </span>
      )}
    </ConfirmDialog>
  );
}
