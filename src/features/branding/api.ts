import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { logoForm } from '../../ui/LogoPicker';

export interface Branding {
  logoUrl?: string;
}

const key = ['branding'] as const;

/** The signed-in organisation's branding; changes rarely. */
export const useBranding = (enabled = true) =>
  useQuery({ queryKey: key, queryFn: () => api<Branding>('/tenant/branding'), staleTime: 10 * 60_000, enabled });

function useBrandingWrite<V>(call: (v: V) => Promise<Branding>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: call, onSuccess: (b) => qc.setQueryData(key, b) });
}

export const useChangeLogo = () =>
  useBrandingWrite((file: File) => api<Branding>('/tenant/branding/logo', { method: 'PUT', body: logoForm(file) }));
export const useRemoveLogo = () => useBrandingWrite(() => api<Branding>('/tenant/branding/logo', { method: 'DELETE' }));

export interface TenantSettings {
  recapFromHour: number;
}

/** Saves the hour from which the dashboard defaults to Recap; the caller refreshes `/me`. */
export const useSaveRecapHour = () =>
  useMutation({ mutationFn: (recapFromHour: number) => api<TenantSettings>('/tenant/settings', { method: 'PUT', body: { recapFromHour } }) });
