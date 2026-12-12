import { dateRangeProblem } from '../../ui/DateField';
import { CHASSIS_NUMBER_ERROR, chassisNumberProblem } from './chassisNumber';
import type { FieldValue, FormAction, FormContext, FormField, ValidationKind } from './types';
import { isBlank } from './values';

/**
 * Client-side mirror of the registry's basic checks, so most problems show before a round trip. The server stays
 * the authority (it also runs cross-field rules).
 */

const KIND_PATTERNS: Record<ValidationKind, { test: (v: string) => boolean; message: string }> = {
  PAN: { test: (v) => /^[A-Z]{5}\d{4}[A-Z]$/.test(v), message: 'Enter a valid PAN, e.g. ABCDE1234F' },
  MOBILE: { test: (v) => /^[6-9]\d{9}$/.test(v), message: 'Enter a 10-digit mobile number' },
  EMAIL: { test: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), message: 'Enter a valid email address' },
  PINCODE: { test: (v) => /^[1-9]\d{5}$/.test(v), message: 'Enter a 6-digit pincode' },
  GSTIN: { test: (v) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v), message: 'Enter a valid 15-character GSTIN' },
  REGISTRATION_NUMBER: {
    test: (v) => {
      const c = v.replace(/[\s-]/g, '');
      return /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(c) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(c);
    },
    message: 'Enter a valid registration number, e.g. MH01AB1234',
  },
  // A stored Aadhaar comes back masked (XXXXXXXX1234), which is fine to send back unchanged.
  AADHAAR: { test: (v) => /^\d{12}$/.test(v.replace(/\s/g, '')) || /^[X*]{8}\d{4}$/.test(v), message: 'Enter the 12-digit Aadhaar number' },
};

/** Kinds typed in capitals. */
export const UPPERCASE_KINDS: ValidationKind[] = ['PAN', 'GSTIN', 'REGISTRATION_NUMBER'];

/** "Date of birth" → "date of birth", but "PAN" stays "PAN". */
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const PREVIOUS_POLICY_BUSINESS_TYPES = ['RENEWAL', 'ROLLOVER', 'BREAK_IN'];
const PREVIOUS_POLICY_REQUIRED_FIELDS = [
  'previous_insurer',
  'previous_policy_number',
  'previous_policy_type',
  'previous_cover_ends_on',
  'previous_claim_made',
];

export function isRequired(field: FormField, action: FormAction): boolean {
  const effective = action === 'CORRECT' ? 'ISSUE' : action;
  return effective !== 'SAVE' && field.requiredOn.includes(effective);
}

