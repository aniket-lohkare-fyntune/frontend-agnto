/** Thin fetch wrapper: bearer token, tenant header, one silent refresh on 401, ProblemDetail errors. */
import { withRef } from './requestRef';
import { tenantFromHost } from './tenant';

export interface FieldProblem {
  field: string;
  message: string;
}

export class ApiProblem extends Error {
  readonly status: number;
  readonly code?: string;
  readonly errors: FieldProblem[];
  /** The request reference support looks the failure up by (problem `ref`, else the `X-Request-Ref` header). */
  readonly ref?: string;
  /** The whole problem body: extra properties such as `suggestedPolicyId` ride on it. */
  readonly body: Record<string, unknown>;

  constructor(status: number, body: { title?: string; detail?: string; code?: string; errors?: FieldProblem[]; ref?: string; [extra: string]: unknown } = {}, headerRef?: string | null) {
    super(body.detail || body.title || `Request failed (${status})`);
    this.status = status;
    this.code = body.code;
    this.errors = body.errors ?? [];
    this.ref = body.ref ?? headerRef ?? undefined;
    this.body = body;
  }

  get isConflict() {
    return this.status === 409;
  }
}

export interface TokenResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  refreshToken?: string;
  userId: string;
  tenantId: string;
  passwordChangeRequired: boolean;
}

export interface Page<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

type Query = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

interface RequestOptions {
  responseType?: 'text';
  signal?: AbortSignal;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Query;
  headers?: Record<string, string>;
  /** Public endpoints carry the tenant code instead of a token. */
  publicTenant?: boolean;
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionLost: () => void = () => {};

export const session = {
  set(token: TokenResponse | null) {
    accessToken = token?.accessToken ?? null;
  },
  hasToken: () => accessToken !== null,
  onLost(handler: () => void) {
    onSessionLost = handler;
  },
};

/**
 * The UAT build uses its fixed base domain. Localhost keeps the development env fallback.
 */
export function tenantCode(): string | undefined {
  const hostname = window.location.hostname;
  const baseDomain = import.meta.env.VITE_BASE_DOMAIN ?? 'localhost';
  const tenant = tenantFromHost(hostname, baseDomain);
  return tenant ?? (import.meta.env.DEV ? import.meta.env.VITE_TENANT_CODE || undefined : undefined);
}

/**
 * Exchanges the HttpOnly refresh cookie for a new access token. Concurrent callers in this tab share one
 * request, and a cross-tab lock stops two tabs presenting the same rotating cookie (which the server treats as reuse).
 */
export function refreshSession(): Promise<boolean> {
  const call = () =>
    fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) return false;
        session.set((await res.json()) as TokenResponse);
        return true;
      })
      .catch(() => false);

  refreshing ??= (navigator.locks ? navigator.locks.request('brocore-refresh', call) : call()).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** The bearer header for requests that can't go through `api`, e.g. an XHR upload that reports progress. */
export function authHeaders(): Record<string, string> {
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await send(path, options);
  if (res.status === 401 && !options.publicTenant && (await refreshSession())) {
    return parse<T>(await send(path, options), options.responseType);
  }
  if (res.status === 401 && !options.publicTenant) {
    session.set(null);
    onSessionLost();
  }
  return parse<T>(res, options.responseType);
}

function send(path: string, { method = 'GET', body, query, headers = {}, publicTenant, signal, responseType }: RequestOptions) {
  const h: Record<string, string> = { Accept: responseType === 'text' ? 'text/csv' : 'application/json', ...headers };
  if (accessToken && !publicTenant) h.Authorization = `Bearer ${accessToken}`;
  const tenant = tenantCode();
  if (publicTenant && tenant) h['X-Tenant-Code'] = tenant;

  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return fetch(`/api/v1${path}${toSearch(query)}`, { method, headers: h, body: payload, credentials: 'include', signal });
}

async function parse<T>(res: Response, responseType?: 'text'): Promise<T> {
  if (res.status === 204) return undefined as T;
  if (res.ok && responseType === 'text') return await res.text() as T;
  const isJson = res.headers.get('content-type')?.includes('json');
  const data = isJson ? await res.json() : undefined;
  if (!res.ok) throw new ApiProblem(res.status, data, res.headers.get('X-Request-Ref'));
  return data as T;
}

function toSearch(query?: Query): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) value.forEach((v) => params.append(key, String(v)));
    else params.append(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

/**
 * Turns any thrown value into a sentence fit for a toast or form banner. A failure the user cannot fix by correcting a
 * field ends with its request reference ("… Ref 7F3K-21QX") to quote to support.
 */
export function problemMessage(error: unknown): string {
  if (error instanceof ApiProblem) return withRef(problemText(error), showsRef(error) ? error.ref : undefined);
  if (error instanceof TypeError) return "Can't reach the server. Check your connection and try again.";
  return 'Something went wrong. Try again.';
}

/** Validation (field errors) and signed-out failures are the user's to fix; everything else gets a ref. */
function showsRef(error: ApiProblem): boolean {
  return error.status !== 401 && error.code !== 'VALIDATION_FAILED' && error.errors.length === 0;
}

function problemText(error: ApiProblem): string {
  // Other 409s and 403s (a code already in use, a suspended organisation, ...) carry their own explanation.
  if (error.code === 'CONCURRENT_MODIFICATION') return 'This record changed while you were editing. The latest version is loaded — check it and try again.';
  if (error.status === 403 && (!error.code || error.code === 'FORBIDDEN')) return "You don't have permission to do this.";
  // A 5xx with its own code (e.g. EXTRACTION_UNAVAILABLE) explains itself; an unexpected one or a gateway page does not.
  if (error.status >= 500 && (!error.code || error.code === 'INTERNAL_ERROR')) return 'Something went wrong. Try again.';
  return error.message;
}

