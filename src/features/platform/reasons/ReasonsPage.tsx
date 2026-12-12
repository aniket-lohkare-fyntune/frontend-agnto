import { ChevronDown, FilePenLine, Plus, Search } from 'lucide-react';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { problemMessage } from '../../../lib/api';
import { PERMS, useAuth } from '../../../lib/auth';
import { type Lob } from '../../../lib/enums';
import { date } from '../../../lib/format';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/EmptyState';
import { FilterChips } from '../../../ui/FilterChips';
import { PageHeader } from '../../../ui/PageHeader';
import { PageSpinner } from '../../../ui/Spinner';
import { Switch } from '../../../ui/Switch';
import { Tabs } from '../../../ui/Tabs';
import { TextInput } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { useLobSettings, useSwitchLob, type LobSetting } from '../api';
import { useEndorsementRules, useOtherUsage, useReasons } from './api';
import { LobPicker } from './LobPicker';
import { blankReason, capped, documentsText, fieldsBySection, prefillFromOther, type OtherUsage, type PlatformReason, type ReasonForm } from './model';
import { ReasonSheet } from './ReasonSheet';

type State = 'active' | 'inactive' | 'all';
const STATE: { value: State; label: string }[] = [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'all', label: 'All' }];

/**
 * Platform: the endorsement reasons master per line of business, the "Other" report, and what endorsements may change per line
 * (read only; the catalogue CSVs change it).
 */
export function EndorsementReasonsPage() {
  const lobs = useLobSettings();
  const [params, setParams] = useSearchParams();
  const all = lobs.data ?? [];
  const lob = (params.get('lob') as Lob | null) ?? all.find((l) => l.endorsementsEnabled)?.lob ?? all[0]?.lob ?? null;
  const setLob = (v: Lob | null) => setParams(v ? { lob: v } : {}, { replace: true });
  // The default line goes into the URL once the lines are known, so switching it off does not jump to another line.
  useEffect(() => {
    if (!params.get('lob') && lob) setParams({ lob }, { replace: true });
  }, [params, lob, setParams]);
  if (lobs.isLoading) return <PageSpinner />;
  if (lobs.error) return <Alert>{problemMessage(lobs.error)}</Alert>;
  return (
    <>
      <PageHeader title="Endorsement reasons" subtitle="Why an issued policy is endorsed, per line of business, and what an endorsement may change." />
      <Tabs tabs={[
        { label: 'Reasons', content: <ReasonsTab lobs={all} lob={lob} onLob={setLob} /> },
        { label: 'Other usage', content: <OtherUsageTab lobs={all} /> },
        { label: 'What can change', content: <RulesTab lobs={all} lob={lob} onLob={setLob} /> },
      ]} />
    </>
  );
}

function LobBar({ lobs, lob, onLob }: { lobs: LobSetting[]; lob: Lob | null; onLob: (l: Lob | null) => void }) {
  return (
    <div className="max-w-xl">
      <label htmlFor="reasons-lob" className="mb-1.5 block text-sm font-medium">Line of business</label>
      <LobPicker id="reasons-lob" lobs={lobs} value={lob} onChange={onLob} />
    </div>
  );
}

