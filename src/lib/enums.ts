/**
 * Backend enums. The codes are the API contract (com.fyntune.brocore.enums) and stay typed here; the labels agents
 * see and the rules between values come from GET /reference-data, which lib/auth loads before any signed-in page
 * renders (see lib/reference). The maps below are empty until then, so don't read them on public pages.
 */

export type Lob =
  | 'PRIVATE_CAR'
  | 'TWO_WHEELER'
  | 'GOODS_CARRYING_VEHICLE'
  | 'PASSENGER_CARRYING_VEHICLE'
  | 'MISC_VEHICLE'
  | 'HEALTH'
  | 'PERSONAL_ACCIDENT'
  | 'CRITICAL_ILLNESS'
  | 'SUPER_TOP_UP'
  | 'TOP_UP'
  | 'HOSPITAL_CASH'
  | 'TERM'
  | 'INVESTMENT'
  | 'TRAVEL'
  | 'CORPORATE_TRAVEL'
  | 'GROUP_HEALTH'
  | 'GROUP_PERSONAL_ACCIDENT'
  | 'GROUP_TERM_LIFE'
  | 'WORKMEN_COMPENSATION'
  | 'PROPERTY'
  | 'SHOP'
  | 'OFFICE_PACKAGE'
  | 'JEWELLERS_BLOCK'
  | 'INDUSTRIAL_ALL_RISK'
  | 'WINDMILL'
  | 'MARINE_CARGO'
  | 'CONTRACTOR_ALL_RISK'
  | 'ERECTION_ALL_RISK'
  | 'CONTRACTORS_PLANT_MACHINERY'
  | 'ELECTRONIC_EQUIPMENT'
  | 'MACHINERY_BREAKDOWN'
  | 'GENERAL_LIABILITY'
  | 'PUBLIC_LIABILITY'
  | 'PROFESSIONAL_INDEMNITY'
  | 'DIRECTORS_AND_OFFICERS'
  | 'CYBER'
  | 'EVENT'
  | 'PET'
  | 'MISCELLANEOUS';
export type LobGroup =
  | 'MOTOR'
  | 'HEALTH'
  | 'LIFE'
  | 'TRAVEL'
  | 'EMPLOYEE_BENEFITS'
  | 'PROPERTY'
  | 'MARINE'
  | 'ENGINEERING'
  | 'LIABILITY'
  | 'MISCELLANEOUS';
export type BusinessType = 'NEW' | 'RENEWAL' | 'ROLLOVER' | 'PORTABILITY' | 'USED' | 'BREAK_IN';
export type Stage = 'OPEN' | 'CONTACTED' | 'QUOTED' | 'PROPOSAL' | 'WON' | 'LOST';
export type Priority = 'HIGH' | 'MEDIUM' | 'LOW';
/** SYSTEM entries are written by the server (a case started, a policy issued); reference data never offers them. */
export type ActivityType = 'CALL' | 'MEETING' | 'EMAIL' | 'WHATSAPP' | 'NOTE' | 'SYSTEM';
export type PurchaseTimeline = 'IMMEDIATE' | 'THIS_WEEK' | 'THIS_MONTH' | 'EXPLORING';
export type Gender = 'MALE' | 'FEMALE' | 'OTHER';
export type PartyType = 'PERSON' | 'ORGANISATION';
export type AddressKind = 'RESIDENTIAL' | 'COMMUNICATION' | 'REGISTERED' | 'OFFICE';
export type UserStatus = 'INVITED' | 'ACTIVE' | 'DISABLED';
export type MasterStatus = 'ACTIVE' | 'INACTIVE';
export type TenantType = 'PLATFORM' | 'BROKER' | 'INDIVIDUAL_AGENT' | 'IMF' | 'CORPORATE_AGENT' | 'DEALERSHIP' | 'AGENCY';
export type Product = 'PLATFORM' | 'BROCORE' | 'AGENTO';
export type TenantStatus = 'PENDING_ACTIVATION' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
export type InsurerCategory = 'LIFE' | 'GENERAL' | 'HEALTH';
export type EntityType = 'AGENCY' | 'POS' | 'PARTNER';
export type PrincipalType = 'INSURER' | 'BROKER' | 'CORPORATE_AGENT' | 'IMF' | 'AGENCY';
export type CaseStage = 'PROPOSAL_IN_PROGRESS' | 'PROPOSAL_SUBMITTED' | 'UNDER_REVIEW' | 'ISSUED' | 'CANCELLED' | 'REJECTED' | 'WITHDRAWN';

const labels = <K extends string>() => ({}) as Record<K, string>;

/* ---- labels, in server order ---- */

