import { useQuery } from '@tanstack/react-query';
import { api } from '../../../../lib/api';
import type { Lob, Product, TenantStatus } from '../../../../lib/enums';

export type HealthSeverity = 'CRITICAL' | 'WARNING' | 'INFO';
export type HealthCheckGroup = 'POLICIES' | 'CUSTOMERS' | 'PIPELINE';

/** One tenant on the data health list; `unavailable` when its checks could not be computed. */
export interface TenantHealthRow {
  tenantId: string;
  code: string;
  name: string;
  status: TenantStatus;
  product: Product;
  failingChecks: number;
  criticalChecks: number;
  policies: number;
  lastStaffSignInAt?: string;
  activeUsers7d: number;
  unavailable: boolean;
}

export interface HealthSample {
  id: string;
  reference?: string;
  lob?: Lob;
  migrated: boolean;
}

/** A data quality check: `count` of `total` rows fail it. Code, label and severity come from the server. */
export interface HealthCheck {
  code: string;
  group: HealthCheckGroup;
  label: string;
  description: string;
  severity: HealthSeverity;
  failing: boolean;
  count: number;
  total: number;
  percent: number;
  migratedCount: number;
  migratedTotal: number;
  byLob: { lob: Lob; count: number; total: number }[];
  samples: HealthSample[];
  sampleLimit: number;
}

export interface TenantActivity {
  lastStaffSignInAt?: string;
  staffUsers: number;
  activeUsers7d: number;
  activeUsers30d: number;
  leads7d: number;
  proposals7d: number;
  policies7d: number;
  claims7d: number;
  endorsements7d: number;
}

export interface MigrationRun {
  phase: string;
  mode: string;
  /** Absent while the run is open (or its Job died). */
  outcome?: 'SUCCEEDED' | 'FAILED' | 'ABORTED';
  startedAt: string;
  finishedAt?: string;
}

export interface MigrationIssueGroup {
  phase: string;
  severity: 'ERROR' | 'WARN';
  code: string;
  count: number;
  lastSeenAt?: string;
  samples: string[];
}

export interface TenantHealth {
  tenantId: string;
  code: string;
  name: string;
  status: TenantStatus;
  product: Product;
  checkedAt: string;
  checks: HealthCheck[];
  activity: TenantActivity;
  migration: { runs: MigrationRun[]; issues: MigrationIssueGroup[]; errors: number; warnings: number };
}

const keys = { health: ['platform', 'ops', 'health'] as const };

/** Computed on demand on the server (every tenant's checks), so it is not refetched on focus. */
export function useTenantHealthList() {
  return useQuery({
    queryKey: [...keys.health, 'list'],
    queryFn: ({ signal }) => api<TenantHealthRow[]>('/platform/ops/health/tenants', { signal }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useTenantHealth(tenantId: string) {
  return useQuery({
    queryKey: [...keys.health, 'tenant', tenantId],
    queryFn: ({ signal }) => api<TenantHealth>(`/platform/ops/health/tenants/${tenantId}`, { signal }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
