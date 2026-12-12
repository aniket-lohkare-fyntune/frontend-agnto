import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { ActivityType, MasterStatus, Stage } from '../../lib/enums';

export interface LeadSource {
  id: string;
  name: string;
  category?: string;
  status: MasterStatus;
  version: number;
}

export interface Campaign {
  id: string;
  name: string;
  leadSourceId?: string;
  startsOn?: string;
  endsOn?: string;
  status: MasterStatus;
  version: number;
}

export interface SubDisposition {
  id: string;
  /** The outcome code it sits under. */
  outcome: string;
  label: string;
  status: MasterStatus;
  version: number;
}

/** A platform outcome as this tenant configured it. What it does is fixed; the tenant sets label and status. */
export interface Disposition {
  outcome: string;
  label: string;
  platformLabel: string;
  /** Whether the customer was actually spoken to. */
  reached: boolean;
  /** CONTACTED or QUOTED; absent = the stage stays. */
  targetStage?: Extract<Stage, 'CONTACTED' | 'QUOTED'>;
  requiresFollowUp: boolean;
  loss: boolean;
  /** The kinds of activity it can be logged on. */
  activityTypes: ActivityType[];
  status: MasterStatus;
  /** Absent until the tenant first changes the outcome. */
  version?: number;
  subDispositions: SubDisposition[];
}

/** The lead screens cache active masters under ['config']; refresh both after any write. */
function useMasterWrite<V, R>(call: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    // Also after a failure: a 409 means someone else saved first, so load their version.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['masters'] });
      qc.invalidateQueries({ queryKey: ['config'] });
    },
  });
}

export const useAllLeadSources = () => useQuery({ queryKey: ['masters', 'sources'], queryFn: () => api<LeadSource[]>('/lead-config/lead-sources') });
export const useSaveLeadSource = () =>
  useMasterWrite(({ id, ...body }: { id?: string; name: string; category?: string; status?: MasterStatus; version?: number }) =>
    id
      ? api<LeadSource>(`/lead-config/lead-sources/${id}`, { method: 'PUT', body })
      : api<LeadSource>('/lead-config/lead-sources', { method: 'POST', body }),
  );

export const useAllCampaigns = () => useQuery({ queryKey: ['masters', 'campaigns'], queryFn: () => api<Campaign[]>('/lead-config/campaigns') });
export const useSaveCampaign = () =>
  useMasterWrite(({ id, ...body }: Omit<Campaign, 'id' | 'status' | 'version'> & { id?: string; status?: MasterStatus; version?: number }) =>
    id ? api<Campaign>(`/lead-config/campaigns/${id}`, { method: 'PUT', body }) : api<Campaign>('/lead-config/campaigns', { method: 'POST', body }),
  );

export const useAllDispositions = () => useQuery({ queryKey: ['masters', 'dispositions'], queryFn: () => api<Disposition[]>('/lead-config/dispositions') });
export const useSaveDisposition = () =>
  useMasterWrite(({ outcome, ...body }: { outcome: string; label?: string; status: MasterStatus; version?: number }) =>
    api<Disposition>(`/lead-config/dispositions/${outcome}`, { method: 'PUT', body }),
  );
export const useSaveSubDisposition = () =>
  useMasterWrite(({ outcome, id, ...body }: { outcome: string; id?: string; label: string; status?: MasterStatus; version?: number }) =>
    id
      ? api<SubDisposition>(`/lead-config/dispositions/${outcome}/sub-dispositions/${id}`, { method: 'PUT', body })
      : api<SubDisposition>(`/lead-config/dispositions/${outcome}/sub-dispositions`, { method: 'POST', body }),
  );

