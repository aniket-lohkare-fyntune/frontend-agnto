import { useEffect, useRef } from 'react';
import { useWatch, type Path, type UseFormReturn } from 'react-hook-form';
import { planTermMonths, planTypeInfo, type Lob } from '../../lib/enums';
import type { FormValues } from './types';

/** ISO date `months` after `iso`, the day before (a cover running the term); the day clamps to the month's end. */
export function coverEnd(iso: string, months: number): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return undefined;
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + months;
  const year = Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(year, month, Math.min(Number(m[3]), lastDay)));
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

/**
 * Suggests the cover end dates from the plan term once the start (and, for short-term plans, the months) is known:
 * one cover end, or the own-damage and third-party ends of a bundled plan. A date the user typed is never replaced;
 * one this hook filled, or one that ran the term from the previous start, follows the start. The server still checks the term (PLAN_TERM).
 */
export function usePlanCoverDates(form: UseFormReturn<FormValues>, lob: Lob | undefined, planTypeCode: string | undefined) {
  const [start, months] = useWatch({
    control: form.control,
    name: ['POLICY.values.cover_starts_on', 'POLICY.values.policy_term_months'] as Path<FormValues>[],
  }) as unknown as [unknown, unknown];
  const filled = useRef<Record<string, string>>({});
  const lastStart = useRef<string | undefined>(undefined);

  useEffect(() => {
    const plan = planTypeInfo(lob, planTypeCode);
    if (!plan?.coverKind || typeof start !== 'string' || !start) return;
    const previousStart = lastStart.current;
    lastStart.current = start;
    const split = plan.odTermMonths != null && plan.tpTermMonths != null && plan.odTermMonths !== plan.tpTermMonths;
    const targets: [string, number | undefined][] = split
      ? [['od_cover_ends_on', plan.odTermMonths], ['tp_cover_ends_on', plan.tpTermMonths]]
      : [['cover_ends_on', planTermMonths(lob, planTypeCode, months)]];
    for (const [key, term] of targets) {
      const suggested = term ? coverEnd(start, term) : undefined;
      if (!suggested) continue;
      const path = `POLICY.values.${key}` as Path<FormValues>;
      const current = form.getValues(path) as unknown;
      // A prefilled end that ran the term from the old start (a renewal, a reading) follows the start too.
      const followsStart = !!previousStart && previousStart !== start && current === coverEnd(previousStart, term!);
      if (current && current !== filled.current[key] && !followsStart) continue;
      if (current === suggested) continue;
      filled.current[key] = suggested;
      form.setValue(path, suggested as never, { shouldDirty: true });
    }
  }, [form, lob, planTypeCode, start, months]);
}