function todayInIST(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((value) => value.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function isMinorNominee(dob: unknown): boolean {
  if (typeof dob !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return false;
  const [year, month, day] = dob.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return false;
  const adultYear = year + 18;
  const adultDay = month === 2 && day === 29 && new Date(Date.UTC(adultYear, 1, 29)).getUTCMonth() !== 1 ? 28 : day;
  const adultDate = `${adultYear}-${String(month).padStart(2, '0')}-${String(adultDay).padStart(2, '0')}`;
  return todayInIST() < adultDate;
}

export function isFieldRequired(
  field: FormField,
  action: FormAction,
  sectionCode?: string,
  scopeValues?: Record<string, unknown>,
  context?: FormContext,
): boolean {
  if (isRequired(field, action)) return true;
  const effective = action === 'CORRECT' ? 'ISSUE' : action;
  // The registry's cover_kind visibility rules determine which premium fields apply.
  if (effective === 'SUBMIT' && sectionCode === 'PREMIUM' && (field.key === 'od_premium' || field.key === 'tp_premium')) {
    return true;
  }
  const isVehicleRegistrationField =
    sectionCode === 'VEHICLE' &&
    (field.key === 'registration_number' || field.key === 'registered_on' || field.key === 'registration_date');
  if ((effective === 'SUBMIT' || effective === 'ISSUE') && isVehicleRegistrationField) {
    return context?.business_type !== 'NEW';
  }
  if (
    effective === 'SUBMIT' &&
    sectionCode === 'PREVIOUS_POLICY' &&
    PREVIOUS_POLICY_REQUIRED_FIELDS.includes(field.key)
  ) {
    return PREVIOUS_POLICY_BUSINESS_TYPES.includes(String(context?.business_type));
  }
  return (
    effective === 'SUBMIT' &&
    sectionCode === 'NOMINEE' &&
    (field.key === 'appointee_first_name' || field.key === 'appointee_relation') &&
    isMinorNominee(scopeValues?.nominee_dob)
  );
}

export function premiumTotalProblem(values: Record<string, unknown> | undefined, action: FormAction): string | undefined {
  const effective = action === 'CORRECT' ? 'ISSUE' : action;
  if (effective === 'SAVE' || !values) return undefined;
  const gross = values.gross_premium;
  const net = values.net_premium;
  const tax = values.tax_amount;
  if (isBlank(gross) || isBlank(net) || isBlank(tax)) return undefined;
  const grossAmount = Number(gross);
  const netAmount = Number(net);
  const taxAmount = Number(tax);
  if (![grossAmount, netAmount, taxAmount].every(Number.isFinite)) return undefined;
  const expected = netAmount + taxAmount;
  return Math.abs(grossAmount - expected) > 1
    ? `Gross premium must equal net premium plus GST (${expected}), within one rupee`
    : undefined;
}

/** The first problem with a value, or undefined. Hidden fields are never checked (the caller passes visible=false). */
export function fieldProblem(
  field: FormField,
  value: FieldValue | undefined,
  action: FormAction,
  visible: boolean,
  required = isRequired(field, action),
): string | undefined {
  if (!visible) return undefined;
  if (field.key === 'chassis_number') {
    if (isBlank(value)) return required ? CHASSIS_NUMBER_ERROR : undefined;
    return chassisNumberProblem(String(value));
  }
  if (isBlank(value)) {
    if (!required) return undefined;
    if (field.key === 'od_premium') return 'OD premium is required for this plan';
    if (field.key === 'tp_premium') return 'TP premium is required for this plan';
    if (field.valueType === 'FILE') return 'Add a file';
    if (field.valueType === 'REFERENCE' || field.valueType === 'BOOLEAN') return 'Choose an option';
    return `Enter ${lowerFirst(field.label)}`;
  }
  const v = field.validation ?? {};
  switch (field.valueType) {
    case 'TEXT': {
      const s = String(value).trim();
      if (v.minLength !== undefined && s.length < v.minLength) return `At least ${v.minLength} characters`;
      if (v.maxLength !== undefined && s.length > v.maxLength) return `At most ${v.maxLength} characters`;
      if (v.kind && !KIND_PATTERNS[v.kind].test(s)) return KIND_PATTERNS[v.kind].message;
      if (v.pattern && !new RegExp(`^(?:${v.pattern})$`).test(s)) return v.patternMessage ?? 'Check the format';
      return undefined;
    }
    case 'INTEGER':
    case 'DECIMAL':
    case 'PERCENT': {
      const s = String(value);
      if (!/^\d+(\.\d+)?$/.test(s)) return 'Enter a number';
      if (field.valueType === 'INTEGER' && s.includes('.')) return 'Enter a whole number';
      const n = Number(s);
      if (!Number.isFinite(n)) return 'Enter a valid number';
      const max = v.max ?? (field.valueType === 'PERCENT' ? '100' : undefined);
      if (v.min !== undefined && n < Number(v.min)) return `Must be at least ${v.min}`;
      if (max !== undefined && n > Number(max)) return `Must be at most ${max}`;
      if (field.options?.inline && !field.options.inline.some((o) => Number(o.value) === n)) return 'Choose an option';
      return undefined;
    }
    case 'DATE':
      return dateRangeProblem(String(value), v.minDate, v.maxDate);
    default:
      return undefined;
  }
}
