import { useMemo, useState } from 'react';
import { LOB_GROUP, type Lob, type LobGroup } from '../../../lib/enums';
import { FilterChips } from '../../../ui/FilterChips';
import { SearchSelect } from '../../../ui/SearchSelect';
import type { LobSetting } from '../api';

/**
 * One line of business out of 30+: group chips (they scroll sideways) narrow a searchable list, so the lines never become a
 * row of chips. The LOB's group chip follows the value.
 */
export function LobPicker({ lobs, value, onChange, id, clearable }: { lobs: Pick<LobSetting, 'lob' | 'group' | 'label'>[]; value: Lob | null; onChange: (lob: Lob | null) => void; id?: string; clearable?: boolean }) {
  const [picked, setPicked] = useState<LobGroup>();
  const group = picked ?? undefined;
  const groups = useMemo(() => [...new Set(lobs.map((l) => l.group))], [lobs]);
  const options = useMemo(() => lobs.filter((l) => !group || l.group === group).map((l) => ({ value: l.lob, label: l.label, group: LOB_GROUP[l.group] ?? l.group })), [lobs, group]);
  return (
    <div className="flex flex-col gap-2">
      {groups.length > 1 && (
        <FilterChips label="Line of business group" value={group} onChange={setPicked} options={[{ value: undefined, label: 'All groups' }, ...groups.map((g) => ({ value: g, label: LOB_GROUP[g] ?? g }))]} />
      )}
      <SearchSelect<Lob> id={id} value={value} onChange={(v) => { onChange(v); const g = v ? lobs.find((l) => l.lob === v)?.group : undefined; if (g) setPicked(g); }} options={options as { value: Lob; label: string; group: string }[]} placeholder={group ? `Search ${LOB_GROUP[group] ?? 'lines'}` : 'Search all lines of business'} clearable={clearable} />
    </div>
  );
}
