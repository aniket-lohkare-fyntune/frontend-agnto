import { INSURER_CATEGORY, PRINCIPAL_TYPE, type EntityType, type InsurerCategory, type PrincipalType } from '../../lib/enums';
import { useMemo } from 'react';
import { useMe } from '../../lib/auth';
import { useInsurers, type Insurer } from '../platform/api';
import { usePrincipals, type Appointment, type BusinessEntity } from './api';

export const ENTITY_ABOUT: Record<EntityType, { title: string; blurb: string }> = {
  AGENCY: { title: 'Agency', blurb: 'Licensed, and appointed by up to one insurer each for life, general and health.' },
  POS: { title: 'POS', blurb: 'A point-of-sale person without a licence, appointed by insurers (one per category), a broker, a corporate agent or an IMF.' },
  PARTNER: { title: 'Partner', blurb: 'Sells without a licence, as a partner of a broker, corporate agent, IMF or agency.' },
};

/** How many insurers per category a tied POS may sell (EntityCommandServiceImpl). */
export const TIED_LIMIT: Partial<Record<PrincipalType, number>> = { CORPORATE_AGENT: 9, IMF: 6 };

/** What the insurer list means for this appointment: none, required (with a per-category cap), or optional. */
export function insurerRule(type: EntityType, principal: PrincipalType): { mode: 'none' | 'required' | 'optional'; limit?: number } {
  if (type === 'PARTNER') return { mode: 'optional' };
  if (type === 'POS' && TIED_LIMIT[principal]) return { mode: 'required', limit: TIED_LIMIT[principal] };
  return { mode: 'none' };
}

/** Only an agency is licensed; a POS and a partner have their own name and a contact instead. */
export const needsLicence = (type: EntityType) => type === 'AGENCY';
export const needsContact = (type: EntityType) => type !== 'AGENCY';

/** Counts the chosen insurers per category. */
export function perCategory(ids: string[], insurers: Insurer[]): Partial<Record<InsurerCategory, number>> {
  const out: Partial<Record<InsurerCategory, number>> = {};
  for (const id of ids) {
    const c = insurers.find((i) => i.id === id)?.category;
    if (c) out[c] = (out[c] ?? 0) + 1;
  }
  return out;
}

interface Names {
  insurers: Map<string, Insurer>;
  principals: Map<string, string>;
  tenantName: string;
}

/** Live appointments, in category order (life, general, health). */
export function activeAppointments(e: BusinessEntity): Appointment[] {
  const order = Object.keys(INSURER_CATEGORY) as InsurerCategory[];
  return (e.appointments ?? []).filter((a) => a.status === 'ACTIVE').sort((a, b) => order.indexOf(a.insurerCategory) - order.indexOf(b.insurerCategory));
}

/** "HDFC Life, ICICI Lombard and Star Health"; at most `max` names, then "+n". */
export function insurerNames(ids: string[], insurers: Map<string, Insurer>, max = Infinity): string {
  const names = ids.map((id) => insurers.get(id)?.name ?? 'an insurer');
  if (names.length > max) return `${names.slice(0, max).join(', ')} +${names.length - max}`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');
}

/** "Appointed by HDFC Life, ICICI Lombard +1", "Partner of Garage Co", "Sells 3 insurers". */
export function appointmentLine(e: BusinessEntity, n: Names): string {
  if (e.principalType === 'INSURER') {
    const live = activeAppointments(e);
    return live.length ? `Appointed by ${insurerNames(live.map((a) => a.insuranceCompanyId), n.insurers, 2)}` : 'No live appointments';
  }
  const who = e.principalPartyId ? (n.principals.get(e.principalPartyId) ?? `a ${PRINCIPAL_TYPE[e.principalType].toLowerCase()}`) : n.tenantName;
  const verb = e.type === 'PARTNER' ? 'Partner of' : 'Appointed by';
  const count = e.insurerIds?.length ?? 0;
  const sells = e.principalType === 'BROKER' && e.type === 'POS' ? ', sells every insurer' : count ? `, sells ${count} ${count === 1 ? 'insurer' : 'insurers'}` : '';
  return `${verb} ${who}${sells}`;
}

/** The business term depends on the relationship, while the API uses appointmentCode. */
export const appointmentCodeLabel = (type: EntityType) => type === 'AGENCY' ? 'Agent code' : type === 'POS' ? 'POS code' : 'Partner code';

export function issuedCodes(e: BusinessEntity): string {
  if (e.principalType !== 'INSURER') return e.appointmentCode ? `${appointmentCodeLabel(e.type)} ${e.appointmentCode}` : 'Code pending';
  const codes = (e.appointments ?? []).map((a) => a.appointmentCode).filter(Boolean).join(' · ');
  return codes ? `${appointmentCodeLabel(e.type)} ${codes}` : 'Code pending';
}

/** Insurer and principal names for appointment lines. */
export function useAppointmentNames() {
  const me = useMe();
  const insurers = useInsurers();
  const principals = usePrincipals();
  return useMemo(
    () => ({
      insurers: new Map((insurers.data ?? []).map((i) => [i.id, i])),
      principals: new Map((principals.data ?? []).map((p) => [p.id, p.displayName])),
      tenantName: me.tenantName,
    }),
    [insurers.data, principals.data, me.tenantName],
  );
}
