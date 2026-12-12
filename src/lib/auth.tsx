import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiProblem, refreshSession, session, type TokenResponse } from './api';
import { clearDeviceDrafts } from './deviceDrafts';
import { loadReferenceData } from './reference';
import { applyTheme, type TenantTheme } from './theme';
import { queryClient } from '../app/queryClient';

export interface CurrentUser {
  id: string;
  partyId?: string;
  employeeCode?: string;
  fullName: string;
  email?: string;
  mobile?: string;
  status: string;
  mustChangePassword: boolean;
  hasPassword: boolean;
  lastLoginAt?: string;
  roles?: string[];
  managerId?: string;
}

export interface Me {
  user: CurrentUser;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  tenantType?: string;
  product: string;
  businessEntitySetupRequired: boolean;
  permissions: string[];
  /** IST hour (0-23) from which the dashboard defaults to Recap. */
  recapFromHour: number;
  /** Sees more than their own rows (a manager or admin): the Performance leaderboard shows. */
  teamScope?: boolean;
  /** Features the tenant's product offers, e.g. CUSTOM_ROLES; a feature also needs the permission. */
  capabilities: string[];
  features?: Record<string, boolean>;
  /** Optional tenant branding; falls back to brocore defaults when the API omits it. */
  theme?: TenantTheme;
}

/** `unavailable`: the session is valid but the start-up load failed (server error or offline); it is kept for a retry. */
type Status = 'loading' | 'signed-out' | 'signed-in' | 'unavailable';

interface AuthState {
  status: Status;
  /** Why the start-up load failed while `unavailable`. */
  loadError: unknown;
  me: Me | null;
  can: (permission: string) => boolean;
  hasCapability: (capability: string) => boolean;
  signIn: (token: TokenResponse) => Promise<void>;
  signOut: () => Promise<void>;
  reload: () => Promise<Me>;
  /** Tries the start-up load again after it failed. */
  retry: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [loadError, setLoadError] = useState<unknown>(null);
  const [me, setMe] = useState<Me | null>(null);
  const loadVersion = useRef(0);

  const loadMe = useCallback(async () => {
    const version = ++loadVersion.current;
    // Labels and rules must be in place before any signed-in page renders.
    const [next] = await Promise.all([api<Me>('/me'), loadReferenceData()]);
    // A focus refresh must not overwrite a later save refresh, or restore a signed-out session.
    if (version === loadVersion.current && session.hasToken()) {
      applyTheme(next.theme);
      setMe(next);
      setStatus('signed-in');
    }
    return next;
  }, []);

  const clear = useCallback(() => {
    loadVersion.current++;
    session.set(null);
    queryClient.clear();
    setMe(null);
    setStatus('signed-out');
  }, []);

  // Only an expired session signs out (a 401 already does, via session.onLost); a server error or a dropped
  // connection keeps the session and shows a retry, so a blip on page load doesn't log the user out.
  const start = useCallback(() => {
    setStatus('loading');
    loadMe().then(() => setLoadError(null)).catch((error: unknown) => {
      if (error instanceof ApiProblem && error.status === 401) {
        clear();
        return;
      }
      setLoadError(error);
      if (session.hasToken()) setStatus('unavailable');
    });
  }, [loadMe, clear]);

  useEffect(() => {
    session.onLost(clear);
    // No session at start-up means nothing user-specific is cached, so the cache stays: public pages (e.g. the
    // activation link) may already have their queries in flight, and wiping them would leave those pages loading.
    const signedOut = () => {
      session.set(null);
      setStatus('signed-out');
    };
    refreshSession()
      .then((ok) => (ok ? start() : signedOut()))
      .catch(signedOut);
  }, [start, clear]);

  useEffect(() => {
    if (status !== 'signed-in') return;
    const refresh = () => { void loadMe().catch(() => undefined); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [status, loadMe]);

  const value = useMemo<AuthState>(
    () => ({
      status,
      loadError,
      me,
      can: (permission) => me?.permissions.includes(permission) ?? false,
      hasCapability: (capability) => me?.capabilities?.includes(capability) ?? false,
      signIn: async (token) => {
        session.set(token);
        await loadMe();
      },
      signOut: async () => {
        await api('/auth/logout', { method: 'POST', body: {} }).catch(() => undefined);
        // Only a deliberate sign-out forgets unsaved proposal edits; an expired session keeps them (deviceDrafts.ts).
        clearDeviceDrafts();
        clear();
      },
      reload: loadMe,
      retry: start,
    }),
    [status, loadError, me, loadMe, clear, start],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** The signed-in user; only call below RequireAuth. */
export function useMe(): Me {
  const { me } = useAuth();
  if (!me) throw new Error('useMe called without a signed-in user');
  return me;
}

export const PERMS = {
  leadRead: 'lead:read',
  leadCreate: 'lead:create',
  leadUpdate: 'lead:update',
  partyUpdate: 'party:update',
  partyMerge: 'party:merge',
  userRead: 'user:read',
  userManage: 'user:manage',
  userImport: 'user:import',
  roleRead: 'role:read',
  roleManage: 'role:manage',
  accessAssign: 'access:assign',
  entityRead: 'entity:read',
  entityManage: 'entity:manage',
  leadConfigManage: 'lead-config:manage',
  tenantRead: 'tenant:read',
  tenantOnboard: 'tenant:onboard',
  tenantManage: 'tenant:manage',
  insurerManage: 'insurer:manage',
  lobManage: 'lob:manage',
  opsRead: 'ops:read',
  usageRead: 'usage:read',
  fieldRegistryRead: 'field-registry:read',
  productManage: 'product:manage',
  motorMasterSync: 'motor-master:sync',
  brandingManage: 'branding:manage',
  caseRead: 'case:read',
  caseCreate: 'case:create',
  caseSubmit: 'case:submit',
  caseUnderwrite: 'case:underwrite',
  caseBook: 'case:book',
  policyRead: 'policy:read',
  policyCorrect: 'policy:correct',
  paymentRecord: 'payment:record',
  documentUpload: 'document:upload',
  renewalWork: 'renewal:work',
  renewalAssign: 'renewal:assign',
  servicingRequest: 'servicing:request',
  servicingDecide: 'servicing:decide',
  claimRead: 'claim:read',
  claimReport: 'claim:report',
  claimHandle: 'claim:handle',
  claimAssign: 'claim:assign',
  claimManage: 'claim:manage',
  claimSensitive: 'claim:sensitive',
  endorsementRaise: 'endorsement:raise',
  endorsementAssign: 'endorsement:assign',
  endorsementReasons: 'endorsement:reasons',
  brokerageView: 'brokerage:view',
  brokerageEdit: 'brokerage:edit',
} as const;

/** The platform operator's own tenant: super admins run the console, not the agent app. */
export const isPlatform = (me: Me | null | undefined) => me?.product === 'PLATFORM';
