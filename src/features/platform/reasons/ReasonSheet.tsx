import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ApiProblem, problemMessage } from '../../../lib/api';
import { LOB_GROUP, type Lob, type LobGroup } from '../../../lib/enums';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { Field } from '../../../ui/Field';
import { FilterChips } from '../../../ui/FilterChips';
import { FormSheet } from '../../../ui/FormSheet';
import { Switch } from '../../../ui/Switch';
import { TextArea, TextInput } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import type { LobSetting } from '../api';
import { useCreateReasons, useRulesOf, useUpdateReason } from './api';
import { blankReason, commonSections, usableSections, createBody, DOC_NAME_MAX, HELP_MAX, MAX_DOCUMENTS, NAME_MAX, reasonForm, reasonProblems, serverProblems, updateBody, type PlatformReason, type ReasonForm } from './model';

interface Props {
  lobs: LobSetting[];
  /** Editing this reason; absent when creating. */
  reason?: PlatformReason;
  /** Creating: the form to start from (a LOB chosen, or an "Other" text to add as a reason). */
  start?: ReasonForm;
  onClose: () => void;
}

const lobLabel = (lobs: LobSetting[], lob: Lob) => lobs.find((l) => l.lob === lob)?.label ?? lob;

/** Create one reason for several lines at once, or edit one reason (name, help, sections, documents, active, order). */
export function ReasonSheet({ lobs, reason, start, onClose }: Props) {
  const editing = !!reason;
  const [f, setF] = useState<ReasonForm>(() => (reason ? reasonForm(reason) : (start ?? blankReason())));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string>();
  const toast = useToast();
  const create = useCreateReasons();
  const update = useUpdateReason(reason?.id ?? '');
  const rules = useRulesOf(f.lobs);
  // Offered only once every chosen line's rules have arrived: a partial answer would hide sections some line has.
  const allLoaded = rules.length > 0 && rules.every((r) => !!r.data);
  const sections = useMemo(() => (allLoaded ? commonSections(rules.map((r) => usableSections(r.data!))) : []), [rules, allLoaded]);
  const loadingSections = rules.some((r) => r.isLoading);
  const sectionsError = rules.find((r) => r.error)?.error;
  const set = (patch: Partial<ReasonForm>) => setF((x) => ({ ...x, ...patch }));
  const docs = (i: number, patch: Partial<ReasonForm['documents'][number]>) => set({ documents: f.documents.map((d, k) => (k === i ? { ...d, ...patch } : d)) });
  const toggleSection = (code: string) => set({ sections: f.sections.includes(code) ? f.sections.filter((c) => c !== code) : [...f.sections, code] });

  const submit = () => {
    const found = reasonProblems(f, editing ? 'edit' : 'create');
    setProblems(found);
    setBanner(undefined);
    if (Object.keys(found).length) return;
    const done = () => { toast(editing ? 'Reason saved' : f.lobs.length === 1 ? 'Reason added' : `Reason added to ${f.lobs.length} lines`); onClose(); };
    const failed = (e: unknown) => {
      if (e instanceof ApiProblem) {
        if (e.status === 409 && e.code !== 'ENDORSEMENT_REASON_NAME_TAKEN') return setBanner('Someone else changed this reason. It has been reloaded; close this and open it again.');
        const fields = serverProblems(e.errors);
        if (e.code === 'ENDORSEMENT_REASON_NAME_TAKEN') fields.name = e.message;
        if (Object.keys(fields).length) return setProblems(fields);
      }
      setBanner(problemMessage(e));
    };
    if (reason) update.mutate(updateBody(f, reason.version), { onSuccess: done, onError: failed });
    else create.mutate(createBody(f), { onSuccess: done, onError: failed });
  };

  return (
    <FormSheet
      title={editing ? `Edit reason · ${lobLabel(lobs, reason.lob)}` : 'New endorsement reason'}
      submitLabel={editing ? 'Save reason' : f.lobs.length > 1 ? `Add to ${f.lobs.length} lines` : 'Add reason'}
      onClose={onClose}
      onSubmit={submit}
      submitting={create.isPending || update.isPending}
      banner={banner}
      wide
    >
      {editing ? (
        <p className="text-sm text-muted">The line of business never changes. Saved changes apply to new endorsements; existing ones keep the reason as it was.</p>
      ) : (
        <Field label="Lines of business" htmlFor="reason-lobs" required error={problems.lobs} hint="One reason is added to each line you tick.">
          <LobChoice lobs={lobs} value={f.lobs} onChange={(v) => { set({ lobs: v }); }} />
        </Field>
      )}
      <Field label="Reason" htmlFor="reason-name" required error={problems.name} hint={`${f.name.trim().length} of ${NAME_MAX}`}>
        <TextInput id="reason-name" value={f.name} maxLength={NAME_MAX + 20} invalid={!!problems.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="Help text" htmlFor="reason-help" error={problems.helpText} hint={`Shown under the reason on the endorsement form. ${f.helpText.length} of ${HELP_MAX}`}>
        <TextArea id="reason-help" value={f.helpText} rows={2} invalid={!!problems.helpText} onChange={(e) => set({ helpText: e.target.value })} />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Suggested sections</legend>
        <p className="text-[13px] text-muted">The endorsement form opens these sections first for this reason. {f.lobs.length > 1 ? 'Only sections every chosen line has are offered.' : ''}</p>
        {!f.lobs.length ? <p className="text-sm text-muted">Choose a line first.</p> : sectionsError ? <Alert>{problemMessage(sectionsError)}</Alert> : loadingSections || !allLoaded ? <p className="text-sm text-muted">Loading sections…</p> : (
          <ul className="flex flex-wrap gap-2">
            {sections.map((s) => {
              const on = f.sections.includes(s.code);
              return (
                <li key={s.code}>
                  <button type="button" role="checkbox" aria-checked={on} onClick={() => toggleSection(s.code)} className={`min-h-10 rounded-full border px-4 text-sm font-medium ${on ? 'border-brand bg-brand text-brand-ink' : 'border-line hover:bg-rail'}`}>{s.label}</button>
                </li>
              );
            })}
            {/* A saved section the chosen line no longer has stays visible, so it can be removed. */}
            {f.sections.filter((c) => !sections.some((s) => s.code === c)).map((c) => (
              <li key={c}><button type="button" role="checkbox" aria-checked onClick={() => toggleSection(c)} className="min-h-10 rounded-full border border-danger bg-danger-soft px-4 text-sm font-medium text-danger">{c} (not on every chosen line)</button></li>
            ))}
          </ul>
        )}
        {problems.sections && <p role="alert" className="text-[13px] text-danger">{problems.sections}</p>}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Documents</legend>
        <p className="text-[13px] text-muted">The files the endorsement asks for. A required document must be attached before the endorsement is approved.</p>
        {f.documents.map((d, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <TextInput aria-label={`Document ${i + 1} name`} value={d.name} maxLength={DOC_NAME_MAX + 20} invalid={!!problems[`documents.${i}`]} onChange={(e) => docs(i, { name: e.target.value })} placeholder="For example Bank NOC" />
                {problems[`documents.${i}`] && <p role="alert" className="mt-1 text-[13px] text-danger">{problems[`documents.${i}`]}</p>}
              </div>
              <Button variant="ghost" aria-label={`Remove document ${i + 1}`} onClick={() => set({ documents: f.documents.filter((_, k) => k !== i) })}><Trash2 className="size-4" aria-hidden /></Button>
            </div>
            <Switch label="Required" checked={d.mandatory} onChange={(on) => docs(i, { mandatory: on })} />
          </div>
        ))}
        {f.documents.length < MAX_DOCUMENTS && <Button variant="secondary" className="self-start" onClick={() => set({ documents: [...f.documents, { name: '', mandatory: false }] })}><Plus className="size-4" aria-hidden /> Add document</Button>}
        {problems.documents && <p role="alert" className="text-[13px] text-danger">{problems.documents}</p>}
      </fieldset>

      <Field label="Order" htmlFor="reason-sort" error={problems.sortOrder} hint={editing ? 'Lower numbers come first.' : 'Lower numbers come first. Leave it blank to add after the last reason.'}>
        <TextInput id="reason-sort" inputMode="numeric" value={f.sortOrder} invalid={!!problems.sortOrder} onChange={(e) => set({ sortOrder: e.target.value })} className="max-w-32" />
      </Field>
      {editing && (
        <>
          <Switch label="Active" hint="An inactive reason is hidden from new endorsements; existing ones keep it." checked={f.active} onChange={(on) => set({ active: on })} />
          <p className="text-[13px] text-muted">Version {reason.version}</p>
        </>
      )}
      {editing && !f.active && reason.active && <Alert tone="info">Saving will hide this reason from new endorsements.</Alert>}
    </FormSheet>
  );
}

/**
 * Ticks several lines for one reason: chosen lines are shown as removable chips (the first few, then "+n more"), and the list to
 * add from is searched and narrowed by group, so 30+ lines stay usable. "Whole group" ticks every line of a group.
 */
function LobChoice({ lobs, value, onChange }: { lobs: LobSetting[]; value: Lob[]; onChange: (v: Lob[]) => void }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<LobGroup>();
  const [all, setAll] = useState(false);
  const groups = [...new Set(lobs.map((l) => l.group))];
  const needle = q.trim().toLowerCase();
  const list = lobs.filter((l) => (!group || l.group === group) && (!needle || l.label.toLowerCase().includes(needle)));
  const chosen = value.map((v) => lobs.find((l) => l.lob === v)).filter((l): l is LobSetting => !!l);
  const shown = all ? chosen : chosen.slice(0, 6);
  const toggle = (lob: Lob) => onChange(value.includes(lob) ? value.filter((v) => v !== lob) : [...value, lob]);
  const allTicked = list.length > 0 && list.every((l) => value.includes(l.lob));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5" aria-live="polite">
        {shown.map((l) => <button key={l.lob} type="button" onClick={() => toggle(l.lob)} aria-label={`Remove ${l.label}`} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-brand-soft px-3 text-sm font-medium text-brand-strong">{l.label} <span aria-hidden>×</span></button>)}
        {chosen.length > 6 && <button type="button" className="min-h-8 px-2 text-sm font-semibold text-brand hover:underline" onClick={() => setAll((v) => !v)} aria-expanded={all}>{all ? 'Show fewer' : `+${chosen.length - 6} more`}</button>}
        {!chosen.length && <Badge>None chosen</Badge>}
      </div>
      <FilterChips label="Group" value={group} onChange={setGroup} options={[{ value: undefined, label: 'All groups' }, ...groups.map((g) => ({ value: g, label: LOB_GROUP[g] ?? g }))]} />
      <TextInput id="reason-lobs" type="search" aria-label="Search lines of business" placeholder="Search lines" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-56 overflow-y-auto rounded-xl border border-line px-3">
        <label className="flex min-h-11 items-center gap-3 border-b border-line py-1 text-sm font-medium">
          <input type="checkbox" className="size-5 accent-(--brand)" checked={allTicked} onChange={() => onChange(allTicked ? value.filter((v) => !list.some((l) => l.lob === v)) : [...new Set([...value, ...list.map((l) => l.lob)])])} />
          {group ? `Whole ${LOB_GROUP[group] ?? group} group` : `All ${list.length} shown`}
        </label>
        <ul className="divide-y divide-line">
          {list.map((l) => (
            <li key={l.lob}>
              <label className="flex min-h-11 items-center gap-3 py-1">
                <input type="checkbox" className="size-5 accent-(--brand)" checked={value.includes(l.lob)} onChange={() => toggle(l.lob)} />
                <span className="min-w-0 flex-1 truncate">{l.label}</span>
              </label>
            </li>
          ))}
          {!list.length && <li className="py-3 text-sm text-muted">No line matches.</li>}
        </ul>
      </div>
    </div>
  );
}
