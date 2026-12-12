import { Layers, Search, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { INSURER_CATEGORY, LOB_GROUP, type Lob, type LobGroup } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { FilterChips } from '../../ui/FilterChips';
import { PageHeader } from '../../ui/PageHeader';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { Switch } from '../../ui/Switch';
import { controlClass } from '../../ui/TextInput';
import { useToast } from '../../ui/Toast';
import { useLobServicingRule, useLobSettings, useSaveLobServicingRule, useSwitchLob, type LobSetting, type LobSwitches } from './api';
import { RuleSourceBadge, ServicingRuleFacts, ServicingRuleSheet } from './ServicingRuleForm';

/** The platform LOB catalogue: which LOBs agents can capture leads for, and which take proposals. */
export function LinesOfBusinessPage() {
  const { can } = useAuth();
  const lobs = useLobSettings();
  const switchLob = useSwitchLob();
  const toast = useToast();
  const [group, setGroup] = useState<LobGroup>();
  const [q, setQ] = useState('');
  const [pending, setPending] = useState<ReadonlySet<Lob>>(new Set());
  const [rules, setRules] = useState<LobSetting>();
  const canManage = can(PERMS.lobManage);

  const all = lobs.data ?? [];
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const byGroup = new Map<LobGroup, LobSetting[]>();
    for (const l of all) {
      if (group && l.group !== group) continue;
      if (needle && !l.label.toLowerCase().includes(needle) && !l.lob.toLowerCase().includes(needle)) continue;
      byGroup.set(l.group, [...(byGroup.get(l.group) ?? []), l]);
    }
    return [...byGroup];
  }, [all, group, q]);
  const inGroup = (g: LobGroup) => all.filter((l) => l.group === g);

  const toggle = (l: LobSetting, change: LobSwitches) => {
    setPending((s) => new Set(s).add(l.lob));
    switchLob.mutate(
      { lob: l.lob, ...change },
      {
        onError: (e) => toast(`${l.label}: ${problemMessage(e)}`, 'error'),
        onSettled: () =>
          setPending((s) => {
            const next = new Set(s);
            next.delete(l.lob);
            return next;
          }),
      },
    );
  };

  return (
    <>
      <PageHeader
        title="Lines of business"
        subtitle="Shared by every tenant. Leads that already use a switched-off LOB stay as they are."
      />
      <div className="flex flex-col gap-3 pb-3">
        <label className="relative">
          <span className="sr-only">Search lines of business</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, for example car or health" className={controlClass(false, 'h-12 pl-9 md:h-11')} />
        </label>
        <FilterChips
          label="Group"
          value={group}
          onChange={setGroup}
          options={[
            { value: undefined, label: `All ${all.length || ''}`.trim() },
            ...(Object.keys(LOB_GROUP) as LobGroup[])
              .filter((g) => inGroup(g).length > 0)
              .map((g) => ({ value: g, label: `${LOB_GROUP[g]} ${inGroup(g).length}` })),
          ]}
        />
      </div>

      {lobs.isLoading ? (
        <PageSpinner />
      ) : lobs.error ? (
        <Alert>{problemMessage(lobs.error)}</Alert>
      ) : groups.length === 0 ? (
        <EmptyState icon={Layers} title="No lines of business match">
          Try another search or group.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6 pb-6">
          {groups.map(([g, rows]) => {
            const offered = inGroup(g).filter((l) => l.enabled).length;
            const proposals = inGroup(g).filter((l) => l.casesEnabled).length;
            const claims = inGroup(g).filter((l) => l.claimsEnabled).length;
            const endorsements = inGroup(g).filter((l) => l.endorsementsEnabled).length;
            return (
              <section key={g} aria-labelledby={`lob-group-${g}`}>
                <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line pb-2">
                  <h2 id={`lob-group-${g}`} className="text-lg font-semibold">
                    {LOB_GROUP[g]}
                  </h2>
                  <p className="text-sm text-muted">
                    {offered} of {inGroup(g).length} offered · {proposals} allow policy entry · {claims} allow claims · {endorsements} allow endorsements
                  </p>
                </header>
                <ul className="mt-3 flex flex-col gap-3 lg:mt-0 lg:gap-0 lg:divide-y lg:divide-line">
                  {rows.map((l) => (
                    <li
                      key={l.lob}
                      className="rounded-xl border border-line p-4 lg:grid lg:grid-cols-[minmax(0,1fr)_repeat(4,9rem)] lg:items-center lg:gap-4 lg:rounded-none lg:border-0 lg:px-2 lg:py-1"
                    >
                      <div className="min-w-0 pb-1 lg:pb-0">
                        <p className={`font-semibold ${l.enabled ? '' : 'text-muted'}`}>{l.label}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {!l.enabled && <Badge tone="warn">Not offered</Badge>}
                          {l.insurerCategories.map((c) => (
                            <Badge key={c}>{INSURER_CATEGORY[c] ?? c}</Badge>
                          ))}
                        </div>
                        <button type="button" onClick={() => setRules(l)} className="mt-1 -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-sm font-medium text-brand hover:underline">
                          <SlidersHorizontal className="size-4" /> Servicing rules
                        </button>
                      </div>
                      <div className="divide-y divide-line lg:contents">
                        <Switch
                          label="Offered for leads"
                          checked={l.enabled}
                          disabled={!canManage || pending.has(l.lob)}
                          onChange={(on) => toggle(l, { enabled: on })}
                        />
                        <Switch
                          label="Proposals / booking enabled"
                          checked={l.casesEnabled}
                          disabled={!canManage || pending.has(l.lob)}
                          onChange={(on) => toggle(l, { casesEnabled: on })}
                        />
                        <Switch
                          label="Claims enabled"
                          checked={l.claimsEnabled}
                          disabled={!canManage || pending.has(l.lob)}
                          onChange={(on) => toggle(l, { claimsEnabled: on })}
                        />
                        <Switch
                          label="Endorsements enabled"
                          checked={l.endorsementsEnabled}
                          disabled={!canManage || pending.has(l.lob)}
                          onChange={(on) => toggle(l, { endorsementsEnabled: on })}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {rules && <LobServicingSheet lob={rules} canManage={canManage} onClose={() => setRules(undefined)} />}
    </>
  );
}

/** A LOB's default servicing rule: products follow it unless they have their own override. */
function LobServicingSheet({ lob, canManage, onClose }: { lob: LobSetting; canManage: boolean; onClose: () => void }) {
  const rule = useLobServicingRule(lob.lob);
  const save = useSaveLobServicingRule(lob.lob);
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const r = rule.data;
  return (
    <Sheet open onClose={onClose} title={`${lob.label}: servicing rules`}>
      {rule.isLoading ? (
        <PageSpinner />
      ) : rule.error || !r ? (
        <Alert>{problemMessage(rule.error)}</Alert>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <RuleSourceBadge source={r.source} />
            <span className="text-sm text-muted">Every product of this LOB follows these unless it has an override on the product master.</span>
          </div>
          {r.source === 'NONE' ? (
            <p className="rounded-xl bg-rail p-4 text-sm text-muted">No rule yet: no renewal items, no grace and no free look. Cancellation refunds are insurer-quoted.</p>
          ) : (
            <ServicingRuleFacts rule={r} />
          )}
          {canManage && (
            <div>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                {r.source === 'NONE' ? 'Add rule' : 'Edit rule'}
              </Button>
            </div>
          )}
        </div>
      )}
      {editing && r && (
        <ServicingRuleSheet
          title={`${lob.label} default`}
          rule={r}
          submitLabel="Save rule"
          saving={save.isPending}
          onSave={(input) => save.mutateAsync({ ...input, version: r.version }).then(() => toast(`${lob.label} rule saved`))}
          onClose={() => setEditing(false)}
        />
      )}
    </Sheet>
  );
}
