import { ChevronDown, Search } from 'lucide-react';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { problemMessage } from '../../../lib/api';
import { type Lob } from '../../../lib/enums';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/EmptyState';
import { FilterChips } from '../../../ui/FilterChips';
import { PageHeader } from '../../../ui/PageHeader';
import { PageSpinner } from '../../../ui/Spinner';
import { Tabs } from '../../../ui/Tabs';
import { TextInput } from '../../../ui/TextInput';
import { LobPicker } from '../reasons/LobPicker';
import { capped } from '../reasons/model';
import { useFieldRegistry, useRegistryLobs } from './api';
import {
  ACTION_LABEL, ACTIONS, RULE_ACTION_LABEL, actionsWithRules, fieldDetails, fieldSections, kindTitle, labelLookup, mergeRules, parameterRows, ruleGroups, ruleSentence, sectionFacts, valueTypeLabel,
  type FieldRegistry, type LabelOf, type RegistryAction, type RegistryField, type RuleGroup,
} from './model';

/** Platform: the fields, sections and rules of each line of business's forms. Read only; the catalogue CSVs change them. */
export function FieldRegistryPage() {
  const lobs = useRegistryLobs();
  const [params, setParams] = useSearchParams();
  const all = lobs.data ?? [];
  const lob = (params.get('lob') as Lob | null) ?? all[0]?.lob ?? null;
  const setLob = (v: Lob | null) => setParams(v ? { lob: v } : {}, { replace: true });
  // The default line goes into the URL once the lines are known.
  useEffect(() => {
    if (!params.get('lob') && lob) setParams({ lob }, { replace: true });
  }, [params, lob, setParams]);
  const registry = useFieldRegistry(lob ?? undefined);
  const [q, setQ] = useState('');
  const current = all.find((l) => l.lob === lob);
  if (lobs.isLoading) return <PageSpinner />;
  if (lobs.error) return <Alert>{problemMessage(lobs.error)}</Alert>;
  return (
    <>
      <PageHeader title="Fields" subtitle="The fields, sections and rules of each line of business's forms." />
      <div className="flex flex-col gap-5">
        <Alert tone="info">Read only. Changed through the field catalogue.</Alert>
        <div className="max-w-xl">
          <label htmlFor="registry-lob" className="mb-1.5 block text-sm font-medium">Line of business</label>
          <LobPicker id="registry-lob" lobs={all} value={lob} onChange={setLob} />
          {current && <p className="mt-1.5 text-sm text-muted">{current.fieldCount} fields · {current.ruleCount} rules</p>}
        </div>
        {!lob ? <EmptyState icon={Search} title="Choose a line of business" /> : registry.isLoading ? <PageSpinner /> : registry.error || !registry.data ? <Alert>{problemMessage(registry.error)}</Alert> : (
          <>
            <TextInput type="search" aria-label="Search fields" placeholder="Search by label or key" value={q} onChange={(e) => setQ(e.target.value)} />
            <Tabs tabs={[
              { label: 'Fields', content: <FieldsTab view={registry.data} q={q} /> },
              { label: 'Rules', content: <RulesTab view={registry.data} q={q} /> },
            ]} />
          </>
        )}
      </div>
    </>
  );
}

function FieldsTab({ view, q }: { view: FieldRegistry; q: string }) {
  const labelOf = useMemo(() => labelLookup(view), [view]);
  const sections = useMemo(() => fieldSections(view, q), [view, q]);
  const searching = !!q.trim();
  if (!sections.length) return <p className="text-sm text-muted">No field matches.</p>;
  return (
    <div className="flex flex-col gap-3">
      {sections.map((s, i) => {
        const facts = sectionFacts(s, labelOf);
        return (
          // Collapsed unless searching; the first section stays open so the page is never a wall of closed rows.
          <Disclosure key={`${s.code}:${searching ? 'found' : 'all'}`} as="div" className="group rounded-xl border border-line" defaultOpen={searching || i === 0}>
            <DisclosureButton className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left outline-none data-focus:bg-rail">
              <span className="min-w-0">
                <span className="font-semibold">{s.label}</span> <span className="text-muted">· {s.fields.length} {s.fields.length === 1 ? 'field' : 'fields'}</span>
                {facts.length > 0 && <span className="mt-0.5 block text-sm text-muted">{facts.join(' · ')}</span>}
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-data-open:rotate-180" aria-hidden />
            </DisclosureButton>
            <DisclosurePanel as="ul" className="divide-y divide-line border-t border-line">
              {s.fields.map((f) => <FieldRow key={f.key} field={f} labelOf={labelOf} />)}
            </DisclosurePanel>
          </Disclosure>
        );
      })}
    </div>
  );
}

