import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import type { Lob } from '../../../lib/enums';
import type { FieldRegistry, RegistryLob } from './model';

/** `GET /platform/field-registry/lobs`: the lines that have registry rows, with counts. */
export const useRegistryLobs = () =>
  useQuery({ queryKey: ['platform', 'field-registry', 'lobs'], queryFn: ({ signal }) => api<RegistryLob[]>('/platform/field-registry/lobs', { signal }), staleTime: 5 * 60_000 });

/** `GET /platform/field-registry?lob=`: sections, fields and rules; read only. */
export const useFieldRegistry = (lob?: Lob) =>
  useQuery({ queryKey: ['platform', 'field-registry', lob], queryFn: ({ signal }) => api<FieldRegistry>('/platform/field-registry', { query: { lob }, signal }), enabled: !!lob, staleTime: 5 * 60_000 });
