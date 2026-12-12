import type { OptionValue } from './OptionSelect';

/** Same identity rule as `referenceKey` in forms/values.ts (kept here so this file loads without bundler resolution). */
const keyOf = (r: OptionValue) => (r.id ? `id:${r.id}` : (r.text ?? '').trim() ? `text:${(r.text ?? '').trim().toLowerCase()}` : '');

/** Two picks are the same option: by id, or by text when neither has one. */
export const sameOption = (a: OptionValue, b: OptionValue) => keyOf(a) === keyOf(b);

/** The list with `item` toggled: removed when already picked, else added at the end. */
export function toggleOption(list: OptionValue[], item: OptionValue): OptionValue[] {
  return list.some((o) => sameOption(o, item)) ? list.filter((o) => !sameOption(o, item)) : [...list, item];
}
