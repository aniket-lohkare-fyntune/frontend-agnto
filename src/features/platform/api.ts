import { keepPreviousData, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';
import type { Address, AddressInput } from '../../lib/geo';
import { logoForm } from '../../ui/LogoPicker';
import type { BusinessEntity } from '../entities/api';
import type { BusinessType, InsurerCategory, Lob, LobGroup, MasterStatus, Product, TenantFeature, TenantStatus, TenantType } from '../../lib/enums';

export interface Tenant {
  id: string;
  code: string;
  legalName: string;
  type: TenantType;
  product: Product;
  status: TenantStatus;
  contactName?: string;
  contactEmail?: string;
  contactMobile?: string;
  /** Missing for tenants onboarded before addresses were recorded. */
  address?: Address;
  createdAt: string;
  logoUrl?: string;
}

export type Features = Partial<Record<TenantFeature, boolean>>;

export interface NewTenant {
  code: string;
  legalName: string;
  type: TenantType;
  product: 'BROCORE' | 'AGENTO';
  contactName: string;
  contactEmail: string;
  contactMobile?: string;
  address: AddressInput;
  features?: Features;
}

export interface Onboarding {
  tenantId: string;
  code: string;
  legalName: string;
  status: TenantStatus;
  invitationExpiresAt?: string;
  invitationSent: boolean;
  features: Features;
}

export interface Insurer {
  id: string;
  code: string;
  name: string;
  category: InsurerCategory;
  status: MasterStatus;
}

const keys = { tenants: ['platform', 'tenants'] as const, insurers: ['insurers'] as const };

export function useTenants(status?: TenantStatus, product?: Product, name?: string, type?: TenantType) {
  return useInfiniteQuery({
    queryKey: [...keys.tenants, 'list', status, product, name, type],
    // Returning to a filter starts from page zero rather than restoring a previously expanded list.
    gcTime: 0,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      api<Page<Tenant>>('/platform/tenants', { signal, query: { status, product, name, type, page: pageParam, size: 30, sort: 'createdAt,desc' } }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });
}

/** Counts use server totals for each status, including tenants beyond the loaded page. */
export function useTenantCounts(product?: Product, name?: string, type?: TenantType) {
  return useQueries({ queries: ([undefined, 'PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED'] as const).map(status => ({
    queryKey: [...keys.tenants, 'count', status, product, name, type],
    queryFn: ({ signal }: { signal: AbortSignal }) => api<Page<Tenant>>('/platform/tenants', {
      signal, query: { status, product, name, type, size: 1 },
    }),
    select: (page: Page<Tenant>) => page.totalElements,
  })) });
}

export const useTenantFeatures = (tenantId: string) =>
  useQuery({
    queryKey: [...keys.tenants, tenantId, 'features'],
    queryFn: () => api<{ features: Features }>(`/platform/tenants/${tenantId}/features`).then((r) => r.features),
  });

function useTenantWrite<V, R>(call: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: call, onSuccess: () => qc.invalidateQueries({ queryKey: keys.tenants }) });
}

export const useOnboardTenant = () => useTenantWrite((body: NewTenant) => api<Onboarding>('/platform/tenants', { method: 'POST', body }));
export const useTenantCodeAvailability = (code: string, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.tenants, 'code-availability', code],
    queryFn: ({ signal }) => api<{ available: boolean }>('/platform/tenants/code-availability', { signal, query: { code } }),
    enabled: enabled && !!code,
    retry: false,
  });
export const useResendInvitation = () =>
  useTenantWrite((id: string) => api<Onboarding>(`/platform/tenants/${id}/invitation`, { method: 'POST' }));
export const useSuspendTenant = () =>
  useTenantWrite(({ id, reason }: { id: string; reason: string }) => api<void>(`/platform/tenants/${id}/suspend`, { method: 'POST', body: { reason } }));
