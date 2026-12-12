import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../../lib/api';
import type { MasterStatus, Lob } from '../../../lib/enums';
import type { MasterKind } from './catalog';

export interface MasterEntry {
  id: string; name: string; status: MasterStatus; source: string; externalCode: string;
  code?: string; stateCode?: string; parentId?: string; makeName?: string; modelName?: string;
  lobs: Lob[]; fuelType?: string; cubicCapacity?: number; seatingCapacity?: number;
}
export interface SyncGroup { status: string; inserted: number; updated: number; unchanged: number; missing: number; skipped?: number; warningCount: number; error?: string;
  rejectedRows?: { kind: MasterKind; externalCode: string; reason: string }[] }
export interface SyncRun {
  id: string; status: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'PARTIAL' | 'FAILED' | 'SKIPPED';
  submittedAt: string; startedAt?: string; finishedAt?: string; failureReason?: string; results: Record<string, SyncGroup>;
}
export interface MasterSummary { counts: Partial<Record<MasterKind, { total: number; active: number; inactive: number }>>; latestSync?: SyncRun }
export const activeSync = (run?: SyncRun) => run?.status === 'QUEUED' || run?.status === 'RUNNING';
const summaryKey = ['platform', 'motor-master-summary'] as const;
const rowsKey = ['platform', 'motor-master-rows'] as const;

export function useMasterSummary() {
  const qc = useQueryClient();
  const summary = useQuery({ queryKey: summaryKey, queryFn: ({ signal }) => api<MasterSummary>('/platform/motor-masters', { signal }),
    staleTime: 5_000, refetchInterval: (query) => activeSync(query.state.data?.latestSync) ? 2_000 : false });
  const finished = summary.data?.latestSync?.finishedAt;
  useEffect(() => { if (finished) void qc.invalidateQueries({ queryKey: rowsKey }); }, [finished, qc]);
  const sync = useMutation({ mutationFn: () => api<SyncRun>('/platform/motor-master-syncs', { method: 'POST' }),
    onSuccess: (run) => {
      qc.setQueryData<MasterSummary>(summaryKey, (old) => ({ counts: old?.counts ?? {}, latestSync: run }));
      void qc.invalidateQueries({ queryKey: summaryKey });
    }, onError: () => { void qc.invalidateQueries({ queryKey: summaryKey }); } });
  return { summary, sync };
}
export function useMasterRows(kind: MasterKind, filters: { q: string; page: number; lob?: string; status?: string; parent?: string }) {
  return useQuery({ queryKey: [...rowsKey, kind, filters],
    queryFn: ({ signal }) => api<Page<MasterEntry>>(`/platform/motor-masters/${kind}`, { query: { ...filters, size: 50 }, signal }) });
}