const actionsText = (actions: RegistryAction[]) => actions.map((a) => RULE_ACTION_LABEL[a] ?? a).join(' · ');

function FieldRow({ field: f, labelOf }: { field: RegistryField; labelOf: LabelOf }) {
  const rules = useMemo(() => mergeRules(f.rules), [f.rules]);
  return (
    <li>
      <Disclosure as="div" className="group/row">
        <DisclosureButton className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left outline-none data-focus:bg-rail">
          <span className="min-w-[40%] flex-1 break-words">
            {f.label}
            <span className="block text-sm text-muted">{valueTypeLabel(f.valueType)}</span>
          </span>
          <span className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
            {f.requiredOn.map((a) => <Badge key={a} tone="brand">Required on {ACTION_LABEL[a] ?? a}</Badge>)}
            {rules.length > 0 && <Badge>{rules.length} {rules.length === 1 ? 'rule' : 'rules'}</Badge>}
            <ChevronDown className="size-4 text-muted transition-transform group-data-open/row:rotate-180" aria-hidden />
          </span>
        </DisclosureButton>
        <DisclosurePanel className="flex flex-col gap-3 border-t border-line bg-rail/40 px-4 py-3">
          <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {fieldDetails(f, labelOf).map((d) => (
              <div key={d.name} className="flex gap-2"><dt className="w-36 shrink-0 text-muted">{d.name}</dt><dd className="min-w-0 break-words">{d.value}</dd></div>
            ))}
          </dl>
          {rules.length > 0 && (
            <ul className="flex flex-col gap-1.5 text-sm">
              {rules.map(({ rule, actions }, i) => <li key={`${rule.kind}:${i}`}><Badge tone="neutral">{actionsText(actions)}</Badge> {ruleSentence(rule, labelOf)}</li>)}
            </ul>
          )}
        </DisclosurePanel>
      </Disclosure>
    </li>
  );
}

function RulesTab({ view, q }: { view: FieldRegistry; q: string }) {
  const labelOf = useMemo(() => labelLookup(view), [view]);
  const [action, setAction] = useState<RegistryAction>();
  const present = useMemo(() => actionsWithRules(view), [view]);
  const groups = useMemo(() => ruleGroups(view, q, action), [view, q, action]);
  return (
    <div className="flex flex-col gap-4">
      <FilterChips label="Runs on" value={action} onChange={setAction} options={[{ value: undefined, label: 'All' }, ...ACTIONS.filter((a) => present.includes(a.value)).map((a) => ({ value: a.value, label: RULE_ACTION_LABEL[a.value] ?? a.label }))]} />
      {!groups.length ? <p className="text-sm text-muted">No rule matches.</p> : groups.map((g) => <RuleGroupCard key={`${g.kind}:${q.trim() ? 'found' : 'all'}`} group={g} labelOf={labelOf} searching={!!q.trim()} />)}
    </div>
  );
}

function RuleGroupCard({ group, labelOf, searching }: { group: RuleGroup; labelOf: LabelOf; searching: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const rows = capped(group.entries, showAll);
  return (
    <Disclosure as="section" className="group rounded-xl border border-line" defaultOpen={searching}>
      <DisclosureButton className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left outline-none data-focus:bg-rail">
        <span><span className="font-semibold">{kindTitle(group.kind, group.token)}</span> <span className="text-muted">· {group.entries.length}</span><span className="block text-sm text-muted">{group.token}</span></span>
        <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-data-open:rotate-180" aria-hidden />
      </DisclosureButton>
      <DisclosurePanel as="ul" className="divide-y divide-line border-t border-line">
        {rows.map(({ field, rule, actions }, i) => (
          <li key={`${field.key}:${rule.kind}:${i}`} className="flex flex-col gap-1 px-4 py-3">
            <span className="flex flex-wrap items-center gap-2"><span className="font-medium">{field.label}</span><Badge>{actionsText(actions)}</Badge></span>
            <span className="text-[15px]">{ruleSentence(rule, labelOf)}</span>
            <span className="text-sm text-muted">
              Error code {rule.errorCode}
              {parameterRows(rule.parameters).length > 0 && ` · ${parameterRows(rule.parameters).map((p) => `${p.name}: ${p.value}`).join(' · ')}`}
            </span>
          </li>
        ))}
        {group.entries.length > rows.length && <li className="px-4 py-2"><Button variant="ghost" onClick={() => setShowAll(true)}>Show all {group.entries.length}</Button></li>}
      </DisclosurePanel>
    </Disclosure>
  );
}
