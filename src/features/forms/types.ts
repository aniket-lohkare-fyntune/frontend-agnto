/**
 * The form API contract: what `GET /api/v1/forms/{lob}?stage=PROPOSAL|ISSUE|QUICK_BOOKING` returns, and the shape
 * of the values the client keeps and posts. Claim forms
 * (`GET /api/v1/claim-forms/{benefit}?lob=&stage=CREATE|FULL_PACK`) use the same shape: a CREATE-required field has
 * requiredOn ['SUBMIT','ISSUE'], a FULL_PACK-required one ['ISSUE'], so render the create form with action SUBMIT and
 * the full pack with ISSUE; visibleWhen may read the context keys lob and route. Mirrored in
 * docs/design/insurance-model/form-api-contract.md — change both together.
 */

/** Which form is asked for. QUICK_BOOKING = the `minimal` fields plus every ISSUE-required one. */
export type FormStage = 'PROPOSAL' | 'ISSUE' | 'QUICK_BOOKING' | 'CORRECTION' | 'ENDORSEMENT' | 'CREATE' | 'FULL_PACK';

/**
 * Server validation actions; each field says on which of them it is required. SAVE never requires anything.
 * CORRECT (data correction of an issued policy) applies the ISSUE requirements; it never appears in `requiredOn`.
 */
export type FormAction = 'SAVE' | 'SUBMIT' | 'ISSUE' | 'CORRECT';

/** The actions that can appear in `requiredOn` and `minItemsOn`. */
export type RequiredAction = 'SUBMIT' | 'ISSUE';

export type ValueType = 'TEXT' | 'INTEGER' | 'DECIMAL' | 'PERCENT' | 'DATE' | 'BOOLEAN' | 'REFERENCE' | 'FILE';

/** Where a section's values are stored: on the case itself, or on an insured item (vehicle, member, …). */
export type OwnerScope = 'RECORD' | 'INSURED_ITEM' | 'CLAIM';

export type ValidationKind = 'PAN' | 'MOBILE' | 'EMAIL' | 'PINCODE' | 'GSTIN' | 'REGISTRATION_NUMBER' | 'AADHAAR';

export interface FormDefinition {
  lob: string;
  stage: FormStage;
  /** Same value as the response's ETag. Changes whenever the registry for this (lob, stage) changes. */
  version: string;
  /** In display order (field_section.sort_order). */
  sections: FormSection[];
}

export interface FormSection {
  /** field_section.code, e.g. PROPOSER, VEHICLE, INSURED_MEMBER. Unique within the form. */
  code: string;
  label: string;
  description?: string;
  ownerScope: OwnerScope;
  /**
   * A list of items rather than one set of values: insured items (members) or record-level rows (NOMINEE, one
   * `nominee` row per item).
   */
  repeatable: boolean;
  /** Repeatable only: bounds on the item count. minItems is checked at the actions in `minItemsOn`, maxItems always. */
  minItems?: number;
  /** The actions at which minItems applies, e.g. ['SUBMIT'] for nominees (a direct booking needs none). */
  minItemsOn?: RequiredAction[];
  maxItems?: number;
  /** Repeatable only: plan types (context `plan_type`) on which the section holds at most one item. */
  maxOneItemPlanTypes?: string[];
  /** INSURED_ITEM only: insured_item.kind the section writes, e.g. PERSON, VEHICLE, PROPERTY. */
  itemKind?: string;
  /** Repeatable only: singular noun for buttons, e.g. "member". */
  itemLabel?: string;
  /** Repeatable only: field keys joined to title each card, e.g. ["full_name", "relation"]. */
  itemTitleKeys?: string[];
  /** The whole section is shown only when this holds (see VisibleWhen). Hidden sections are skipped and cleared. */
  visibleWhen?: VisibleWhenRule;
  /** In display order (lob_field.sequence). */
  fields: FormField[];
}

export interface FormField {
  /** field_definition.key: snake_case, globally unique across the registry. */
  key: string;
  label: string;
  valueType: ValueType;
  /** Actions at which a blank value is an error (only while the field is visible). Empty = optional. */
  requiredOn: RequiredAction[];
  /** Shown on quick booking. Informational for the client; the server already filtered by stage. */
  minimal: boolean;
  /** False = shown read-only (e.g. pre-filled from the lead party). The server ignores writes to it. */
  editable: boolean;
  /** A data correction of an issued policy may change it. CORRECTION forms make exactly these editable. */
  correctable?: boolean;
  /** lob_field.capture_stage: the earliest stage whose form includes the field. */
  captureStage: 'PROPOSAL' | 'ISSUE';
  placeholder?: string;
  hint?: string;
  /** REFERENCE; also INTEGER with a fixed choice (`options.inline`, value = the option value as a decimal string). */
  options?: FieldOptions;
  validation?: FieldValidation;
  visibleWhen?: VisibleWhenRule;
  /** Initial value for a new case or a new item, in the value shape of `valueType`. A DATE default is already an
   *  ISO date (the server resolves relative ones such as "today"). */
  defaultValue?: FieldValue;
  uiConfig?: UiConfig;
}

