import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, type Page } from '../../../../lib/api';
import type { Lob } from '../../../../lib/enums';

/** Background work across tenants, read-only (ops:read). */
const BASE = '/platform/ops/background';
const keys = { all: ['platform', 'ops', 'background'] as const };

export type OpsPeriod = 'DAY' | 'WEEK' | 'MONTH';
export const PERIOD_LABEL: Record<OpsPeriod, string> = { DAY: '24 hours', WEEK: '7 days', MONTH: '30 days' };

/* ---- notifications ---- */

export type Channel = 'EMAIL' | 'SMS';
export type NotificationStatus = 'QUEUED' | 'SENDING' | 'SENT' | 'FAILED';
export type NotificationView = 'FAILED' | 'STUCK' | 'RETRYING';

export interface NotificationCounts { queued: number; sending: number; sent: number; failed: number; total: number }

export interface NotificationSummary {
  period: OpsPeriod;
  since: string;
  totals: NotificationCounts;
  stuck: number;
  retrying: number;
  stuckAfterMinutes: number;
  tenants: { tenantId?: string; tenantCode?: string; tenantName?: string; channel: Channel; counts: NotificationCounts }[];
}

export interface OpsNotification {
  id: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  channel: Channel;
  template: string;
  /** Masked by the server. */
  recipient: string;
  status: NotificationStatus;
  attempts: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  sentAt?: string;
  nextAttemptAt?: string;
}

export function useNotificationSummary(period: OpsPeriod) {
  return useQuery({
    queryKey: [...keys.all, 'notifications', 'summary', period],
    queryFn: ({ signal }) => api<NotificationSummary>(`${BASE}/notifications/summary`, { signal, query: { period } }),
    placeholderData: keepPreviousData,
  });
}

export function useNotifications(view: NotificationView, period: OpsPeriod, tenantId?: string, channel?: Channel) {
  return useInfiniteQuery({
    queryKey: [...keys.all, 'notifications', view, period, tenantId, channel],
    gcTime: 0,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api<Page<OpsNotification>>(`${BASE}/notifications`, {
      signal, query: { view, period, tenantId, channel, page: pageParam, size: 20 },
    }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });
}

/* ---- OCR readings ---- */

export type ExtractionStatus = 'QUEUED' | 'RUNNING' | 'EXTRACTED' | 'NEEDS_REVIEW' | 'APPLIED' | 'DISCARDED' | 'FAILED';
export type ExtractionView = 'ALL' | 'FAILED' | 'ISSUES';

export interface ExtractionCounts { total: number; succeeded: number; failed: number; withIssues: number; inProgress: number; discarded: number }

export interface ExtractionSummary {
  period: OpsPeriod;
  since: string;
  totals: ExtractionCounts;
  /** A missing insurer is the "not matched" row. */
  insurers: { insurer?: string; counts: ExtractionCounts }[];
  /** A missing LOB is the "not detected" row. */
  lobs: { lob?: Lob; counts: ExtractionCounts }[];
}

export interface ExtractionRow {
  id: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  lob?: Lob;
  status: ExtractionStatus;
  insurer?: string;
  errorCode?: string;
  attempts: number;
  warningCount: number;
  issueCount: number;
  requestedAt: string;
  finishedAt?: string;
}

export type FieldDiff = 'SAME' | 'CHANGED' | 'DROPPED' | 'ADDED' | 'EMPTY';

export interface ExtractionField {
  path: string;
  firstRead?: unknown;
  read?: unknown;
  stored?: unknown;
  diff: FieldDiff;
  issues: string[];
}

export interface ExtractionIssue { path?: string; code?: string; page?: number }
export interface ExtractionWarning { code?: string; message?: string }

export interface ExtractionDetail {
  summary: ExtractionRow;
  purpose: string;
  promptVersion?: string;
  schemaHash?: string;
  rawResult: Record<string, unknown>;
  result: Record<string, unknown>;
  warnings: ExtractionWarning[];
  initialIssues: ExtractionIssue[];
  remainingIssues: ExtractionIssue[];
  fields: ExtractionField[];
}

export function useExtractionSummary(period: OpsPeriod) {
  return useQuery({
    queryKey: [...keys.all, 'extractions', 'summary', period],
    queryFn: ({ signal }) => api<ExtractionSummary>(`${BASE}/extractions/summary`, { signal, query: { period } }),
    placeholderData: keepPreviousData,
  });
}

/** Readings are merged from every tenant, so the list grows by a larger limit rather than by pages. */
export function useExtractions(view: ExtractionView, period: OpsPeriod, limit: number, lob?: Lob, insurer?: string) {
  return useQuery({
    queryKey: [...keys.all, 'extractions', view, period, limit, lob, insurer],
    queryFn: ({ signal }) => api<{ items: ExtractionRow[]; hasMore: boolean }>(`${BASE}/extractions`, {
      signal, query: { view, period, limit, lob, insurer },
    }),
    placeholderData: keepPreviousData,
  });
}

/** Each fetch is audited on the server, so it is never refetched in the background. */
export function useExtractionDetail(tenantId: string, id: string) {
  return useQuery({
    queryKey: [...keys.all, 'extraction', tenantId, id],
    queryFn: ({ signal }) => api<ExtractionDetail>(`${BASE}/tenants/${tenantId}/extractions/${id}`, { signal }),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/* ---- jobs ---- */

export interface JobSummary {
  scheduled: number;
  enqueued: number;
  processing: number;
  failed: number;
  succeeded: number;
  allTimeSucceeded: number;
  deleted: number;
  recurringJobs: number;
  backgroundJobServers: number;
  dashboardUrl?: string;
}

export interface FailedJob {
  id: string;
  name: string;
  signature: string;
  recurringJobId?: string;
  labels?: string[];
  createdAt: string;
  failedAt: string;
  failures: number;
  exceptionType?: string;
  exceptionMessage?: string;
  stackTrace?: string;
}

export function useJobSummary() {
  return useQuery({
    queryKey: [...keys.all, 'jobs', 'summary'],
    queryFn: ({ signal }) => api<JobSummary>(`${BASE}/jobs/summary`, { signal }),
  });
}

export function useFailedJobs(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...keys.all, 'jobs', 'failed'],
    enabled,
    gcTime: 0,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api<Page<FailedJob>>(`${BASE}/jobs/failed`, { signal, query: { page: pageParam, size: 20 } }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });
}

/* ---- masters ---- */

export type Freshness = 'FRESH' | 'STALE' | 'NEVER_SYNCED' | 'FAILING';

export interface MasterRow {
  code: string;
  name: string;
  source: string;
  activeRows: number;
  lastSuccessAt?: string;
  lastAttemptAt?: string;
  lastAttemptStatus?: string;
  lastError?: string;
  freshness: Freshness;
}

export interface Masters {
  nightlyEnabled: boolean;
  staleAfterDays: number;
  lastRun?: { id: string; status: string; trigger: string; submittedAt: string; finishedAt?: string; failureReason?: string };
  masters: MasterRow[];
}

export function useMasters() {
  return useQuery({
    queryKey: [...keys.all, 'masters'],
    queryFn: ({ signal }) => api<Masters>(`${BASE}/masters`, { signal }),
  });
}