export const useReactivateTenant = () => useTenantWrite((id: string) => api<void>(`/platform/tenants/${id}/reactivate`, { method: 'POST' }));
export const useUpdateFeatures = () =>
  useTenantWrite(({ id, features }: { id: string; features: Features }) =>
    api<{ features: Features }>(`/platform/tenants/${id}/features`, { method: 'PUT', body: { features } }),
  );

export const useChangeTenantLogo = () =>
  useTenantWrite(({ id, file }: { id: string; file: File }) =>
    api<Tenant>(`/platform/tenants/${id}/logo`, { method: 'PUT', body: logoForm(file) }),
  );
export const useChangeTenantAddress = () =>
  useTenantWrite(({ id, address }: { id: string; address: AddressInput }) =>
    api<Tenant>(`/platform/tenants/${id}/address`, { method: 'PUT', body: address }),
  );

export const useRemoveTenantLogo = () => useTenantWrite((id: string) => api<Tenant>(`/platform/tenants/${id}/logo`, { method: 'DELETE' }));

/** A tenant's business entities, read-only: the only tenant data the platform sees. */
export function useTenantEntities(tenantId: string) {
  return useInfiniteQuery({
    queryKey: [...keys.tenants, tenantId, 'entities'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<Page<BusinessEntity>>(`/platform/tenants/${tenantId}/entities`, { query: { page: pageParam, size: 50 } }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });
}

/** The global insurer master; tenants read it when appointing agencies, POS and partners. */
export const useInsurers = (status?: MasterStatus) =>
  useQuery({
    queryKey: [...keys.insurers, status],
    queryFn: async () =>
      (await api<Insurer[]>('/insurance-companies', { query: { status } })).sort((a, b) =>
        a.name.localeCompare(b.name, 'en-IN', { sensitivity: 'base' }),
      ),
    staleTime: 5 * 60_000,
  });

function useInsurerWrite<V>(call: (v: V) => Promise<Insurer>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: call, onSuccess: () => qc.invalidateQueries({ queryKey: keys.insurers }) });
}

export const useCreateInsurer = () =>
  useInsurerWrite((body: { code: string; name: string; category: InsurerCategory }) =>
    api<Insurer>('/platform/insurance-companies', { method: 'POST', body }),
  );
export const useUpdateInsurer = () =>
  useInsurerWrite(({ id, ...body }: { id: string; name: string; status: MasterStatus }) =>
    api<Insurer>(`/platform/insurance-companies/${id}`, { method: 'PUT', body }),
  );

const insurerAliasesKey = (id: string) => ['platform', 'insurers', id, 'aliases'] as const;

export const useInsurerAliases = (id: string) =>
  useQuery({
    queryKey: insurerAliasesKey(id),
    queryFn: () => api<string[]>(`/platform/insurance-companies/${id}/aliases`),
  });

export function useSetInsurerAliases(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (names: string[]) => api<string[]>(`/platform/insurance-companies/${id}/aliases`, { method: 'PUT', body: { names } }),
    onSuccess: (names) => qc.setQueryData(insurerAliasesKey(id), names),
  });
}

/** One LOB of the platform catalogue (GET /platform/lobs), in group and sort order. */
export interface LobSetting {
  lob: Lob;
  group: LobGroup;
  label: string;
  sortOrder: number;
  enabled: boolean;
  casesEnabled: boolean;
  /** Claims can be reported and handled (the claims rollout switch). */
  claimsEnabled: boolean;
  /** Endorsements can be raised on issued policies of this LOB. */
  endorsementsEnabled: boolean;
  certificateMode: 'NONE' | 'MEMBER' | 'DECLARATION';
  insurerCategories: InsurerCategory[];
  businessTypes: BusinessType[];
  planTypes: { code: string; label: string; certificateMode?: string }[];
}

export type LobSwitches = Partial<Pick<LobSetting, 'enabled' | 'casesEnabled' | 'claimsEnabled' | 'endorsementsEnabled'>>;

const lobKey = ['platform', 'lobs'] as const;

export const useLobSettings = () => useQuery({ queryKey: lobKey, queryFn: () => api<LobSetting[]>('/platform/lobs') });

