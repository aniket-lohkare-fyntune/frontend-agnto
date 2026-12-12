import type { FieldValue, FormValues, ReferenceValue } from '../forms/types';
import type { EndorsementLine } from './types';

/**
 * LOB-specific help for the section cards: a property or jeweller's block policy that covers a single location becomes
 * a multiple-location one when an endorsement adds a location, a group health (GMC) policy changes its lives counts by
 * additions and deletions, not by typing new totals, a travel policy's cover period moves with the trip's dates, and a workmen's compensation worker group is named by its category and number of workers.
 */

/** The record field that says whether a property policy covers one location or many, and its two choices. */
export const LOCATIONS = { section: 'POLICY', key: 'number_of_locations', single: 'SINGLE', multiple: 'MULTIPLE' } as const;
/** The section of the locations by LOB: property locations, a jeweller's premises. */
export const LOCATION_SECTIONS: Readonly<Partial<Record<string, string>>> = {
  PROPERTY: 'PROPERTY_LOCATION',
  JEWELLERS_BLOCK: 'PROPERTY_LOCATION',
};

/** The locations section of the LOB's policy; undefined when its policies have no locations. */
export const locationSection = (lob: string | undefined): string | undefined => (lob ? LOCATION_SECTIONS[lob] : undefined);

const pickedId = (v: FieldValue | undefined): string | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as ReferenceValue).id : undefined;

/**
 * The values with "Locations covered" switched to Multiple when the form would hold more than one location on a
 * policy marked Single; undefined when nothing needs to change (already Multiple, not a property form, one location).
 * `label` is the Multiple option's label, so the card shows it as picked.
 */
export function multipleLocations(values: FormValues, locationCount: number, label = 'Multiple locations'): ReferenceValue | undefined {
  const holder = values[LOCATIONS.section]?.values;
  if (!holder || !(LOCATIONS.key in holder) || locationCount < 2) return undefined;
  return pickedId(holder[LOCATIONS.key]) === LOCATIONS.single ? { id: LOCATIONS.multiple, text: label } : undefined;
}

// ------------------------------------------------------------------ group health lives

/** The lives counts of a group health policy (EMPLOYEE_SUMMARY) and the total that must equal their sum. */
export const LIVES = { section: 'EMPLOYEE_SUMMARY', employees: 'employee_count', dependants: 'dependant_count', total: 'total_lives' } as const;

/** What the user typed in the lives card: lives added and deleted (blank is 0). */
export interface LivesInput {
  employeesAdded: string;
  employeesDeleted: string;
  dependantsAdded: string;
  dependantsDeleted: string;
}

export const NO_LIVES: LivesInput = { employeesAdded: '', employeesDeleted: '', dependantsAdded: '', dependantsDeleted: '' };

/** The numbers as the server takes them (`lives` on the SECTION card). */
export interface LivesBody {
  employeesAdded: number;
  employeesDeleted: number;
  dependantsAdded: number;
  dependantsDeleted: number;
}

export interface LivesResult {
  employees: number;
  dependants: number;
  total: number;
  /** Messages by input name (employeesDeleted, …); empty when the counts are fine. */
  errors: Partial<Record<keyof LivesInput, string>>;
  /** The body to send; undefined when nothing is added or deleted. */
  body?: LivesBody;
}

const count = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim() || '0');
  return Number.isFinite(n) ? n : NaN;
};

/**
 * The new counts: employees = current + added − deleted, dependants likewise, total = employees + dependants.
 * A number that is not a whole number of 0 or more, or a deletion of more lives than the policy covers, is an error.
 */
export function livesCounts(current: { employees: unknown; dependants: unknown }, input: LivesInput): LivesResult {
  const errors: LivesResult['errors'] = {};
  const n = {} as Record<keyof LivesInput, number>;
  for (const key of Object.keys(NO_LIVES) as (keyof LivesInput)[]) {
    const v = count(input[key]);
    if (!Number.isInteger(v) || v < 0) errors[key] = 'Enter a whole number, 0 or more.';
    n[key] = Number.isInteger(v) && v > 0 ? v : 0;
  }
  const oldEmployees = Number.isInteger(count(current.employees)) ? count(current.employees) : 0;
  const oldDependants = Number.isInteger(count(current.dependants)) ? count(current.dependants) : 0;
  const employees = oldEmployees + n.employeesAdded - n.employeesDeleted;
  const dependants = oldDependants + n.dependantsAdded - n.dependantsDeleted;
  if (employees < 0) errors.employeesDeleted ??= `Cannot delete more employees than the policy covers (${oldEmployees}).`;
  if (dependants < 0) errors.dependantsDeleted ??= `Cannot delete more dependants than the policy covers (${oldDependants}).`;
  const any = n.employeesAdded + n.employeesDeleted + n.dependantsAdded + n.dependantsDeleted > 0;
  return {
    employees,
    dependants,
    total: employees + dependants,
    errors,
    body: any ? { employeesAdded: n.employeesAdded, employeesDeleted: n.employeesDeleted, dependantsAdded: n.dependantsAdded, dependantsDeleted: n.dependantsDeleted } : undefined,
  };
}

