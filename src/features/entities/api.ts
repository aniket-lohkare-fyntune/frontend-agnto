import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiProblem, type Page } from '../../lib/api';
import { compact } from '../../lib/format';
import type { EntityType, InsurerCategory, PartyType, PrincipalType } from '../../lib/enums';

type Status = 'ACTIVE' | 'INACTIVE';

/** An insurer's appointment of an agency or insurer POS; at most one active per category. */
export interface Appointment {
  id: string;
  insuranceCompanyId: string;
  insurerCategory: InsurerCategory;
  appointmentCode?: string;
  status: Status;
}

export interface NewAppointment {
  insuranceCompanyId: string;
  appointmentCode?: string;
}

export interface BusinessEntity {
  id: string;
  appointmentCode?: string;
  name: string;
  type: EntityType;
  status: Status;
  principalType: PrincipalType;
  /** Absent when the tenant itself is the principal. */
  principalPartyId?: string;
  licenceId?: string;
  licenceNumber?: string;
  contactPartyId?: string;
  /** Display name of the contact party (POS and partner). */
  contactName?: string;
  insurerIds?: string[];
  /** Insurer principal: one per insurer, ended ones included. */
  appointments?: Appointment[];
}

/** A licence on file and the entities it already backs. */
export interface LicenceInfo {
  id: string;
  licenceNumber: string;
  licensee: Principal;
  entities: { id: string; appointmentCode?: string; name: string; type: EntityType; principalType: PrincipalType; status: Status; activeCategories: InsurerCategory[] }[];
}

export interface Principal {
  id: string;
  type: PartyType;
  displayName: string;
  mobile?: string;
  email?: string;
}

export interface NewParty {
  type: PartyType;
  firstName?: string;
  lastName?: string;
  legalName?: string;
  mobile?: string;
  email?: string;
}

export interface NewEntity {
  appointmentCode?: string;
  name?: string;
  type: EntityType;
  principalType: PrincipalType;
  appointments?: NewAppointment[];
  principalPartyId?: string;
  principal?: NewParty;
  licenceNumber?: string;
  licensee?: NewParty;
  contact?: NewParty;
  insurerIds?: string[];
}

const keys = { entities: ['entities'] as const };

export function useEntities(filter: { type?: EntityType; status?: 'ACTIVE' | 'INACTIVE'; q?: string }) {
  return useInfiniteQuery({
    queryKey: [...keys.entities, 'list', filter],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Page<BusinessEntity>>('/entities', { query: { ...filter, page: pageParam, size: 50 } }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });
}

/**
 * The licence with this number, or null when it isn't on file (so the form asks for its licensee). The number
 * goes in the query string because licence numbers may contain '/'.
 */
export function useLicence(number: string) {
  const n = normaliseLicence(number);
  return useQuery({
    queryKey: [...keys.entities, 'licence', n],
    enabled: n.length > 0,
    queryFn: () =>
      api<LicenceInfo>('/licences', { query: { number: n } }).catch((e) => {
        if (e instanceof ApiProblem && e.status === 404) return null;
        throw e;
      }),
  });
}

export const useEntity = (id: string | undefined) =>
  useQuery({ queryKey: [...keys.entities, 'one', id], enabled: !!id, queryFn: () => api<BusinessEntity>(`/entities/${id}`) });

/** Organisations already recorded as principals, by id; also used to name them in lists. */
export const usePrincipals = (type?: PrincipalType) =>
  useQuery({ queryKey: [...keys.entities, 'principals', type], queryFn: () => api<Principal[]>('/entities/principals', { query: { type } }) });

function useEntityWrite<V>(call: (v: V) => Promise<BusinessEntity>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: call, onSuccess: (entity) => {
    qc.setQueryData([...keys.entities, 'one', entity.id], entity);
    return Promise.all([
      qc.invalidateQueries({ queryKey: keys.entities }),
      qc.invalidateQueries({ queryKey: ['platform', 'tenants'] }),
    ]);
  } });
}

export const useCreateEntity = () => useEntityWrite((body: NewEntity) => api<BusinessEntity>('/entities', { method: 'POST', body }));
export const useRenameEntity = () =>
  useEntityWrite(({ id, name }: { id: string; name: string }) => api<BusinessEntity>(`/entities/${id}`, { method: 'PATCH', body: { name } }));
export const useDeactivateEntity = () => useEntityWrite((id: string) => api<BusinessEntity>(`/entities/${id}/deactivate`, { method: 'POST' }));
export const useActivateEntity = () => useEntityWrite((id: string) => api<BusinessEntity>(`/entities/${id}/activate`, { method: 'POST' }));
export const useAddAppointment = () =>
  useEntityWrite(({ entityId, ...body }: NewAppointment & { entityId: string }) =>
    api<BusinessEntity>(`/entities/${entityId}/appointments`, { method: 'POST', body: compact(body) }),
  );
export const useSetAppointmentStatus = () =>
  useEntityWrite(({ entityId, appointmentId, active }: { entityId: string; appointmentId: string; active: boolean }) =>
    api<BusinessEntity>(`/entities/${entityId}/appointments/${appointmentId}/${active ? 'activate' : 'deactivate'}`, { method: 'POST' }),
  );

export const useChangeAppointmentCode = () =>
  useEntityWrite(({ entityId, appointmentId, appointmentCode }: { entityId: string; appointmentId?: string; appointmentCode: string | null }) =>
    api<BusinessEntity>(`/entities/${entityId}${appointmentId ? `/appointments/${appointmentId}` : ''}/appointment-code`, {
      method: 'PATCH', body: { appointmentCode },
    }),
  );

/** Licence numbers are stored upper-case (IrdaiLicenceEntity.normaliseNumber). */
export const normaliseLicence = (n?: string) => (n ?? '').trim().toUpperCase();