/** Flips a switch at once and puts it back if the server refuses. */
export function useSwitchLob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ lob, ...body }: LobSwitches & { lob: Lob }) => api<LobSetting>(`/platform/lobs/${lob}`, { method: 'PATCH', body }),
    onMutate: async ({ lob, ...change }) => {
      await qc.cancelQueries({ queryKey: lobKey });
      const before = qc.getQueryData<LobSetting[]>(lobKey);
      qc.setQueryData<LobSetting[]>(lobKey, (all) => all?.map((l) => (l.lob === lob ? { ...l, ...change } : l)));
      return { before };
    },
    onError: (_e, _v, context) => {
      if (context?.before) qc.setQueryData(lobKey, context.before);
    },
    onSuccess: (saved) => qc.setQueryData<LobSetting[]>(lobKey, (all) => all?.map((l) => (l.lob === saved.lob ? saved : l))),
  });
}

/** One IRDAI UIN filing of a product, sold from `effectiveOn` until the day before `withdrawnOn`. */
export interface ProductVersion {
  id: string;
  uin: string;
  effectiveOn: string;
  withdrawnOn?: string;
  current: boolean;
}

/** MERGED: folded into `mergedIntoId`; a hidden tombstone, listed only on request. */
export type InsuranceProductStatus = 'ACTIVE' | 'WITHDRAWN' | 'MERGED';

/** A variant of a product (e.g. PRUHealth Signature): shares the product's UIN versions and plan types. */
export interface ProductVariant {
  id: string;
  name: string;
  code?: string;
  sortOrder: number;
  status: InsuranceProductStatus;
}

/** An insurer product (GET /platform/insurance-products): one insurer, one LOB. */
export interface InsuranceProduct {
  id: string;
  insurerId: string;
  insurerName: string;
  insurerCategory: InsurerCategory;
  lob: Lob;
  name: string;
  code?: string;
  certificateUnderMaster: boolean;
  paymentBeforeSubmit: boolean;
  status: InsuranceProductStatus;
  /** The live product this one was merged into (status MERGED only). */
  mergedIntoId?: string;
  version: number;
  currentVersion?: ProductVersion;
  /** Latest effective first; platform view only. */
  versions?: ProductVersion[];
  planTypes: { code: string; label: string }[];
  /** By sort order then name; the platform view lists withdrawn ones too, the tenant view only active ones. */
  variants: ProductVariant[];
}

export interface ProductInput {
  name: string;
  code?: string;
  certificateUnderMaster: boolean;
  paymentBeforeSubmit: boolean;
}

export interface VariantInput {
  name: string;
  code?: string;
  sortOrder: number;
}

export interface VersionInput {
  uin: string;
  effectiveOn: string;
  withdrawnOn?: string;
}

const productKeys = {
  all: ['platform', 'insurance-products'] as const,
  ofInsurer: (insurerId: string) => [...productKeys.all, 'insurer', insurerId] as const,
  one: (id: string) => [...productKeys.all, 'one', id] as const,
};
const productsPath = '/platform/insurance-products';

/** Every product of one insurer (optionally one LOB), in LOB and name order; merged ones only on request. */
export const useInsurerProducts = (insurerId: string, opts: { lob?: Lob; includeMerged?: boolean; enabled?: boolean } = {}) =>
  useQuery({
    queryKey: [...productKeys.ofInsurer(insurerId), { lob: opts.lob, includeMerged: !!opts.includeMerged }],
    queryFn: () => api<InsuranceProduct[]>(productsPath, { query: { insurerId, lob: opts.lob, includeMerged: opts.includeMerged || undefined } }),
    enabled: opts.enabled ?? true,
  });

export const useInsuranceProduct = (id: string, enabled = true) =>
  useQuery({ queryKey: productKeys.one(id), queryFn: () => api<InsuranceProduct>(`${productsPath}/${id}`), enabled });

