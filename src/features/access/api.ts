import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FieldValues, UseFormSetError } from 'react-hook-form';
import { api, ApiProblem, problemMessage } from '../../lib/api';
import { applyProblem } from '../../lib/problem';

export type DataScope = 'SELF' | 'SUBORDINATES' | 'TENANT';

export interface Permission {
  code: string;
  module: string;
  description: string;
}

export interface Role {
  id: string;
  code: string;
  name: string;
  description?: string;
  dataScope: DataScope;
  /** Provisioned with the tenant; only administrator built-ins are read-only. */
  system: boolean;
  permissions: string[];
  inheritsRoles: string[];
}

export interface RoleInput {
  code: string;
  name: string;
  description?: string;
  dataScope: DataScope;
  permissions: string[];
  inheritsRoles: string[];
}

const keys = { roles: ['roles'] as const, assignable: ['roles', 'assignable'] as const, users: ['users'] as const };
const longLived = { staleTime: 10 * 60_000, retry: false };

/** The whole permission catalogue (needs role:read). */
export const usePermissions = () => useQuery({ queryKey: ['permissions'], queryFn: () => api<Permission[]>('/permissions'), ...longLived });

/** The permissions the caller holds and so may put in a role (needs role:manage). */
export const useGrantablePermissions = (enabled = true) =>
  useQuery({ queryKey: ['permissions', 'grantable'], queryFn: () => api<Permission[]>('/permissions/grantable'), enabled, ...longLived });

/** Every role in the tenant (needs role:read). */
export const useRoles = () => useQuery({ queryKey: keys.roles, queryFn: () => api<Role[]>('/roles'), ...longLived });

/** The roles the caller may give to someone else: none wider than their own access. */
export const useAssignableRoles = () => useQuery({ queryKey: keys.assignable, queryFn: () => api<Role[]>('/roles/assignable'), ...longLived });

/** Role codes as their display names, falling back to the code when roles can't be read. */
export function useRoleNames() {
  const { data } = useRoles();
  return (codes?: string[]) => (codes ?? []).map((c) => data?.find((r) => r.code === c)?.name ?? c).join(', ');
}

/** The roles a role inherits, directly or through other roles; the role itself is not included. */
export function inheritedClosure(role: Pick<Role, 'code' | 'inheritsRoles'>, all: Role[]): Role[] {
  const byCode = new Map(all.map((r) => [r.code, r]));
  const seen = new Map<string, Role>();
  const walk = (codes: string[]) => {
    for (const c of codes) {
      const r = byCode.get(c);
      if (!r || seen.has(c) || c === role.code) continue;
      seen.set(c, r);
      walk(r.inheritsRoles);
    }
  };
  walk(role.inheritsRoles);
  return [...seen.values()];
}

function useAccessWrite<V, R>(call: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: () => {
      // The assignable list hangs off the same key, so this refreshes both.
      qc.invalidateQueries({ queryKey: keys.roles });
      qc.invalidateQueries({ queryKey: keys.users });
    },
  });
}

export const useCreateRole = () => useAccessWrite((body: RoleInput) => api<Role>('/roles', { method: 'POST', body }));
export const useUpdateRole = (id: string) => useAccessWrite((body: RoleInput) => api<Role>(`/roles/${id}`, { method: 'PUT', body }));
export const useDeleteRole = () => useAccessWrite((id: string) => api<void>(`/roles/${id}`, { method: 'DELETE' }));

export interface RoleImpact {
  affectedUsers: number;
  inheritingRoles: string[];
}

export const getRoleImpact = (id: string) => api<RoleImpact>(`/roles/${id}/impact`);

export const isProtectedRole = (role: Role) => role.system && ['TENANT_ADMIN', 'SUPER_ADMIN'].includes(role.code);

export const useReplaceUserRoles = (userId: string) =>
  useAccessWrite((roleCodes: string[]) => api<void>(`/users/${userId}/roles`, { method: 'PUT', body: { roleCodes } }));
export const useChangeManager = (userId: string) =>
  useAccessWrite((managerId: string | null) => api<void>(`/users/${userId}/manager`, { method: 'PUT', body: { managerId } }));

/** Access rule failures (ACCESS_EXCEEDS_YOURS, ROLE_IN_USE, ROLE_CODE_TAKEN, ...) explain themselves; show their message. */
const isAccessRule = (e: unknown): e is ApiProblem => e instanceof ApiProblem && !!e.code && !e.errors.length && e.status < 500;

export const accessMessage = (e: unknown) => (isAccessRule(e) ? e.message : problemMessage(e));

export const accessFailed = <T extends FieldValues>(e: unknown, setError: UseFormSetError<T>) => (isAccessRule(e) ? e.message : applyProblem(e, setError));
