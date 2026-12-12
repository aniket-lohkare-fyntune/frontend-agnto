import { Check } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { ApiProblem, problemMessage } from '../../../lib/api';
import { Button } from '../../../ui/Button';
import { useSaveCard } from '../api';
import { cardProblem, type CardProblem } from '../model';
import type { CardChange, EndorsementView } from '../types';

/** What the page lets a card do: save itself against the latest version, and be saved with the others by "Save & Proceed". */
export interface CardHandle {
  dirty: () => boolean;
  save: () => Promise<boolean>;
  /** Shows a problem the server raised from another card's action (a decision) on this card. */
  showProblem?: (p: CardProblem) => void;
}

export interface CardContext {
  endorsement: EndorsementView;
  /** The endorsement's version now (a save a moment ago moved it). */
  version: () => number;
  /** The endorsement as the cache holds it now. */
  latest: () => EndorsementView;
  register: (id: string, handle: MutableRefObject<CardHandle>) => () => void;
  /**
   * A write answered with a stale version: the fresh endorsement is already in the cache; this reloads the cards from it
   * (their unsaved edits are dropped, never resent against the new version) and says so. True when it was a conflict.
   */
  onConflict: (e: unknown) => boolean;
  /** Saves the card with this handle id first when it has unsaved edits (true when nothing stops the caller). */
  saveFirst: (cardId: string) => Promise<boolean>;
  /** Puts a problem on the card with this handle id and scrolls to the first error. */
  showProblem: (cardId: string, p: CardProblem) => void;
  /** True while cards are being saved: actions that follow wait. */
  busy: boolean;
}

export const CardCtx = createContext<CardContext | null>(null);

export function useCardContext(): CardContext {
  const ctx = useContext(CardCtx);
  if (!ctx) throw new Error('A card must sit inside the endorsement form');
  return ctx;
}

/** Puts a card's `dirty` and `save` where "Save & Proceed" finds them; call it every render with fresh closures. */
export function useCardHandle(id: string, handle: CardHandle) {
  const ctx = useCardContext();
  const ref = useRef(handle);
  ref.current = handle;
  const { register } = ctx;
  useEffect(() => register(id, ref), [id, register]);
}

/**
 * The state every card shares: saving against the current version, the last problem read into field messages and a
 * footer summary, and the saved tick. `run` resolves true on success.
 */
export function useCardSaver() {
  const ctx = useCardContext();
  const save = useSaveCard(ctx.endorsement.id);
  const [problem, setProblem] = useState<CardProblem>();
  const [saved, setSaved] = useState(false);
  const run = async (build: (version: number) => CardChange): Promise<boolean> => {
    setProblem(undefined);
    try {
      await save.mutateAsync(build(ctx.version()));
      setSaved(true);
      return true;
    } catch (e) {
      setSaved(false);
      if (ctx.onConflict(e)) return false;
      setProblem(e instanceof ApiProblem ? cardProblem(e) : { fields: {}, summary: problemMessage(e), message: problemMessage(e), stale: false });
      return false;
    }
  };
  return { run, problem, setProblem, saving: save.isPending, saved, setSaved, fields: problem?.fields ?? {} };
}

/** A numbered card of the form; the anchor is how the stepper and "Save & Proceed" scroll to it. */
export function Card({ id, title, hint, saved, children }: { id: string; title: string; hint?: ReactNode; saved?: boolean; children: ReactNode }) {
  return (
    <section id={`card-${id}`} aria-labelledby={`card-${id}-title`} className="scroll-mt-4 rounded-2xl border border-line p-4 md:p-5">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id={`card-${id}-title`} className="text-lg font-semibold">{title}</h2>
          {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
        </div>
        {saved && <span className="inline-flex items-center gap-1 text-sm font-medium text-stage-done"><Check className="size-4" aria-hidden /> Saved</span>}
      </header>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

/** The card's own Save and a one-line summary of what is wrong. */
export function CardFooter({ onSave, saving, summary, label = 'Save', disabled }: { onSave: () => void; saving: boolean; summary?: string; label?: string; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
      <p role={summary ? 'alert' : undefined} className="min-w-0 flex-1 text-sm text-danger">{summary}</p>
      <Button variant="secondary" loading={saving} disabled={disabled} onClick={onSave}>{label}</Button>
    </div>
  );
}

const FOCUSABLE = 'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Scrolls to and focuses the first field with an error inside `root` (or the document). A group marked invalid (a
 * fieldset of checkboxes, a radio group) focuses its first control a keyboard would reach.
 */
export function scrollToFirstError(root: ParentNode = document) {
  const el = root.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const target = el.matches(FOCUSABLE) ? el : el.matches('[aria-invalid="true"]') ? el.querySelector<HTMLElement>(FOCUSABLE) : null;
  target?.focus({ preventScroll: true });
}