function ReasonsTab({ lobs, lob, onLob }: { lobs: LobSetting[]; lob: Lob | null; onLob: (l: Lob | null) => void }) {
  const { can } = useAuth();
  const canEdit = can(PERMS.endorsementReasons);
  const [state, setState] = useState<State>('active');
  const [showAll, setShowAll] = useState(false);
  const reasons = useReasons(lob ?? undefined, state === 'all' ? undefined : state === 'active');
  const [sheet, setSheet] = useState<{ reason?: PlatformReason; start?: ReasonForm }>();
  const current = lobs.find((l) => l.lob === lob);
  const rows = reasons.data ?? [];
  return (
    <div className="flex flex-col gap-4">
      <LobBar lobs={lobs} lob={lob} onLob={onLob} />
      {current && can(PERMS.lobManage) && <EndorsementsSwitch lob={current} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterChips label="Reason state" value={state} onChange={(v) => { setState(v ?? 'active'); setShowAll(false); }} options={STATE.map((s) => ({ value: s.value, label: s.label }))} />
        {canEdit && <Button onClick={() => setSheet({})}><Plus className="size-4" aria-hidden /> New reason</Button>}
      </div>
      {!lob ? <EmptyState icon={Search} title="Choose a line of business" /> : reasons.isLoading ? <PageSpinner /> : reasons.error ? <Alert>{problemMessage(reasons.error)}</Alert> : !rows.length ? (
        <EmptyState icon={FilePenLine} title={state === 'inactive' ? 'No inactive reasons' : 'No reasons yet'}>
          {state === 'active' && canEdit ? 'Add the first reason for this line.' : undefined}
        </EmptyState>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {capped(rows, showAll).map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => canEdit && setSheet({ reason: r })} className="flex w-full min-h-16 flex-col gap-1 rounded-xl border border-line p-4 text-left hover:bg-rail focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`font-semibold ${r.active ? '' : 'text-muted'}`}>{r.name}</span>
                    {!r.active && <Badge tone="warn">Inactive</Badge>}
                    <span className="text-[13px] text-muted">#{r.sortOrder}</span>
                  </span>
                  {r.helpText && <span className="text-sm text-muted">{r.helpText}</span>}
                  <span className="flex flex-wrap items-center gap-1.5">
                    {r.suggestedSections.slice(0, 4).map((c) => <Badge key={c}>{c.replaceAll('_', ' ').toLowerCase()}</Badge>)}
                    {r.suggestedSections.length > 4 && <span className="text-[13px] text-muted">+{r.suggestedSections.length - 4} more</span>}
                    {documentsText(r.documents) && <span className="text-[13px] text-muted">{documentsText(r.documents)}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {rows.length > 20 && <Button variant="ghost" className="self-start" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>{showAll ? 'Show fewer' : `Show all ${rows.length}`}</Button>}
        </>
      )}
      {sheet && <ReasonSheet lobs={lobs} reason={sheet.reason} start={sheet.start ?? blankReason(lob ?? undefined)} onClose={() => setSheet(undefined)} />}
    </div>
  );
}

/** The LOB's rollout switch, where the reasons are managed. */
function EndorsementsSwitch({ lob }: { lob: LobSetting }) {
  const toggle = useSwitchLob();
  const toast = useToast();
  return (
    <div className="max-w-xl rounded-xl border border-line px-4">
      <Switch
        label="Endorsements enabled"
        hint={lob.endorsementsEnabled ? 'Agents can raise endorsements on issued policies of this line.' : 'Off: no endorsement can be raised on this line. Existing ones can be finished.'}
        checked={lob.endorsementsEnabled}
        disabled={toggle.isPending}
        onChange={(on) => toggle.mutate({ lob: lob.lob, endorsementsEnabled: on }, { onError: (e) => toast(`${lob.label}: ${problemMessage(e)}`, 'error') })}
      />
    </div>
  );
}

function OtherUsageTab({ lobs }: { lobs: LobSetting[] }) {
  const { can } = useAuth();
  const usage = useOtherUsage();
  const [q, setQ] = useState('');
  const [lob, setLob] = useState<Lob | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [add, setAdd] = useState<ReasonForm>();
  const label = (l: Lob) => lobs.find((x) => x.lob === l)?.label ?? l;
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (usage.data ?? []).filter((u) => (!lob || u.lob === lob) && (!needle || u.text.toLowerCase().includes(needle)));
  }, [usage.data, q, lob]);
  if (usage.isLoading) return <PageSpinner />;
  if (usage.error) return <Alert>{problemMessage(usage.error)}</Alert>;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">What agents typed under "Other", most used first. Add the common ones as reasons so they can be picked next time.</p>
      <div className="grid gap-3 md:grid-cols-2 md:items-end">
        <div>
          <label htmlFor="other-lob" className="mb-1.5 block text-sm font-medium">Line of business</label>
          <LobPicker id="other-lob" lobs={lobs} value={lob} onChange={setLob} clearable />
        </div>
        <TextInput type="search" aria-label="Search the typed reasons" placeholder="Search the typed reasons" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!rows.length ? <EmptyState icon={FilePenLine} title="No “Other” reasons yet">{(usage.data ?? []).length ? 'Nothing matches the search.' : 'They appear here once agents raise endorsements with an Other reason.'}</EmptyState> : (
        <>
          <ul className="divide-y divide-line rounded-xl border border-line px-4">
            {capped(rows, showAll).map((u: OtherUsage) => (
              <li key={`${u.lob}:${u.text}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{u.text}</p>
                  <p className="text-[13px] text-muted">{label(u.lob)} · used {u.count} {u.count === 1 ? 'time' : 'times'}{u.lastUsed ? ` · last ${date(u.lastUsed)}` : ''}</p>
                </div>
                {u.alreadyInMaster ? <Badge tone="success">Already in master</Badge> : can(PERMS.endorsementReasons) && <Button variant="secondary" onClick={() => setAdd(prefillFromOther(u))}><Plus className="size-4" aria-hidden /> Add as reason</Button>}
              </li>
            ))}
          </ul>
          {rows.length > 20 && <Button variant="ghost" className="self-start" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>{showAll ? 'Show fewer' : `Show all ${rows.length}`}</Button>}
        </>
      )}
      {add && <ReasonSheet lobs={lobs} start={add} onClose={() => setAdd(undefined)} />}
    </div>
  );
}

const MARK = ({ on }: { on: boolean }) => <span className={on ? 'font-semibold text-stage-done' : 'text-muted'} aria-label={on ? 'Yes' : 'No'}>{on ? 'Yes' : '—'}</span>;

function RulesTab({ lobs, lob, onLob }: { lobs: LobSetting[]; lob: Lob | null; onLob: (l: Lob | null) => void }) {
  const rules = useEndorsementRules(lob ?? undefined);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState<'endorsable' | 'locked'>();
  const groups = useMemo(() => (rules.data ? fieldsBySection(rules.data, q, only) : []), [rules.data, q, only]);
  return (
    <div className="flex flex-col gap-5">
      <LobBar lobs={lobs} lob={lob} onLob={onLob} />
      <Alert tone="info">Read only. These rules come from the field catalogue and the item matrix; they change with the catalogue files, not here.</Alert>
      {!lob ? <EmptyState icon={Search} title="Choose a line of business" /> : rules.isLoading ? <PageSpinner /> : rules.error || !rules.data ? <Alert>{problemMessage(rules.error)}</Alert> : (
        <>
          <section aria-labelledby="matrix" className="flex flex-col gap-2">
            <h2 id="matrix" className="text-lg font-semibold">Members and nominees</h2>
            <p className="text-sm text-muted">Whether an endorsement may add people to a section, or remove them.</p>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-80 text-left text-[15px]">
                <thead className="bg-rail text-sm text-muted"><tr><th scope="col" className="px-3 py-2.5 font-medium">Section</th><th scope="col" className="px-3 py-2.5 font-medium">Add</th><th scope="col" className="px-3 py-2.5 font-medium">Remove</th></tr></thead>
                <tbody>
                  {rules.data.sections.filter((s) => s.repeatable).map((s) => (
                    <tr key={s.code} className="border-t border-line"><th scope="row" className="px-3 py-2.5 font-medium">{s.label}</th><td className="px-3 py-2.5"><MARK on={s.canAdd} /></td><td className="px-3 py-2.5"><MARK on={s.canRemove} /></td></tr>
                  ))}
                  {!rules.data.sections.some((s) => s.repeatable) && <tr><td colSpan={3} className="px-3 py-3 text-sm text-muted">This line has no repeatable sections.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <section aria-labelledby="fields" className="flex flex-col gap-3">
            <h2 id="fields" className="text-lg font-semibold">Fields</h2>
            <div className="grid gap-3 md:grid-cols-2 md:items-center">
              <TextInput type="search" aria-label="Search fields" placeholder="Search fields" value={q} onChange={(e) => setQ(e.target.value)} />
              <FilterChips label="Fields shown" value={only} onChange={setOnly} options={[{ value: undefined, label: 'All' }, { value: 'endorsable', label: 'Can change' }, { value: 'locked', label: 'Cannot change' }]} />
            </div>
            {!groups.length ? <p className="text-sm text-muted">No field matches.</p> : groups.map((g) => (
              <Disclosure key={`${g.code}:${q.trim() ? 'found' : 'all'}`} as="div" className="group rounded-xl border border-line" defaultOpen={!!q.trim()}>
                <DisclosureButton className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left font-semibold outline-none data-focus:bg-rail">
                  <span>{g.label} <span className="font-normal text-muted">· {g.fields.filter((f) => f.endorsable).length} of {g.fields.length} can change</span></span>
                  <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-data-open:rotate-180" aria-hidden />
                </DisclosureButton>
                <DisclosurePanel as="ul" className="divide-y divide-line border-t border-line px-4">
                  {g.fields.map((f) => (
                    <li key={f.key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <span className="min-w-0 break-words">{f.label}</span>
                      <span className="flex items-center gap-2">
                        {f.overridden && <Badge tone="warn">Line override</Badge>}
                        <Badge tone={f.endorsable ? 'success' : 'neutral'}>{f.endorsable ? 'Can change' : 'Cannot change'}</Badge>
                      </span>
                    </li>
                  ))}
                </DisclosurePanel>
              </Disclosure>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