export interface FieldOptions {
  /**
   * reference_source.code; options come from `GET /api/v1/options/{source}?q=&parent=&page=`. `INLINE` = a list
   * defined on the field (always sent in `inline`).
   */
  source: string;
  /** Key of the field (same section/item) whose picked id is passed as `parent`, e.g. vehicle_model → vehicle_make. */
  parentKey?: string;
  /** The form accepts typed text (value `{ text }`) when the list has nothing suitable. */
  freeTextAllowed: boolean;
  /**
   * Form-local source: the client builds the options from the case itself and never calls /options.
   * CASE_INSURED_MEMBER = the case's INSURED_MEMBER items (value = the item id, label = its card title); an item
   * that is not saved yet has no id and cannot be picked.
   */
  local?: boolean;
  /**
   * Small fixed lists may be sent inline; the client then filters locally and does not call /options.
   * The server sends them for sources with at most ~50 ACTIVE rows (relations, gender, business type, …).
   */
  inline?: InlineOption[];
}

export interface InlineOption {
  value: string;
  label: string;
  /** Optional heading the option is listed under. */
  group?: string;
}

export interface FieldValidation {
  /** Format check by kind; applies whenever the value is not blank, at every action including SAVE. */
  kind?: ValidationKind;
  /** INTEGER / DECIMAL / PERCENT: inclusive bounds, as decimal strings. */
  min?: string;
  max?: string;
  /** DATE: inclusive bounds; an ISO date or `today`, `today+30d`, `today-18y`, `today-6m`, evaluated in IST. */
  minDate?: string;
  maxDate?: string;
  /** TEXT: length bounds. */
  minLength?: number;
  maxLength?: number;
  /** TEXT: an ECMAScript-and-Java-compatible regex the whole value must match (anchors implied). */
  pattern?: string;
  /** Message when `pattern` fails. */
  patternMessage?: string;
}

/**
 * Show the field/section only while another field's value is one of `in`.
 * `key` is looked up in the same item (repeatable) or section first, then in record-level sections, then in the
 * form context (case header values such as business_type, plan_type, proposer_type). Values compare as strings:
 * REFERENCE by its id (or text when there is no id), BOOLEAN as "true"/"false", numbers as their decimal string,
 * blank as "".
 */
export interface VisibleWhen {
  key: string;
  /** The field's value is one of these. A condition carries `in` or `has`, not both. */
  in?: string[];
  /**
   * A `[multiple]` REFERENCE field only: its list contains ANY of these ids (a multi-select compares as its list of
   * ids, so `in` never matches it).
   */
  has?: string[];
}

/** One condition, or several that must all hold (AND). */
export type VisibleWhenRule = VisibleWhen | VisibleWhen[];

export interface UiConfig {
  /** DECIMAL as rupees (₹, Indian grouping). */
  /** money: rupees; foreign: an amount in a claim's own currency (a travel claim's `claim_currency`). */
  format?: 'money' | 'foreign';
  /** Control override: TEXT → textarea; BOOLEAN → switch (default) or yes/no radio cards. */
  widget?: 'textarea' | 'switch' | 'radio';
  /** Grid width on desktop; phones are always one column. Default: half, except textarea/BOOLEAN switch → full. */
  span?: 'half' | 'full';
  /** DECIMAL fraction digits (default 2) . */
  decimals?: number;
  /** Shown after a number, e.g. "kg", "cc". */
  suffix?: string;
  /** FILE: accepted types for `<input accept>`, e.g. "image/*,application/pdf". */
  accept?: string;
  /** FILE: offer the phone camera. */
  capture?: boolean;
  /** FILE: more than one file. REFERENCE: a multi-select; the value is a list of ReferenceValue. */
  multiple?: boolean;
  /** FILE: per-file size limit in bytes. */
  maxBytes?: number;
  /** FILE: document_type.code sent with each upload. */
  documentType?: string;
}

/** A REFERENCE value: `id` of the master row (option value) and its display `text`; free text has only `text`. */
export interface ReferenceValue {
  id?: string;
  text?: string;
}

/** A FILE value item: the uploaded document's id plus what the list shows. */
export interface FileValue {
  id: string;
  name: string;
  contentType?: string;
  size?: number;
  url?: string;
}

/**
 * Value by type. TEXT/DATE: string ("" while blank in the form). INTEGER/DECIMAL/PERCENT: decimal string ("12",
 * "12500.50"), never a float. BOOLEAN: boolean. REFERENCE: ReferenceValue, or ReferenceValue[]
 * when `uiConfig.multiple`. FILE: FileValue[]. Blank = null on the wire.
 */
export type FieldValue = string | boolean | ReferenceValue | ReferenceValue[] | FileValue[] | null;

/** One section's values: a map by field key, plus items for a repeatable section. */
export interface SectionValues {
  values: Record<string, FieldValue>;
  items?: ItemValues[];
}

/** One item of a repeatable section. `id` = insured_item id once saved; absent for a new item. */
export interface ItemValues {
  id?: string;
  partyId?: string;
  /** A nominee only: the insured member it nominates for (absent for a policy-level nominee). */
  insuredItemId?: string;
  values: Record<string, FieldValue>;
}

/** The whole form as kept in react-hook-form: one entry per section code. */
export type FormValues = Record<string, SectionValues>;

/**
 * Values outside the form that `visibleWhen` may refer to: the case header (business_type, plan_type, lob,
 * insurer_id, product_id) and proposer_type (PERSON | ORGANISATION, the proposer party's type).
 */
export type FormContext = Record<string, string | boolean | null | undefined>;