/** Every product write returns the whole product: store it and refresh the insurer's list. */
function useProductWrite<V>(call: (v: V) => Promise<InsuranceProduct>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: (saved) => {
      qc.setQueryData(productKeys.one(saved.id), saved);
      return qc.invalidateQueries({ queryKey: productKeys.ofInsurer(saved.insurerId) });
    },
  });
}

export const useCreateProduct = () =>
  useProductWrite((body: ProductInput & { insurerId: string; lob: Lob }) => api<InsuranceProduct>(productsPath, { method: 'POST', body }));
export const useUpdateProduct = () =>
  useProductWrite(({ id, ...body }: ProductInput & { id: string; version: number }) => api<InsuranceProduct>(`${productsPath}/${id}`, { method: 'PUT', body }));
export const useChangeProductStatus = () =>
  useProductWrite(({ id, status }: { id: string; status: InsuranceProductStatus }) =>
    api<InsuranceProduct>(`${productsPath}/${id}/${status === 'WITHDRAWN' ? 'withdraw' : 'reactivate'}`, { method: 'POST' }),
  );
export const useSaveVersion = () =>
  useProductWrite(({ productId, versionId, ...body }: VersionInput & { productId: string; versionId?: string }) =>
    versionId
      ? api<InsuranceProduct>(`${productsPath}/${productId}/versions/${versionId}`, { method: 'PUT', body })
      : api<InsuranceProduct>(`${productsPath}/${productId}/versions`, { method: 'POST', body }),
  );
export const useDeleteVersion = () =>
  useProductWrite(({ productId, versionId }: { productId: string; versionId: string }) =>
    api<InsuranceProduct>(`${productsPath}/${productId}/versions/${versionId}`, { method: 'DELETE' }),
  );
export const useSetPlanTypes = () =>
  useProductWrite(({ productId, planTypeCodes }: { productId: string; planTypeCodes: string[] }) =>
    api<InsuranceProduct>(`${productsPath}/${productId}/plan-types`, { method: 'PUT', body: { planTypeCodes } }),
  );
export const useSaveVariant = () =>
  useProductWrite(({ productId, variantId, ...body }: VariantInput & { productId: string; variantId?: string }) =>
    variantId
      ? api<InsuranceProduct>(`${productsPath}/${productId}/variants/${variantId}`, { method: 'PUT', body })
      : api<InsuranceProduct>(`${productsPath}/${productId}/variants`, { method: 'POST', body }),
  );
export const useChangeVariantStatus = () =>
  useProductWrite(({ productId, variantId, status }: { productId: string; variantId: string; status: InsuranceProductStatus }) =>
    api<InsuranceProduct>(`${productsPath}/${productId}/variants/${variantId}/${status === 'WITHDRAWN' ? 'withdraw' : 'reactivate'}`, {
      method: 'POST',
    }),
  );

/** How a cancellation refund may be worked out. */
export type RefundBasis = 'PRO_RATA' | 'SHORT_PERIOD' | 'FREE_LOOK' | 'INSURER_QUOTED' | 'NONE';
/** Whether cover continues while a premium is within grace (a label, never proof of cover). */
export type GraceCover = 'COVERED' | 'NOT_COVERED' | 'PER_POLICY';
export type ServicingRuleSource = 'PRODUCT' | 'LOB_DEFAULT' | 'NONE';

/** Renewal window, grace, free look and refund bases; a missing number means "not applicable". */
export interface ServicingRuleInput {
  renewalWindowDays?: number;
  graceDaysMonthly?: number;
  graceDaysOther?: number;
  graceCover: GraceCover;
  freeLookDays?: number;
  freeLookOnRenewal: boolean;
  reinstatementDays?: number;
  revivalMonths?: number;
  refundBases: RefundBasis[];
}

/** A resolved servicing rule and where it comes from. `version` belongs to that row (absent for NONE). */
export interface ServicingRule extends ServicingRuleInput {
  lob: Lob;
  productId?: string;
  source: ServicingRuleSource;
  version?: number;
  updatedAt?: string;
}