/** Every LOB, offered or not, so existing leads keep their label; in group and sort order. */
export const LOB = labels<Lob>();
export const LOB_GROUP = labels<LobGroup>();
export const BUSINESS_TYPE = labels<BusinessType>();
export const STAGE = labels<Stage>();
export const PRIORITY = labels<Priority>();
export const ACTIVITY = labels<ActivityType>();
export const TIMELINE = labels<PurchaseTimeline>();
export const GENDER = labels<Gender>();
export const PARTY_TYPE = labels<PartyType>();
export const ADDRESS_KIND = labels<AddressKind>();
export const USER_STATUS = labels<UserStatus>();
export const MASTER_STATUS = labels<MasterStatus>();
export const TENANT_TYPE = labels<TenantType>();
export const PRODUCT = labels<Product>();
export const TENANT_STATUS = labels<TenantStatus>();
export const INSURER_CATEGORY = labels<InsurerCategory>();
export const ENTITY_TYPE = labels<EntityType>();
export const PRINCIPAL_TYPE = labels<PrincipalType>();
/** Case stages: "Draft", "Submitted", "Under review", … */
export const CASE_STAGE = labels<CaseStage>();

/* ---- rules ---- */

/** The forward path a lead travels; LOST branches off it. */
export const STAGE_PATH: Stage[] = [];
export const CLOSED_STAGES = new Set<Stage>();
export const isClosed = (stage: Stage) => CLOSED_STAGES.has(stage);

/** Principals each entity type accepts. */
export const PRINCIPALS_FOR = {} as Record<EntityType, PrincipalType[]>;

/** Tenant types each product accepts. */
export const PRODUCT_TYPES = {} as Record<Product, TenantType[]>;

/** The principal a tenant is when it appoints entities itself; absent for types that cannot. */
export const TENANT_PRINCIPAL = {} as Partial<Record<TenantType, PrincipalType>>;
export const principalOfTenant = (type?: string): PrincipalType | undefined =>
  type ? TENANT_PRINCIPAL[type as TenantType] : undefined;

/** What the platform LOB catalogue says about a LOB (GET /reference-data `lobs` constraints). */
export interface LobInfo {
  group: LobGroup;
  /** Offered for new leads; a lead may still carry a LOB that is no longer offered. */
  enabled: boolean;
  /** Proposals and bookings can be started. */
  casesEnabled: boolean;
  /** Claims can be reported and handled. */
  claimsEnabled: boolean;
  insurerCategories: InsurerCategory[];
  businessTypes: BusinessType[];
  planTypes: PlanTypeInfo[];
}

/** A plan type of the catalogue; motor plans carry what they cover and their terms (lob_plan_type). */
export interface PlanTypeInfo {
  code: string;
  label: string;
  /** The business types the plan is sold as, in the LOB's order. */
  businessTypes?: BusinessType[];
  coverKind?: 'PACKAGE' | 'OD_ONLY' | 'TP_ONLY';
  odTermMonths?: number;
  tpTermMonths?: number;
  /** Short-term plans: the months to choose from (policy_term_months). */
  termOptions?: number[];
}
export const LOB_INFO = {} as Record<Lob, LobInfo>;

/**
 * Health, property, group health, travel, marine cargo, jeweller's block and workmen's compensation policies are paid
 * in one go: only the SINGLE payment frequency (the server refuses any other).
 */
export const ONE_TIME_PAYMENT_LOBS: readonly Lob[] = [
  'HEALTH', 'PERSONAL_ACCIDENT', 'CRITICAL_ILLNESS', 'SUPER_TOP_UP', 'PROPERTY', 'GROUP_HEALTH',
  'TRAVEL', 'MARINE_CARGO', 'JEWELLERS_BLOCK', 'WORKMEN_COMPENSATION',
];

/**
 * LOBs held by an organisation only (the catalogue's organisation-proposer rule, which the server enforces): a person's
 * lead names the employer, who becomes the proposer with the person as its SPOC.
 */
export const ORGANISATION_PROPOSER_LOBS: readonly Lob[] = ['GROUP_HEALTH', 'WORKMEN_COMPENSATION'];
export const organisationProposerOnly = (lob: Lob | undefined) => !!lob && ORGANISATION_PROPOSER_LOBS.includes(lob);
/** Life LOBs whose premium has a payment term (pay-for-N-years); the registry binds premium_payment_term only to these. */
export const PREMIUM_TERM_LOBS: readonly Lob[] = ['TERM', 'INVESTMENT'];
export const hasPremiumPaymentTerm = (lob: Lob | undefined) => !!lob && PREMIUM_TERM_LOBS.includes(lob);
export const oneTimePaymentOnly = (lob: Lob | undefined) => !!lob && ONE_TIME_PAYMENT_LOBS.includes(lob);