/**
 * The lives a saved draft added and deleted, read back from its count lines (`details`). A count line saved without
 * them (typed counts) gives its difference from the policy's count: more is added, fewer is deleted.
 */
export function savedLives(
  lines: Pick<EndorsementLine, 'sectionCode' | 'fieldKey' | 'details' | 'newValue'>[],
  current: { employees?: unknown; dependants?: unknown } = {},
): LivesInput {
  const text = (v: unknown) => (typeof v === 'number' && v > 0 ? String(v) : '');
  const of = (key: string, now: unknown): { added?: unknown; deleted?: unknown } | undefined => {
    const line = lines.find((l) => l.sectionCode === LIVES.section && l.fieldKey === key);
    if (!line) return undefined;
    if (line.details) return line.details;
    const diff = count(line.newValue) - count(now);
    return Number.isInteger(diff) ? (diff > 0 ? { added: diff } : { deleted: -diff }) : undefined;
  };
  const e = of(LIVES.employees, current.employees);
  const d = of(LIVES.dependants, current.dependants);
  return { employeesAdded: text(e?.added), employeesDeleted: text(e?.deleted), dependantsAdded: text(d?.added), dependantsDeleted: text(d?.deleted) };
}

/** "+10 / −2 employees" style summary of a lives line's details; undefined without any. */
export function livesText(details: { added?: unknown; deleted?: unknown } | undefined, noun: string): string | undefined {
  if (!details) return undefined;
  const added = typeof details.added === 'number' ? details.added : 0;
  const deleted = typeof details.deleted === 'number' ? details.deleted : 0;
  if (!added && !deleted) return undefined;
  return [added ? `${added} ${noun} added` : '', deleted ? `${deleted} ${noun} deleted` : ''].filter(Boolean).join(', ');
}

// ------------------------------------------------------------------ travel: trip extension and new travel dates

/**
 * A single trip's dates and the policy's cover period: a trip extension moves the cover end with the return date, and a
 * postponed or brought-forward trip moves the whole period, in one endorsement.
 */
export const TRIP_EXTENSION = {
  trip: 'TRIP',
  departureKey: 'trip_departure_on',
  returnKey: 'trip_return_on',
  policy: 'POLICY',
  coverStartKey: 'cover_starts_on',
  coverEndKey: 'cover_ends_on',
} as const;

const isoDate = (v: FieldValue | undefined): string | undefined =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : undefined;

/** The cover dates the form should hold for the trip dates it holds now; a key is left out when it needs no change. */
export interface PeriodForTrip {
  coverStartsOn?: string;
  coverEndsOn?: string;
}

/**
 * The cover period that goes with the trip's dates. A bound the policy had on the trip's own date (the cover starts on
 * the departure, ends on the return: the usual single trip) follows that date either way; any other bound moves only
 * when the trip would fall outside it. `editable` says which cover dates this policy may endorse. Only values that
 * differ from the form's are returned. Reads the policy's own values (`original`), so it needs no memory of earlier
 * edits and survives the cards being rebuilt.
 */
export function periodForTrip(values: FormValues, original: FormValues, editable: { start: boolean; end: boolean }): PeriodForTrip {
  const T = TRIP_EXTENSION;
  const departs = isoDate(values[T.trip]?.values?.[T.departureKey]);
  const returns = isoDate(values[T.trip]?.values?.[T.returnKey]);
  const start = isoDate(values[T.policy]?.values?.[T.coverStartKey]);
  const end = isoDate(values[T.policy]?.values?.[T.coverEndKey]);
  const wasDeparts = isoDate(original[T.trip]?.values?.[T.departureKey]);
  const wasReturns = isoDate(original[T.trip]?.values?.[T.returnKey]);
  const wasStart = isoDate(original[T.policy]?.values?.[T.coverStartKey]);
  const wasEnd = isoDate(original[T.policy]?.values?.[T.coverEndKey]);
  const out: PeriodForTrip = {};
  if (editable.start && departs) {
    const next = wasStart && wasStart === wasDeparts ? departs : start && departs < start ? departs : undefined;
    if (next && next !== start) out.coverStartsOn = next;
  }
  if (editable.end && returns) {
    const next = wasEnd && wasEnd === wasReturns ? returns : end && returns > end ? returns : undefined;
    if (next && next !== end) out.coverEndsOn = next;
  }
  return out;
}

// ------------------------------------------------------------------ workmen's compensation: worker groups

/** A worker group (workmen's compensation): its category and number of workers name it. */
export const WORKER_GROUP = { section: 'WORKER_GROUP', category: 'wc_worker_category', count: 'wc_worker_count' } as const;

/** "Skilled · 25", as the policy names the group; undefined when neither the category nor the number is filled in. */
export function workerGroupTitle(values: Record<string, FieldValue> | undefined): string | undefined {
  const category = values?.[WORKER_GROUP.category];
  const label = category && typeof category === 'object' && !Array.isArray(category) ? ((category as ReferenceValue).text ?? (category as ReferenceValue).id) : undefined;
  const raw = values?.[WORKER_GROUP.count];
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  const count = Number.isFinite(n) ? String(n) : undefined;
  const parts = [label, count].filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
}