const ruleKeys = {
  lob: (lob: Lob) => ['platform', 'servicing-rule', 'lob', lob] as const,
  product: (id: string) => ['platform', 'servicing-rule', 'product', id] as const,
};

export const useLobServicingRule = (lob: Lob) =>
  useQuery({ queryKey: ruleKeys.lob(lob), queryFn: () => api<ServicingRule>(`/platform/lobs/${lob}/servicing-rule`) });

export function useSaveLobServicingRule(lob: Lob) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ServicingRuleInput & { version?: number }) => api<ServicingRule>(`/platform/lobs/${lob}/servicing-rule`, { method: 'PUT', body }),
    onSuccess: (saved) => {
      qc.setQueryData(ruleKeys.lob(lob), saved);
      // Products without an override show the LOB default.
      return qc.invalidateQueries({ queryKey: ['platform', 'servicing-rule', 'product'] });
    },
  });
}

export const useProductServicingRule = (productId: string, enabled = true) =>
  useQuery({ queryKey: ruleKeys.product(productId), queryFn: () => api<ServicingRule>(`${productsPath}/${productId}/servicing-rule`), enabled });

export function useSaveProductServicingRule(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ServicingRuleInput & { version?: number }) =>
      api<ServicingRule>(`${productsPath}/${productId}/servicing-rule`, { method: 'PUT', body }),
    onSuccess: (saved) => qc.setQueryData(ruleKeys.product(productId), saved),
  });
}

export function useRemoveProductServicingRule(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<ServicingRule>(`${productsPath}/${productId}/servicing-rule`, { method: 'DELETE' }),
    onSuccess: (saved) => qc.setQueryData(ruleKeys.product(productId), saved),
  });
}

/** A live product whose name or alias looks like a typed name (GET /platform/insurance-products/similar). */
export interface SimilarProduct {
  productId: string;
  name: string;
  status: InsuranceProductStatus;
  /** The name or alias that matched. */
  matchedText: string;
  /** The match is one of the product's aliases, not its name. */
  alias: boolean;
  /** Trigram similarity, 0 to 1. */
  score: number;
}

/** "Did you mean…?": up to 5 similar products, once the typed name has at least 3 characters. */
export const useSimilarProducts = (insurerId: string | undefined, lob: Lob | undefined, name: string) =>
  useQuery({
    queryKey: [...productKeys.all, 'similar', insurerId, lob, name],
    queryFn: ({ signal }) => api<SimilarProduct[]>(`${productsPath}/similar`, { signal, query: { insurerId, lob, name } }),
    enabled: !!insurerId && !!lob && name.trim().length >= 3,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

/** Another name a product is printed under. */
export interface ProductAlias {
  productId: string;
  name: string;
  nameKey: string;
  createdAt?: string;
}

const aliasKey = (id: string) => [...productKeys.all, 'aliases', id] as const;

/** An alias decides what "similar" products and queued names resolve to: both lists are stale after a change. */
const invalidateNameMatching = (qc: QueryClient) =>
  Promise.all([qc.invalidateQueries({ queryKey: [...productKeys.all, 'similar'] }), qc.invalidateQueries({ queryKey: ['platform', 'product-names'] })]);

export const useProductAliases = (productId: string, enabled = true) =>
  useQuery({ queryKey: aliasKey(productId), queryFn: () => api<ProductAlias[]>(`${productsPath}/${productId}/aliases`), enabled });

/** Add or remove an alias; both return every alias of the product. */
export function useAddProductAlias(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api<ProductAlias[]>(`${productsPath}/${productId}/aliases`, { method: 'POST', body: { name } }),
    onSuccess: (list) => {
      qc.setQueryData(aliasKey(productId), list);
      return invalidateNameMatching(qc);
    },
  });
}

export function useRemoveProductAlias(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api<ProductAlias[]>(`${productsPath}/${productId}/aliases`, { method: 'DELETE', query: { name } }),
    onSuccess: (list) => {
      qc.setQueryData(aliasKey(productId), list);
      return invalidateNameMatching(qc);
    },
  });
}

