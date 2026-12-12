import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import type { Lob, Product, TenantStatus } from '../../../lib/enums';

export interface OcrUsage {
  readings: number;
  failed: number;
  pages: number;
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  /** Tokens read from the provider's prompt cache. */
  cachedTokens: number;
  /** Tokens written to the provider's prompt cache. */
  cacheWriteTokens: number;
  /** Readings with no token record at all; the token totals are a floor for them. */
  readingsWithoutTokens: number;
}

export interface MessageUsage { total: number; sent: number; failed: number }

/** One tenant's use in one calendar month (India time). */
export interface UsageMonth {
  /** `YYYY-MM`. */
  month: string;
  ocr: OcrUsage;
  emails: MessageUsage;
  sms: MessageUsage;
  storage: { filesAdded: number; bytesAdded: number };
  activity: {
    activeStaff: number;
    leads: number;
    proposals: number;
    policies: number;
    claims: number;
    endorsements: number;
  };
}

/** One tenant on the usage list; `unavailable` when its figures could not be read (then `usage` is absent and the totals are zero). */
export interface TenantUsageRow {
  tenantId: string;
  code: string;
  name: string;
  status: TenantStatus;
  product: Product;
  usage?: UsageMonth;
  /** Staff users with status ACTIVE now. */
  staffUsers: number;
  storageBytesTotal: number;
  unavailable: boolean;
}

export interface OcrBreakdown {
  lob?: Lob;
  model?: string;
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  cacheWriteTokens: number;
}

export interface TenantUsage {
  tenantId: string;
  code: string;
  name: string;
  status: TenantStatus;
  product: Product;
  staffUsers: number;
  storageFilesTotal: number;
  storageBytesTotal: number;
  /** Newest first. */
  months: UsageMonth[];
  /** OCR use of the newest month. */
  ocrBreakdown: OcrBreakdown[];
}

const keys = { usage: ['platform', 'usage'] as const };

/** Computed on demand on the server (every tenant), so it is not refetched on focus. */
export function useTenantUsageList(month: string) {
  return useQuery({
    queryKey: [...keys.usage, 'list', month],
    queryFn: ({ signal }) => api<TenantUsageRow[]>(`/platform/usage/tenants?month=${month}`, { signal }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useTenantUsage(tenantId: string, month: string, months: number) {
  return useQuery({
    queryKey: [...keys.usage, 'tenant', tenantId, month, months],
    queryFn: ({ signal }) => api<TenantUsage>(`/platform/usage/tenants/${tenantId}?month=${month}&months=${months}`, { signal }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}
