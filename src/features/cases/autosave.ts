import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Path, UseFormReturn } from 'react-hook-form';
import { ApiProblem, problemMessage } from '../../lib/api';
import { isBlankDeep } from '../../ui/RepeatableCards';
import { useOnline } from '../../ui/useIsDesktop';
import { deviceDraftKey, purgeExpiredDeviceDrafts, readDeviceDraft, removeDeviceDraft, writeDeviceDraft } from '../../lib/deviceDrafts';
import { applyFormProblem } from '../forms/api';
import type { FormContext, FormDefinition, FormValues, ItemValues, SectionValues } from '../forms/types';
import { toSectionPayload } from '../forms/values';
import { newIdempotencyKey } from './api';
import { caseFormValues, remapItemErrors } from './progress';
import type { CaseDetail, CaseSection, SectionSaveResult } from './types';

/**
 * Autosave for a case form (story S5.4). Every edit marks its section dirty and (re)starts a 1.5 s idle timer;
 * leaving a section saves it at once. One PATCH is in flight at a time; the payload is built from the form when it
 * is sent, so it is always the latest, and the version each response returns is carried into the next request.
 *
 * Nothing the agent typed is ever dropped: a section stays dirty until a save that started after its last edit
 * succeeds; network failures retry (with backoff, and as soon as the browser is back online); a 409 refetches the
 * case and either applies the other person's changes (sections the agent hasn't touched) or raises a conflict for
 * the section (Keep mine / Use theirs). Dirty sections are also kept in localStorage, so a killed tab or a dead
 * battery doesn't lose them; they are restored the next time the case opens. What that device copy may hold, and
 * for how long, is the policy in lib/deviceDrafts.ts (no PAN/Aadhaar, per tenant + user + case, 7 days, cleared on
 * sign-out).
 */

const IDLE_MS = 1500;
const RETRY_MS = [3000, 10_000, 30_000];
/** 409s in a row (each after a refetch) before giving up: a server that keeps refusing must not loop the client. */
const MAX_STALE_RETRIES = 3;
/** Identifiers that are never written to the device. */
const SECRET_KINDS = ['PAN', 'AADHAAR'];
/** A PAN the server sent back masked; sending it back is a no-op, so it isn't sent. */
const MASKED_PAN = /^X{5}\d{4}X$|^X{10}$/;

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'offline';

export interface AutosaveSnapshot {
  status: AutosaveStatus;
  savedAt?: Date;
  message?: string;
  /** Some edit is not on the server yet. */
  dirty: boolean;
  /** Section code → the server's version of a section the agent also changed. */
  conflicts: Record<string, CaseSection>;
  /** The case left the draft stage (submitted elsewhere); nothing more is saved. */
  notEditable: boolean;
  /** Unsaved edits from an earlier visit on this device were put back into the form. */
  restored: boolean;
}

interface Options {
  caseId: string;
  tenantId: string;
  userId: string;
  def: FormDefinition;
  form: UseFormReturn<FormValues>;
  context: FormContext;
  initial: CaseDetail;
  save: (code: string, payload: SectionValues, version: number) => Promise<SectionSaveResult>;
  refetch: () => Promise<CaseDetail>;
}

type Failure = { kind: 'network' | 'invalid' | 'error'; message?: string };

