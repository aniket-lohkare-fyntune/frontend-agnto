import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';
import type { UserStatus } from '../../lib/enums';

export interface User {
  id: string;
  employeeCode?: string;
  fullName: string;
  email?: string;
  mobile?: string;
  status: UserStatus;
  employmentStatus?: 'ACTIVE' | 'EXITED';
  locked?: boolean;
  lastLoginAt?: string;
  createdAt: string;
  roles?: string[];
  managerId?: string;
  /** Only on create and resend: whether an invite email was queued. */
  invitationSent?: boolean;
}

export interface NewUser {
  employeeCode?: string;
  fullName: string;
  email?: string;
  mobile?: string;
  managerId?: string;
  roleCodes: string[];
}

export type UserProfileUpdate = Pick<NewUser, 'employeeCode' | 'fullName' | 'email' | 'mobile'>;

export interface UserImport {
  id: string;
  fileName: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  submittedAt: string;
  finishedAt?: string;
  failureReason?: string;
  message?: string;
  errors?: { row: number; message: string }[];
}

const keys = { users: ['users'] as const, imports: ['user-imports'] as const };

export function useUsers(status?: UserStatus, q?: string) {
  return useInfiniteQuery({
    queryKey: [...keys.users, status, q],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Page<User>>('/users', { query: { status, q, page: pageParam, size: 30 } }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });
}

export const searchUsers = (q: string) =>
  api<Page<User>>('/users', { query: { q, status: 'ACTIVE', size: 20 } }).then((p) => p.content.map((u) => ({ value: u.id, label: u.fullName })));

/** One user, e.g. to name someone's manager. */
export const useUser = (id?: string) => useQuery({ queryKey: [...keys.users, 'one', id], queryFn: () => api<User>(`/users/${id}`), enabled: !!id });

function useUserWrite<V>(call: (v: V) => Promise<User>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: call, onSuccess: () => qc.invalidateQueries({ queryKey: keys.users }) });
}

export const useCreateUser = () => useUserWrite((body: NewUser) => api<User>('/users', { method: 'POST', body }));
export const useUpdateUser = () => useUserWrite(({ id, ...body }: UserProfileUpdate & { id: string }) => api<User>(`/users/${id}`, { method: 'PATCH', body }));
export const useDeactivateUser = () => useUserWrite((id: string) => api<User>(`/users/${id}/deactivate`, { method: 'POST', body: {} }));
export const useReactivateUser = () => useUserWrite((id: string) => api<User>(`/users/${id}/reactivate`, { method: 'POST' }));
export const useUnlockUser = () => useUserWrite((id: string) => api<User>(`/users/${id}/unlock`, { method: 'POST' }));
export const useResendInvite = () => useUserWrite((id: string) => api<User>(`/users/${id}/resend-invite`, { method: 'POST' }));

export function useImports() {
  return useQuery({
    queryKey: keys.imports,
    queryFn: () => api<Page<UserImport>>('/users/imports', { query: { size: 20, sort: 'submittedAt,desc' } }).then((p) => p.content),
    // Keep polling while any import is still running.
    refetchInterval: (q) => (q.state.data?.some((i) => i.status === 'PENDING' || i.status === 'PROCESSING') ? 3000 : false),
  });
}

export function useUploadImport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return api<UserImport>('/users/imports', { method: 'POST', body: form });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.imports });
      qc.invalidateQueries({ queryKey: keys.users });
    },
  });
}
