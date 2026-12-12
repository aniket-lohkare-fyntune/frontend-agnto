import type { DataScope, Permission } from './api';

/** Headings for the permission catalogue's modules; unknown modules fall back to their code. */
const MODULES: Record<string, string> = {
  lead: 'Leads',
  case: 'Proposals & policies',
  party: 'Customers',
  organization: 'Business entities',
  identity: 'Team',
  access: 'Roles & access',
  tenancy: 'Organisation',
};

/** Display order of the modules: day-to-day work first, administration last. */
const MODULE_ORDER = ['lead', 'case', 'party', 'organization', 'identity', 'access', 'tenancy'];

export const moduleLabel = (module: string) => MODULES[module] ?? module.charAt(0).toUpperCase() + module.slice(1);

export const moduleRank = (module: string) => {
  const i = MODULE_ORDER.indexOf(module);
  return i < 0 ? MODULE_ORDER.length : i;
};

/** Narrowest first, the order the server compares them in. */
export const DATA_SCOPES: { value: DataScope; label: string; hint: string }[] = [
  { value: 'SELF', label: 'Own records', hint: 'Only records they own' },
  { value: 'SUBORDINATES', label: 'Their team', hint: 'Their own and everyone who reports to them' },
  { value: 'TENANT', label: 'Everyone', hint: 'All records in the organisation' },
];

export const scopeLabel = (scope: DataScope) => DATA_SCOPES.find((s) => s.value === scope)?.label ?? scope;

/** The catalogue grouped by module, day-to-day work first. */
export function groupPermissions(catalogue: Permission[]): { module: string; label: string; items: Permission[] }[] {
  const groups = new Map<string, Permission[]>();
  for (const p of catalogue) groups.set(p.module, [...(groups.get(p.module) ?? []), p]);
  return [...groups.entries()]
    .sort(([a], [b]) => moduleRank(a) - moduleRank(b) || a.localeCompare(b))
    .map(([module, items]) => ({ module, label: moduleLabel(module), items }));
}