/** Key-sorted JSON, so two copies of a section compare equal whatever order the server wrote the keys in. */
function stable(v: unknown): string {
  if (v === undefined) return 'null';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined && o[k] !== null)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
    .join(',')}}`;
}

/** `insuredItemId` (a nominee's member) is left out, so a backup written before the server sent it still matches. */
const sectionJson = (s: CaseSection | undefined) => stable({ values: s?.values ?? {}, items: s?.items?.map(({ insuredItemId: _unused, ...item }) => item) ?? null });

interface Backup {
  /** Section code → the form values the agent had not saved yet. */
  sections: Record<string, SectionValues>;
  /** Section code → the server's copy of that section the edits were based on. */
  base: Record<string, string>;
}

export class CaseAutosave {
  opts: Options;
  private version: number;
  private seq = new Map<string, number>();
  private savedSeq = new Map<string, number>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private queue: string[] = [];
  private inFlight: string | null = null;
  private baseline = new Map<string, string>();
  private failure: Failure | null = null;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private retries = 0;
  private staleRetries = 0;
  /** The section in flight and, for a repeatable one, the form index of each item sent (blank new cards are not). */
  private sentIndexes: number[] = [];
  private applying = false;
  private stopped = false;
  private restoreDone = false;
  private waiters: ((ok: boolean) => void)[] = [];
  private listeners = new Set<() => void>();
  private backupTimer?: ReturnType<typeof setTimeout>;
  private snap: AutosaveSnapshot = { status: 'idle', dirty: false, conflicts: {}, notEditable: false, restored: false };

  constructor(opts: Options) {
    this.opts = opts;
    this.version = opts.initial.version;
    for (const s of opts.def.sections) this.baseline.set(s.code, sectionJson(opts.initial.sections[s.code]));
    if (!caseEditable(opts.initial)) this.snap = { ...this.snap, notEditable: true };
    purgeExpiredDeviceDrafts();
  }

  /* ---------- store ---------- */

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  snapshot = () => this.snap;

  private set(change: Partial<AutosaveSnapshot>) {
    this.snap = { ...this.snap, ...change };
    this.listeners.forEach((l) => l());
  }

  /** The status shown by the SaveIndicator, derived from the engine's state. */
  private publish(extra: Partial<AutosaveSnapshot> = {}) {
    const dirty = this.dirtyCodes().length > 0;
    let status: AutosaveStatus;
    let message: string | undefined;
    const next = { ...this.snap, ...extra };
    if (next.notEditable) {
      status = 'error';
      message = 'This proposal can’t be edited any more';
    } else if (this.inFlight) status = 'saving';
    else if (Object.keys(next.conflicts).length) {
      status = 'error';
      message = 'Not saved · choose whose changes to keep';
    } else if (this.failure?.kind === 'network' && dirty) status = navigator.onLine ? 'error' : 'offline';
    else if (this.failure && dirty) {
      status = 'error';
      message = this.failure.message;
    } else if (dirty) status = next.savedAt ? 'saved' : 'idle';
    else status = next.savedAt ? 'saved' : 'idle';
    // Changes put back from the device are all saved now: the notice about them has nothing left to say.
    const settled = !dirty && !this.inFlight && !this.failure && !Object.keys(next.conflicts).length;
    const restored = next.restored && !(settled && !extra.restored);
    this.set({ ...extra, status, message, dirty, restored });
  }

  /* ---------- dirty tracking ---------- */

  private isDirty = (code: string) => (this.seq.get(code) ?? 0) > (this.savedSeq.get(code) ?? 0);
  private dirtyCodes = () => [...this.seq.keys()].filter(this.isDirty);

  /** Called for every change react-hook-form reports. */
  onChange(name: string | undefined) {
    if (this.applying || this.stopped || !name || this.snap.notEditable) return;
    if (/\.(id|_cid)$/.test(name)) return;
    const code = name.split('.')[0];
    if (!this.opts.def.sections.some((s) => s.code === code)) return;
    this.seq.set(code, (this.seq.get(code) ?? 0) + 1);
    if (this.failure?.kind === 'invalid') this.failure = null;
    clearTimeout(this.timers.get(code));
    this.timers.set(
      code,
      setTimeout(() => {
        this.timers.delete(code);
        this.enqueue(code);
      }, IDLE_MS),
    );
    this.scheduleBackup();
    if (!this.snap.dirty) this.publish();
  }

  private enqueue(code: string, front = false) {
    if (!this.queue.includes(code)) front ? this.queue.unshift(code) : this.queue.push(code);
    void this.pump();
  }

  /** Saves a section now (the agent left it). */
  saveNow(code: string) {
    clearTimeout(this.timers.get(code));
    this.timers.delete(code);
    if (this.isDirty(code)) this.enqueue(code);
  }

  /** Saves everything dirty; resolves true once all of it is on the server, false when something failed. */
  flush(): Promise<boolean> {
    if (this.snap.notEditable || this.stopped) return Promise.resolve(false);
    for (const [code, t] of this.timers) {
      clearTimeout(t);
      this.timers.delete(code);
    }
    for (const code of this.dirtyCodes()) if (!this.snap.conflicts[code] && !this.queue.includes(code)) this.queue.push(code);
    if (!this.inFlight && !this.queue.length) return Promise.resolve(this.dirtyCodes().length === 0);
    const done = new Promise<boolean>((resolve) => this.waiters.push(resolve));
    // An explicit flush tries again now rather than waiting for the retry timer.
    this.failure = null;
    clearTimeout(this.retryTimer);
    void this.pump();
    return done;
  }

  retry = () => {
    this.failure = null;
    this.retries = 0;
    this.staleRetries = 0;
    clearTimeout(this.retryTimer);
    void this.flush();
  };

  /** Back online: carry on where the network dropped. */
  online() {
    if (this.failure?.kind === 'network') this.retry();
    else void this.pump();
  }

  currentVersion = () => this.version;

  /** Read live (not from the last render) by the leave guard. */
  hasUnsaved = () => !this.stopped && !this.snap.notEditable && (this.dirtyCodes().length > 0 || this.inFlight !== null);

  /** The page is being hidden (app switch, lock screen): write the device copy now rather than after its debounce. */
  persistNow = () => {
    if (!this.stopped) this.writeBackup();
  };

  /** Catches up with the server after another write moved the case on (e.g. a submit answered 409). */
  async refresh() {
    await this.resolveStale(null);
    void this.pump();
  }

  /** Why the last save failed, if it did: a connection problem, or values the server refused. */
  failureKind = () => this.failure?.kind;

  /** (Re)starts saving when the page mounts: puts back a device copy once, and saves whatever is still dirty. */
  start() {
    this.stopped = false;
    if (!this.restoreDone) {
      this.restoreDone = true;
      this.restore();
    }
    for (const code of this.dirtyCodes()) if (!this.snap.conflicts[code] && !this.queue.includes(code)) this.queue.push(code);
    void this.pump();
  }

  /** Stops saving (the draft is being deleted or the page closes); unsaved edits stay in the device copy. */
  stop() {
    if (!this.stopped) this.writeBackup();
    this.stopped = true;
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    clearTimeout(this.retryTimer);
    clearTimeout(this.backupTimer);
    this.settle(false);
  }

  /** After a deliberate discard (draft deleted): forget the device copy too. */
  discard() {
    this.stop();
    this.seq.clear();
    this.savedSeq.clear();
    this.removeBackup();
    this.set({ dirty: false });
  }

  private settle(ok: boolean) {
    const ws = this.waiters;
    this.waiters = [];
    ws.forEach((w) => w(ok));
  }

  /* ---------- saving ---------- */

  private async pump(): Promise<void> {
    if (this.inFlight || this.stopped || this.snap.notEditable) return;
    if (this.failure && this.failure.kind !== 'invalid') {
      this.settle(false);
      return;
    }
    if (!navigator.onLine) {
      this.failure = { kind: 'network' };
      this.publish();
      this.settle(false);
      return;
    }
    const at = this.queue.findIndex((c) => !this.snap.conflicts[c]);
    if (at < 0 && this.waiters.length && !this.failure) {
      // Someone is waiting for everything to be saved: edits made meanwhile go now rather than after their timer.
      const late = this.dirtyCodes().filter((c) => !this.snap.conflicts[c] && this.timers.has(c));
      if (late.length) {
        for (const c of late) {
          clearTimeout(this.timers.get(c));
          this.timers.delete(c);
          this.queue.push(c);
        }
        return this.pump();
      }
    }
    if (at < 0) {
      this.publish();
      this.settle(this.dirtyCodes().length === 0);
      return;
    }
    const [code] = this.queue.splice(at, 1);
    if (!this.isDirty(code)) return this.pump();

    this.inFlight = code;
    this.publish();
    const sentSeq = this.seq.get(code) ?? 0;
    const { payload, newCids, sentIds, sentIndexes } = this.payload(code);
    this.sentIndexes = sentIndexes;
    try {
      const res = await this.opts.save(code, payload, this.version);
      this.version = res.version;
      this.baseline.set(code, sectionJson({ values: res.values, items: res.items }));
      this.mergeItemIds(code, res, newCids, sentIds);
      if ((this.seq.get(code) ?? 0) === sentSeq) this.savedSeq.set(code, sentSeq);
      else if (!this.timers.has(code)) this.queue.push(code);
      this.clearServerErrors(code);
      this.failure = null;
      this.retries = 0;
      this.staleRetries = 0;
      this.inFlight = null;
      this.writeBackup();
      this.publish({ savedAt: new Date() });
    } catch (e) {
      this.inFlight = null;
      await this.handleFailure(code, e);
    }
    if (!this.failure || this.failure.kind === 'invalid') void this.pump();
  }

  private async handleFailure(code: string, e: unknown) {
    if (e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION') {
      if (++this.staleRetries > MAX_STALE_RETRIES) {
        // Refetched and resent several times and still refused: stop and let the agent retry by hand.
        this.staleRetries = 0;
        this.queue.unshift(code);
        this.failure = { kind: 'error', message: 'Couldn’t save · the proposal keeps changing elsewhere' };
        this.publish();
        this.settle(false);
        return;
      }
      await this.resolveStale(code);
      return;
    }
    if (e instanceof ApiProblem && (e.code === 'CASE_NOT_EDITABLE' || e.code === 'CASE_NOT_FOUND')) {
      this.failure = { kind: 'error', message: problemMessage(e) };
      this.publish({ notEditable: true });
      this.settle(false);
      return;
    }
    if (e instanceof ApiProblem && e.status === 422) {
      // A format problem the client didn't catch: show it on the field. The section saves again on its next edit.
      const section = this.opts.def.sections.find((s) => s.code === code);
      applyFormProblem(remapItemErrors(e, section?.repeatable ? { [code]: this.sentIndexes } : {}) as ApiProblem, this.opts.form.setError);
      this.failure = { kind: 'invalid', message: 'Not saved · fix the highlighted field' };
      this.publish();
      this.settle(false);
      return;
    }
    const network = !(e instanceof ApiProblem) || e.status >= 500 || e.status === 408 || e.status === 429;
    this.queue.unshift(code);
    this.failure = network ? { kind: 'network' } : { kind: 'error', message: problemMessage(e) };
    if (network) {
      clearTimeout(this.retryTimer);
      const delay = RETRY_MS[Math.min(this.retries++, RETRY_MS.length - 1)];
      this.retryTimer = setTimeout(() => {
        if (this.failure?.kind === 'network') {
          this.failure = null;
          void this.pump();
        }
      }, delay);
    }
    this.publish();
    this.settle(false);
  }

  /**
   * Someone else saved the case. Sections they changed that the agent hasn't touched take their values; sections
   * both changed become conflicts; everything else is simply saved again on the new version.
   */
  private async resolveStale(code: string | null) {
    let fresh: CaseDetail;
    try {
      fresh = await this.opts.refetch();
    } catch (e) {
      if (code) this.queue.unshift(code);
      this.failure = { kind: 'network', message: problemMessage(e) };
      this.publish();
      this.settle(false);
      return;
    }
    this.version = fresh.version;
    if (!caseEditable(fresh)) {
      this.publish({ notEditable: true });
      this.settle(false);
      return;
    }
    const conflicts = { ...this.snap.conflicts };
    for (const s of this.opts.def.sections) {
      const json = sectionJson(fresh.sections[s.code]);
      if (json === this.baseline.get(s.code)) continue;
      if (this.isDirty(s.code)) conflicts[s.code] = fresh.sections[s.code] ?? {};
      else {
        this.applySection(s.code, fresh.sections[s.code]);
        this.baseline.set(s.code, json);
      }
    }
    if (code && !conflicts[code]) this.queue.unshift(code);
    this.publish({ conflicts });
  }

  /** Keep mine: save the agent's values over the other person's. */
  keepMine(code: string) {
    const theirs = this.snap.conflicts[code];
    if (!theirs) return;
    const conflicts = { ...this.snap.conflicts };
    delete conflicts[code];
    this.baseline.set(code, sectionJson(theirs));
    this.publish({ conflicts });
    this.enqueue(code, true);
  }

  /** Use theirs: replace the agent's values for the section with the server's. */
  useTheirs(code: string) {
    const theirs = this.snap.conflicts[code];
    if (!theirs) return;
    const conflicts = { ...this.snap.conflicts };
    delete conflicts[code];
    this.applySection(code, theirs);
    this.baseline.set(code, sectionJson(theirs));
    this.savedSeq.set(code, this.seq.get(code) ?? 0);
    this.clearServerErrors(code);
    this.writeBackup();
    this.publish({ conflicts });
    void this.pump();
  }

  /** The body for a section: the contract payload, less new items still blank and PANs echoed back masked. */
  private payload(code: string) {
    const { def, form, context } = this.opts;
    const section = def.sections.find((s) => s.code === code)!;
    const newCids: string[] = [];
    const sentIds = new Set<string>();
    const sentIndexes: number[] = [];
    if (section.repeatable) {
      // Tag new items so the ids the server gives them can be put back on the right card, even if cards move meanwhile.
      const items = (form.getValues(`${code}.items` as Path<FormValues>) ?? []) as unknown as (ItemValues & { _cid?: string })[];
      this.applying = true;
      try {
        items.forEach((it, i) => {
          if (!it.id && !it._cid) form.setValue(`${code}.items.${i}._cid` as Path<FormValues>, newIdempotencyKey() as never);
        });
      } finally {
        this.applying = false;
      }
    }
    const values = form.getValues();
    const payload = toSectionPayload(def, values, code, context);
    const panKeys = section.fields.filter((f) => f.validation?.kind === 'PAN').map((f) => f.key);
    const strip = (vals: Record<string, unknown>) => {
      for (const k of panKeys) if (typeof vals[k] === 'string' && MASKED_PAN.test(vals[k] as string)) delete vals[k];
    };
    strip(payload.values);
    if (payload.items) {
      const src = (values[code]?.items ?? []) as (ItemValues & { _cid?: string })[];
      payload.items = payload.items.filter((it, i) => {
        if (it.id) {
          sentIds.add(it.id);
          sentIndexes.push(i);
          return true;
        }
        if (isBlankDeep(src[i]?.values)) return false;
        newCids.push(src[i]?._cid ?? '');
        sentIndexes.push(i);
        return true;
      });
      payload.items.forEach((it) => strip(it.values));
    }
    return { payload, newCids, sentIds, sentIndexes };
  }

  /** New items get their ids from the response, so the next save updates them instead of adding them again. */
  private mergeItemIds(code: string, res: SectionSaveResult, newCids: string[], sentIds: Set<string>) {
    if (!newCids.length || !res.items) return;
    const created = res.items.filter((i) => !sentIds.has(i.id)).map((i) => i.id);
    const byCid = new Map(newCids.map((cid, k) => [cid, created[k]] as const).filter(([cid, id]) => cid && id));
    const { form } = this.opts;
    const items = (form.getValues(`${code}.items` as Path<FormValues>) ?? []) as unknown as (ItemValues & { _cid?: string })[];
    this.applying = true;
    try {
      items.forEach((it, i) => {
        const id = it._cid ? byCid.get(it._cid) : undefined;
        if (id && !it.id) form.setValue(`${code}.items.${i}.id` as Path<FormValues>, id as never);
      });
    } finally {
      this.applying = false;
    }
  }

  /** Puts the server's copy of a section into the form without counting it as an edit. */
  private applySection(code: string, s: CaseSection | undefined) {
    const { def, form } = this.opts;
    const section = def.sections.find((x) => x.code === code);
    if (!section) return;
    const next = caseFormValues({ ...def, sections: [section] }, { [code]: s ?? {} })[code];
    this.applying = true;
    try {
      form.setValue(`${code}.values` as Path<FormValues>, next.values as never, { shouldDirty: false });
      if (section.repeatable) form.setValue(`${code}.items` as Path<FormValues>, (next.items ?? []) as never, { shouldDirty: false });
    } finally {
      this.applying = false;
    }
  }

  /** Clears errors the server put on a section once it saves; client-side errors are left to the field rules. */
  private clearServerErrors(code: string) {
    const { form } = this.opts;
    const paths: string[] = [];
    const walk = (node: unknown, path: string) => {
      if (!node || typeof node !== 'object') return;
      const n = node as Record<string, unknown>;
      if (typeof n.type === 'string' && 'message' in n) {
        if (n.type === 'server') paths.push(path);
        return;
      }
      for (const [k, v] of Object.entries(n)) if (k !== 'ref') walk(v, `${path}.${k}`);
    };
    walk((form.formState.errors as Record<string, unknown>)[code], code);
    if (paths.length) form.clearErrors(paths as Path<FormValues>[]);
  }

  /* ---------- device copy ---------- */

  private get storageKey() {
    return deviceDraftKey(this.opts.tenantId, this.opts.userId, this.opts.caseId);
  }

  private scheduleBackup() {
    clearTimeout(this.backupTimer);
    this.backupTimer = setTimeout(() => this.writeBackup(), 400);
  }

  private removeBackup() {
    removeDeviceDraft(this.storageKey);
  }

  private writeBackup() {
    clearTimeout(this.backupTimer);
    const codes = this.dirtyCodes();
    if (!codes.length) return this.removeBackup();
    const { def, form } = this.opts;
    const values = form.getValues();
    const backup: Backup = { sections: {}, base: {} };
    for (const code of codes) {
      const section = def.sections.find((s) => s.code === code);
      if (!section) continue;
      const secret = section.fields.filter((f) => f.validation?.kind && SECRET_KINDS.includes(f.validation.kind)).map((f) => f.key);
      const omit = (vals: Record<string, unknown> = {}) => Object.fromEntries(Object.entries(vals).filter(([k]) => !secret.includes(k)));
      const sv = values[code];
      backup.sections[code] = { values: omit(sv?.values) as SectionValues['values'], ...(sv?.items ? { items: sv.items.map((it) => ({ ...it, values: omit(it.values) as SectionValues['values'] })) } : {}) };
      backup.base[code] = this.baseline.get(code) ?? '';
    }
    writeDeviceDraft(this.storageKey, backup);
  }

  /** Puts unsaved edits from an earlier visit back into the form; a section changed on the server since is a conflict. */
  private restore() {
    const backup = readDeviceDraft<Backup>(this.storageKey);
    if (!backup || this.snap.notEditable) return;
    const { def, form } = this.opts;
    const conflicts: Record<string, CaseSection> = {};
    let restored = false;
    for (const [code, sv] of Object.entries(backup.sections ?? {})) {
      const section = def.sections.find((s) => s.code === code);
      if (!section || !sv) continue;
      const current = form.getValues(code as Path<FormValues>) as unknown as SectionValues;
      // The device copy leaves identifiers out, so each value it lacks comes from the server's copy (a missing key
      // would otherwise be sent as null and clear it).
      const stored = new Map((current.items ?? []).filter((it) => it.id).map((it) => [it.id, it.values]));
      const merged: SectionValues = {
        values: { ...current.values, ...sv.values },
        ...(section.repeatable
          ? { items: (sv.items ?? []).map((it) => ({ ...it, values: { ...((it.id && stored.get(it.id)) || {}), ...it.values } })) }
          : {}),
      };
      this.applying = true;
      try {
        form.setValue(`${code}.values` as Path<FormValues>, merged.values as never);
        if (section.repeatable) form.setValue(`${code}.items` as Path<FormValues>, (merged.items ?? []) as never);
      } finally {
        this.applying = false;
      }
      this.seq.set(code, 1);
      this.savedSeq.set(code, 0);
      restored = true;
      if (backup.base?.[code] !== undefined && backup.base[code] !== this.baseline.get(code)) {
        conflicts[code] = this.opts.initial.sections[code] ?? {};
      } else this.queue.push(code);
    }
    if (!restored) return this.removeBackup();
    this.publish({ restored: true, conflicts });
    void this.pump();
  }

  dismissRestored = () => this.set({ restored: false });
}

/** Wires a CaseAutosave to the form, the network and the page lifecycle. */
export function useCaseAutosave(opts: Options | null) {
  const ref = useRef<CaseAutosave | null>(null);
  if (opts && !ref.current) ref.current = new CaseAutosave(opts);
  if (opts && ref.current) ref.current.opts = { ...opts, initial: ref.current.opts.initial };
  const engine = ref.current;
  const online = useOnline();

  useEffect(() => {
    if (!engine) return;
    const sub = engine.opts.form.watch((_, { name }) => engine.onChange(name));
    engine.start();
    // Phones switch apps without warning: save what is pending when the page is hidden.
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      engine.persistNow();
      void engine.flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', engine.persistNow);
    return () => {
      sub.unsubscribe();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', engine.persistNow);
      engine.stop();
    };
  }, [engine]);

  useEffect(() => {
    if (engine && online) engine.online();
  }, [engine, online]);

  const snap = useSyncExternalStore(engine?.subscribe ?? noopSubscribe, engine?.snapshot ?? emptySnapshot);
  return { engine, snap, online };
}

const EMPTY: AutosaveSnapshot = { status: 'idle', dirty: false, conflicts: {}, notEditable: false, restored: false };
const emptySnapshot = () => EMPTY;
const noopSubscribe = () => () => {};

/**
 * Whether the signed-in user may edit the case's form now: the owner while it is a draft, underwriters after
 * submit (`allowedActions` has EDIT). Older payloads without `allowedActions` fall back to the draft rule.
 */
export const caseEditable = (c: Pick<CaseDetail, 'stage' | 'allowedActions'>) =>
  c.allowedActions ? c.allowedActions.includes('EDIT') : c.stage === 'PROPOSAL_IN_PROGRESS';