export const planTypeInfo = (lob: Lob | undefined, code: string | undefined) =>
  lob && code ? LOB_INFO[lob]?.planTypes.find((p) => p.code === code) : undefined;

/** The business types a plan type allows (the LOB's when no plan is chosen yet). */
export function businessTypesFor(lob: Lob | undefined, planTypeCode: string | undefined): BusinessType[] {
  const all = lob ? (LOB_INFO[lob]?.businessTypes ?? []) : [];
  const allowed = planTypeInfo(lob, planTypeCode)?.businessTypes;
  return allowed ? all.filter((b) => allowed.includes(b)) : all;
}

/** The plan types a business type can be sold as (all of the LOB's when none is chosen yet). */
export function planTypesFor(lob: Lob | undefined, businessType: BusinessType | undefined): PlanTypeInfo[] {
  const all = lob ? (LOB_INFO[lob]?.planTypes ?? []) : [];
  if (!businessType) return all;
  return all.filter((p) => p.businessTypes == null || p.businessTypes.includes(businessType));
}

/**
 * The LOB's business types that at least one of its plan types can be sold as (all of them when the LOB has no plan
 * types), so choosing a business type first never leaves the plan type picker empty.
 */
export function businessTypesWithPlans(lob: Lob | undefined): BusinessType[] {
  const all = lob ? (LOB_INFO[lob]?.businessTypes ?? []) : [];
  const plans = lob ? (LOB_INFO[lob]?.planTypes ?? []) : [];
  if (plans.length === 0) return all;
  return all.filter((b) => plans.some((p) => p.businessTypes == null || p.businessTypes.includes(b)));
}

/**
 * The plan facts the forms' visibleWhen reads, as the server adds them to a case's context: what the plan covers,
 * whether own damage and third party end apart, and whether the term is chosen on the form.
 */
export function planContext(lob: Lob | undefined, planTypeCode: string | undefined): Record<string, string> {
  const plan = planTypeInfo(lob, planTypeCode);
  if (!plan) return {};
  const split = plan.odTermMonths != null && plan.tpTermMonths != null && plan.odTermMonths !== plan.tpTermMonths;
  return {
    ...(plan.coverKind ? { cover_kind: plan.coverKind } : {}),
    split_term: String(split),
    short_term: String((plan.termOptions?.length ?? 0) > 0),
  };
}

/** The months a plan runs from its start (the longer of OD and TP); short-term plans use the chosen months. */
export function planTermMonths(lob: Lob | undefined, planTypeCode: string | undefined, chosenMonths?: unknown) {
  const plan = planTypeInfo(lob, planTypeCode);
  if (!plan) return undefined;
  if (plan.termOptions?.length) return chosenMonths == null || chosenMonths === '' ? undefined : Number(chosenMonths);
  const terms = [plan.odTermMonths, plan.tpTermMonths].filter((t): t is number => t != null);
  return terms.length ? Math.max(...terms) : undefined;
}
export const isLobOffered = (lob: Lob) => !!LOB_INFO[lob]?.enabled;

/** LOBs per group, both in display order; only groups with LOBs. */
export function lobsByGroup(filter: (lob: Lob) => boolean = () => true) {
  const groups = new Map<LobGroup, Lob[]>((Object.keys(LOB_GROUP) as LobGroup[]).map((g) => [g, []]));
  for (const lob of Object.keys(LOB) as Lob[]) {
    const group = LOB_INFO[lob]?.group;
    if (!group || !filter(lob)) continue;
    const bucket = groups.get(group);
    if (bucket) bucket.push(lob);
    else groups.set(group, [lob]);
  }
  return [...groups].filter(([, lobs]) => lobs.length > 0);
}

/* ---- client-only copy ---- */

export const TENANT_FEATURE = {
  OTP_LOGIN_EMAIL: { label: 'Sign in with an email code', hint: 'Free. On for new tenants.' },
  OTP_LOGIN_SMS: { label: 'Sign in with an SMS code', hint: 'Billed per message. Off for new tenants.' },
  POLICY_EXTRACTION: { label: 'Read policy copies for booking', hint: 'Uses an external model. Staff review every suggested value. Off for new tenants.' },
} as const;
export type TenantFeature = keyof typeof TENANT_FEATURE;

/** Turns a label map into options for SelectField. */
export function optionsOf<K extends string>(map: Record<K, string>) {
  return (Object.keys(map) as K[]).map((value) => ({ value, label: map[value] }));
}