/** What a merge moved on the platform; tenant records follow in a background job. */
export interface ProductMergeResult {
  source: InsuranceProduct;
  target: InsuranceProduct;
  versionsMoved: number;
  variantsMapped: number;
  variantsCopied: number;
  planTypesAdded: number;
  aliasesAdded: number;
  /** KEPT_TARGET (the source's override was dropped), MOVED or NONE. */
  servicingRule: 'KEPT_TARGET' | 'MOVED' | 'NONE';
  seedIdentitiesRepointed: number;
  nameRequestsRepointed: number;
}

export function useMergeProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sourceId, targetId }: { sourceId: string; targetId: string }) =>
      api<ProductMergeResult>(`${productsPath}/${sourceId}/merge`, { method: 'POST', body: { targetId } }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: productKeys.all }), qc.invalidateQueries({ queryKey: nameKeys.all })]),
  });
}

export type ProductNameStatus = 'OPEN' | 'LINKED' | 'CREATED' | 'DISMISSED';

/** A product name tenants typed that matched no catalogue product: one row per insurer, LOB and name key. */
export interface ProductNameRequest {
  id: string;
  insurerId: string;
  insurerName: string;
  lob: Lob;
  /** As first seen. */
  name: string;
  nameKey: string;
  /** The last printed UIN seen beside the name. */
  sampleUin?: string;
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
  status: ProductNameStatus;
  /** LINKED or CREATED: the product it now resolves to. */
  resolvedProductId?: string;
  resolvedProductName?: string;
  resolvedAt?: string;
}

const nameKeys = { all: ['platform', 'product-names'] as const };
const namesPath = '/platform/insurance-product-names';

export interface ProductNameFilters {
  status?: ProductNameStatus;
  insurerId?: string;
  lob?: Lob;
}

/** The review queue, most seen first; pages are loaded as asked ("Show more"). */
export function useProductNameRequests(filters: ProductNameFilters) {
  return useInfiniteQuery({
    queryKey: [...nameKeys.all, 'list', filters],
    gcTime: 0,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api<Page<ProductNameRequest>>(namesPath, { signal, query: { ...filters, page: pageParam, size: 25 } }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });
}

/** Open names, for the badge on the tab. */
export const useOpenProductNameCount = (enabled = true) =>
  useQuery({
    enabled,
    queryKey: [...nameKeys.all, 'open-count'],
    queryFn: () => api<Page<ProductNameRequest>>(namesPath, { query: { status: 'OPEN', size: 1 } }).then((p) => p.totalElements),
  });

function useNameWrite<V>(call: (v: V) => Promise<ProductNameRequest>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    // Linking or creating changes the catalogue as well.
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: nameKeys.all }), qc.invalidateQueries({ queryKey: productKeys.all })]),
  });
}

export const useLinkProductName = () =>
  useNameWrite(({ id, productId }: { id: string; productId: string }) => api<ProductNameRequest>(`${namesPath}/${id}/link`, { method: 'POST', body: { productId } }));
export const useCreateProductFromName = () =>
  useNameWrite(({ id, name, planTypeCodes }: { id: string; name?: string; planTypeCodes?: string[] }) =>
    api<ProductNameRequest>(`${namesPath}/${id}/create`, { method: 'POST', body: { name, planTypeCodes } }),
  );
export const useDismissProductName = () => useNameWrite((id: string) => api<ProductNameRequest>(`${namesPath}/${id}/dismiss`, { method: 'POST' }));
export const useReopenProductName = () => useNameWrite((id: string) => api<ProductNameRequest>(`${namesPath}/${id}/reopen`, { method: 'POST' }));

export const useProductNameRequest = (id: string) =>
  useQuery({ queryKey: [...nameKeys.all, 'one', id], queryFn: () => api<ProductNameRequest>(`${namesPath}/${id}`) });
