import { api } from './api';
import {
  ACTIVITY,
  BUSINESS_TYPE,
  ENTITY_TYPE,
  GENDER,
  INSURER_CATEGORY,
  LOB,
  LOB_GROUP,
  LOB_INFO,
  MASTER_STATUS,
  PARTY_TYPE,
  ADDRESS_KIND,
  PRINCIPAL_TYPE,
  PRINCIPALS_FOR,
  PRIORITY,
  PRODUCT,
  PRODUCT_TYPES,
  STAGE,
  STAGE_PATH,
  TENANT_PRINCIPAL,
  TENANT_STATUS,
  TENANT_TYPE,
  TIMELINE,
  USER_STATUS,
  CLOSED_STAGES,
  CASE_STAGE,
  type PlanTypeInfo,
} from './enums';

/** One value of a list from GET /reference-data. */
export interface ReferenceItem {
  code: string;
  label: string;
  constraints: Record<string, unknown>;
}

export interface ReferenceData {
  version: string;
  lists: Record<string, ReferenceItem[]>;
}

/** Server list name → the label map in lib/enums it fills. */
const LABEL_MAPS: Record<string, Record<string, string>> = {
  lobs: LOB,
  lobGroups: LOB_GROUP,
  businessTypes: BUSINESS_TYPE,
  leadStages: STAGE,
  leadPriorities: PRIORITY,
  activityTypes: ACTIVITY,
  purchaseTimelines: TIMELINE,
  genders: GENDER,
  partyTypes: PARTY_TYPE,
  addressKinds: ADDRESS_KIND,
  userStatuses: USER_STATUS,
  masterStatuses: MASTER_STATUS,
  tenantTypes: TENANT_TYPE,
  products: PRODUCT,
  tenantStatuses: TENANT_STATUS,
  insurerCategories: INSURER_CATEGORY,
  entityTypes: ENTITY_TYPE,
  principalTypes: PRINCIPAL_TYPE,
  caseStages: CASE_STAGE,
};

/**
 * Loads labels and rules once per sign-in. The response carries an ETag and `no-cache`, so the browser
 * revalidates and usually gets a 304.
 */
export async function loadReferenceData() {
  applyReferenceData(await api<ReferenceData>('/reference-data'));
}

/** Refills the maps in lib/enums in server order, replacing whatever an earlier load put there. */
export function applyReferenceData({ lists }: ReferenceData) {
  const list = (name: string) => lists[name] ?? [];
  const fill = <V>(target: Record<string, V>, entries: [string, V][]) => {
    for (const key of Object.keys(target)) delete target[key];
    for (const [key, value] of entries) target[key] = value;
  };
  const strings = (value: unknown) => (Array.isArray(value) ? (value as string[]) : []);

  for (const [name, target] of Object.entries(LABEL_MAPS)) fill(target, list(name).map((i) => [i.code, i.label]));

  const stages = list('leadStages');
  STAGE_PATH.splice(0, STAGE_PATH.length, ...(stages.filter((s) => s.constraints.pipeline).map((s) => s.code) as typeof STAGE_PATH));
  CLOSED_STAGES.clear();
  stages.filter((s) => s.constraints.closed).forEach((s) => CLOSED_STAGES.add(s.code as never));

  fill(
    LOB_INFO,
    list('lobs').map((l) => {
      const c = l.constraints;
      const planTypes = Array.isArray(c.planTypes) ? (c.planTypes as PlanTypeInfo[]) : [];
      return [
        l.code,
        {
          group: c.group,
          enabled: c.enabled === true,
          casesEnabled: c.casesEnabled === true,
          claimsEnabled: c.claimsEnabled === true,
          insurerCategories: strings(c.insurerCategories),
          businessTypes: strings(c.businessTypes),
          planTypes,
        },
      ];
    }) as never,
  );
  fill(PRINCIPALS_FOR, list('entityTypes').map((e) => [e.code, strings(e.constraints.principalTypes)]) as never);
  fill(PRODUCT_TYPES, list('products').map((p) => [p.code, strings(p.constraints.tenantTypes)]) as never);
  fill(
    TENANT_PRINCIPAL,
    list('tenantTypes')
      .filter((t) => typeof t.constraints.principalType === 'string')
      .map((t) => [t.code, t.constraints.principalType]) as never,
  );
}
