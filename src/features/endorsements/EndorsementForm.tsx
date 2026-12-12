import { ArrowLeft, UserRoundPlus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { problemMessage } from '../../lib/api';
import { LOB } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { Stepper, type StepItem } from '../../ui/Stepper';
import { useToast } from '../../ui/Toast';
import { useIsDesktop } from '../../ui/useIsDesktop';
import { usePolicy } from '../policies/api';
import { AssignEndorsementSheet, type Target } from './ActionSheets';
import { endorsementKeys, isStale, ownWrites, useEndorsementForm, useEndorsementReasons } from './api';
import type { DetailsValues } from './DetailsFields';
import { StatusBadge } from './EndorsementBits';
import { cardOrder, CONFLICT_MESSAGE, firstOpenStep, numberText, reasonSections, stepFromParam, type StepKey } from './model';
import { CardCtx, scrollToFirstError, type CardContext, type CardHandle } from './form/CardShell';
import { DetailsCard } from './form/DetailsCard';
import { DocumentsCard } from './form/DocumentsCard';
import { PremiumCard } from './form/PremiumCard';
import { SectionCards } from './form/SectionCards';
import { StatusCard } from './form/StatusCard';
import { TransferCard } from './form/TransferCard';
import type { EndorsementView } from './types';

/**
 * The endorsement form: cards in order (Details, what changes, transfer, premium, documents, status), each saved on its own.
 * A full-height sheet on phones, a page with a stepper from md up. "Save & Proceed" saves every card with unsaved edits, in
 * order, stops at the first one the server refuses, and otherwise moves on to the next step; on the last step it saves and
 * goes back to the list. The step is kept in `?step=` (refresh and shared links keep the place); without one the form opens
 * on the first step still missing something, so a draft just started from its reasons opens on Changes.
 */
export function EndorsementForm({ view }: { view: EndorsementView }) {
  const navigate = useNavigate();
  const location = useLocation();
  // Opened straight from a link: "Back" goes to the list, even after `?step=` replaced the entry.
  const direct = useRef(location.key === 'default').current;
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const qc = useQueryClient();
  const wide = useIsDesktop();
  const policy = usePolicy(view.policy.id);
  const formView = useEndorsementForm(view.policy.id, view.id);
  const reasons = useEndorsementReasons(view.policy.lob);
  const cards = useRef(new Map<string, { current: CardHandle }>());
  const [leaving, setLeaving] = useState(false);
  const [details, setDetails] = useState<DetailsValues>();
  // Bumped when the server answers a stale version: every card is rebuilt from the fresh endorsement.
  const [reload, setReload] = useState(0);
  const [assigning, setAssigning] = useState(false);
  const [busy, setBusy] = useState(false);
  // The version the cards were seeded from, moved on by this form's own writes. Saves go against it, never against whatever the cache holds.
  const seeded = useRef(view.version);
  const reseed = useCallback((to: number) => {
    if (to === seeded.current) return;
    seeded.current = to;
    setReload((n) => n + 1);
    setDetails(undefined);
    toast(CONFLICT_MESSAGE, 'error');
  }, [toast]);
  useEffect(() => {
    // A version this form wrote itself is not a change by someone else.
    if (view.version === ownWrites.get(view.id)) seeded.current = view.version;
    else reseed(view.version);
  }, [view.version, view.id, reseed]);
  const versionNow = () => {
    const own = ownWrites.get(view.id);
    return own !== undefined && own >= seeded.current ? own : seeded.current;
  };

  const register = useCallback((id: string, handle: { current: CardHandle }) => {
    cards.current.set(id, handle);
    return () => {
      if (cards.current.get(id) === handle) cards.current.delete(id);
    };
  }, []);
  const ctx = useMemo<CardContext>(() => ({
    endorsement: view,
    version: versionNow,
    latest: () => qc.getQueryData<EndorsementView>(endorsementKeys.one(view.id)) ?? view,
    register,
    onConflict: (e: unknown) => {
      if (!isStale(e)) return false;
      // The write already stored the fresh endorsement; rebuild the cards from it.
      reseed(qc.getQueryData<EndorsementView>(endorsementKeys.one(view.id))?.version ?? view.version);
      return true;
    },
    saveFirst: async (cardId: string) => {
      const handle = cards.current.get(cardId);
      return !handle || !handle.current.dirty() || handle.current.save();
    },
    showProblem: (cardId, problem) => {
      cards.current.get(cardId)?.current.showProblem?.(problem);
      setTimeout(() => scrollToFirstError(), 50);
    },
    busy,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [view, qc, register, reseed, busy]);

  const motor = !!view.transfer;
  const lines = formView.data?.form.sections ?? [];
  const hasChanges = lines.some((s) => s.fields.some((f) => f.editable));
  const steps: (StepItem & { key: StepKey })[] = [
    { key: 'details', label: 'Details' },
    ...(hasChanges ? [{ key: 'changes' as const, label: 'Changes' }] : []),
    ...(motor ? [{ key: 'transfer' as const, label: 'Transfer' }] : []),
    { key: 'premium', label: 'Premium' },
    { key: 'documents', label: 'Documents' },
    { key: 'status', label: 'Status' },
  ];
  const keys = steps.map((s) => s.key);
  const loading = policy.isLoading || formView.isLoading || reasons.isLoading;
  const failure = policy.error ?? formView.error ?? reasons.error;
  const ready = policy.data && formView.data && reasons.data;
  const named = stepFromParam(params.get('step'), keys);
  // The steps are known once the form definition is in (Changes depends on it); until then the URL's step or Details.
  const stepKey = named ?? (ready ? firstOpenStep(view, keys) : 'details');
  const step = Math.max(0, keys.indexOf(stepKey));
  const setStepParam = useCallback(
    (key: StepKey) => setParams((p) => { p.set('step', key); return p; }, { replace: true, state: location.state }),
    [setParams, location.state],
  );
  // While the form scrolls itself to a step, the scroll-spy below stays quiet (until this time).
  const spyPausedUntil = useRef(0);
  const scrollToStep = (key: StepKey, behavior: ScrollBehavior) => {
    spyPausedUntil.current = Date.now() + 1000;
    document.getElementById(`card-${key}`)?.scrollIntoView({ behavior, block: 'start' });
  };
  const goTo = (i: number) => {
    setStepParam(keys[i]);
    scrollToStep(keys[i], 'smooth');
  };
  // Once the cards are in: write the step the form opened on into the URL and bring its card into view. Two frames, so
  // the phone sheet has laid out (its slide-in is a transform, which does not move the scroll positions).
  const opened = useRef(false);
  useEffect(() => {
    if (!ready || opened.current) return;
    opened.current = true;
    if (!named) setStepParam(stepKey);
    if (step === 0) return;
    spyPausedUntil.current = Date.now() + 1000;
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => scrollToStep(stepKey, 'auto')); });
    return () => cancelAnimationFrame(frame);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  // Scroll-spy: the step follows the card the user scrolled to (URL replaced, no scrolling), so "Save & Proceed" moves on
  // from there. A card is current once its top passes 35% of the scroll area; at the very end, the last card in view.
  const spy = useRef({ step: stepKey, set: setStepParam });
  spy.current = { step: stepKey, set: setStepParam };
  const keyList = keys.join();
  useEffect(() => {
    if (!ready) return;
    const els = keyList.split(',').flatMap((k) => document.getElementById(`card-${k}`) ?? []);
    if (!els.length) return;
    const scroller = scrollParent(els[0]);
    const pick = () => {
      if (Date.now() < spyPausedUntil.current) return;
      const box = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
      const line = box.top + (box.bottom - box.top) * 0.35;
      const end = scroller ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2 : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      let at = els[0];
      for (const el of els) {
        const top = el.getBoundingClientRect().top;
        if (top <= line || (end && top < box.bottom)) at = el;
      }
      const key = at.id.slice('card-'.length) as StepKey;
      if (key !== spy.current.step) spy.current.set(key);
    };
    // A thin band at 35% catches tops passing the line; the last card coming into view catches the end of the form.
    const band = new IntersectionObserver(pick, { root: scroller, rootMargin: '-35% 0px -64% 0px' });
    const tail = new IntersectionObserver(pick, { root: scroller, threshold: [0, 0.5, 1] });
    els.forEach((el) => band.observe(el));
    tail.observe(els[els.length - 1]);
    return () => {
      band.disconnect();
      tail.disconnect();
    };
  }, [ready, keyList]);

  const unsaved = () => [...cards.current.values()].some((h) => h.current.dirty());
  const back = () => (!direct ? navigate(-1) : navigate('/endorsements'));
  const cancel = () => (unsaved() ? setLeaving(true) : back());

  const sectionCodes = useMemo(() => (formView.data?.form.sections ?? []).map((s) => s.code), [formView.data]);
  /** Saves each card with unsaved edits in the declared order (Details, sections, Transfer, Premium, Documents); false (and the first error in view) when one is refused. */
  const saveCards = async () => {
    for (const id of cardOrder([...cards.current.keys()], sectionCodes)) {
      const handle = cards.current.get(id);
      if (!handle || !handle.current.dirty()) continue;
      if (!(await handle.current.save())) {
        setTimeout(() => scrollToFirstError(), 50);
        return false;
      }
    }
    return true;
  };
  // Stable for the status card; always runs the latest closure (section order, handles).
  const saveRef = useRef(saveCards);
  saveRef.current = saveCards;
  const saveAll = useCallback(async () => {
    setBusy(true);
    try {
      return await saveRef.current();
    } finally {
      setBusy(false);
    }
  }, []);
  const target: Target = { id: view.id, version: view.version, label: `${numberText(view)} · ${view.policy.policyNumber ?? view.policy.coverNoteNumber ?? ''}`, assigneeUserId: view.assignee?.userId, assigneeName: view.assignee?.name };
  const last = step === steps.length - 1;
  const stepper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Keeps the current chevron in sight on a narrow row, without scrolling the page.
    const row = stepper.current?.querySelector('ol');
    const at = row?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!row || !at || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft += at.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - at.offsetWidth) / 2;
  }, [step]);
  const proceed = async () => {
    const edited = unsaved();
    if (!(await saveAll())) return;
    if (edited) toast('Saved');
    if (last) navigate('/endorsements');
    else goTo(step + 1);
  };

  // The reasons saved on the Details card point to the cards that open first.
  const chosen = details ?? undefined;
  const suggested = useMemo(() => {
    const ids = new Set(chosen?.reasonIds ?? view.reasons.map((r) => r.reasonId).filter(Boolean));
    return new Set((reasons.data ?? []).filter((r) => r.id && ids.has(r.id)).flatMap((r) => r.suggestedSections ?? []));
  }, [chosen, view.reasons, reasons.data]);
  // The sections Changes shows before "Show all sections"; every section when "Other" is chosen.
  const focus = useMemo(
    () => reasonSections(reasons.data ?? [], chosen?.reasonIds ?? view.reasons.flatMap((r) => (r.reasonId ? [r.reasonId] : [])), chosen ? chosen.otherSelected : view.reasons.some((r) => !r.reasonId)),
    [chosen, view.reasons, reasons.data],
  );
  const title = `Endorsement · ${view.policy.policyNumber ?? view.policy.coverNoteNumber ?? ''}`.trim();

  const content = (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={view.status} entryMode={view.entryMode} />
        {view.endorsementNumber && <span className="font-semibold">{view.endorsementNumber}</span>}
        <span className="text-sm text-muted">{[view.policy.customerName, LOB[view.policy.lob] ?? view.policy.lob, view.policy.insurerName].filter(Boolean).join(' · ')}</span>
        {view.aged && <Badge tone="danger">{view.ageingDays} days open</Badge>}
        {view.actions.assign && (
          <span className="ml-auto flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setAssigning(true)}><UserRoundPlus className="size-4" aria-hidden /> Assign</Button>
          </span>
        )}
      </div>
      {view.warnings.map((w) => <Alert key={w.code} tone="info">{w.message}</Alert>)}
      {/* Chevrons on phones too, so any step (Status, to finish) is one tap away; the row scrolls sideways to the current one. */}
      <div ref={stepper}>
        <Stepper label="Endorsement steps" steps={steps} current={step} mobile="chevrons" onStepClick={goTo} />
      </div>
      {loading && <PageSpinner />}
      {failure && !ready && (
        <div className="flex flex-col items-start gap-3">
          <Alert>{problemMessage(failure)}</Alert>
          <Button variant="secondary" onClick={() => { void policy.refetch(); void formView.refetch(); void reasons.refetch(); }}>Try again</Button>
        </div>
      )}
      {ready && (
        <CardCtx.Provider value={ctx}>
          <DetailsCard key={`details-${reload}`} reasons={reasons.data} onValue={setDetails} />
          <SectionCards key={`sections-${reload}`} def={formView.data.form} formView={formView.data} policy={policy.data} endorsement={view} suggested={suggested} focus={focus} />
          {motor && <TransferCard key={`transfer-${reload}`} locks={formView.data.locks} />}
          <PremiumCard key={`premium-${reload}`} />
          <DocumentsCard key={`docs-${reload}`} />
          <StatusCard beforeAction={saveAll} />
        </CardCtx.Provider>
      )}
    </div>
  );

  const bar = (
    <div className="flex items-center gap-3">
      <Button variant="secondary" size="lg" className="flex-1 md:flex-none" onClick={cancel}>Cancel</Button>
      <Button size="lg" className="flex-[2] md:ml-auto md:flex-none" loading={busy} disabled={!ready || busy} onClick={() => void proceed()}>{last ? 'Save & Close' : 'Save & Proceed'}</Button>
    </div>
  );

  return (
    <>
      {wide ? (
        <div className="flex flex-col gap-5 pb-24">
          <header>
            <button type="button" onClick={cancel} className="-ml-1 mb-2 flex items-center gap-2 rounded px-1 py-1 text-sm hover:text-brand"><ArrowLeft className="size-4" /> Back</button>
            <h1 className="text-2xl font-semibold">{title}</h1>
          </header>
          {content}
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-canvas px-8 py-3 md:pl-28 lg:pl-68">
            <div className="mx-auto max-w-6xl">{bar}</div>
          </div>
        </div>
      ) : (
        <Sheet open onClose={cancel} title={title} footer={bar}>{content}</Sheet>
      )}
      {assigning && <AssignEndorsementSheet target={{ ...target, version: ctx.version() }} onClose={() => setAssigning(false)} onConflict={ctx.onConflict} />}
      <ConfirmDialog
        open={leaving}
        title="Leave without saving?"
        onClose={() => setLeaving(false)}
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={() => setLeaving(false)}>Keep editing</Button>
            <Button variant="danger" size="lg" onClick={() => { setLeaving(false); back(); }}>Leave</Button>
          </>
        }
      >
        Some cards have changes you have not saved. Cards you saved are kept on the draft.
      </ConfirmDialog>
    </>
  );
}

/** The nearest ancestor that scrolls (the phone sheet's body), or null for the page itself. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if ((y === 'auto' || y === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
