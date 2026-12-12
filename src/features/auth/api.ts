import { useQuery } from '@tanstack/react-query';
import { api, type TokenResponse } from '../../lib/api';
import { applyTheme, type TenantTheme } from '../../lib/theme';

export interface LoginOptions {
  tenantCode: string;
  tenantName: string;
  product: string;
  passwordLogin: boolean;
  otpLoginEmail: boolean;
  otpLoginSms: boolean;
  theme?: TenantTheme;
}

export function useLoginOptions() {
  return useQuery({
    queryKey: ['login-options'],
    queryFn: async () => {
      const options = await api<LoginOptions>('/auth/login-options', { publicTenant: true });
      applyTheme(options.theme);
      return options;
    },
    staleTime: Infinity,
    retry: false,
    // Several components watch this query; a failed one must not refetch each time one of them mounts — the login
    // page swaps its spinner for a layout that watches it too, which looped forever on an unknown tenant.
    retryOnMount: false,
  });
}

const STAFF = 'STAFF';

export const loginWithPassword = (identifier: string, password: string) =>
  api<TokenResponse>('/auth/login/password', { method: 'POST', publicTenant: true, body: { identifier, password, audience: STAFF } });

export const requestLoginOtp = (identifier: string) =>
  api<void>('/auth/otp/request', { method: 'POST', publicTenant: true, body: { identifier } });

export const verifyLoginOtp = (identifier: string, code: string) =>
  api<TokenResponse>('/auth/otp/verify', { method: 'POST', publicTenant: true, body: { identifier, code, audience: STAFF } });

export const requestPasswordReset = (identifier: string) =>
  api<void>('/auth/password/reset/request', { method: 'POST', publicTenant: true, body: { identifier } });

export const confirmPasswordReset = (identifier: string, code: string, newPassword: string) =>
  api<void>('/auth/password/reset/confirm', { method: 'POST', publicTenant: true, body: { identifier, code, newPassword } });

export const changePassword = (currentPassword: string, newPassword: string) =>
  api<TokenResponse>('/me/password', { method: 'POST', body: { currentPassword, newPassword } });

/* ---- tenant activation (public, token in the link) ---- */

export interface ActivationPreview {
  tenantCode: string;
  legalName: string;
  product: string;
  contactName?: string;
  maskedEmail?: string;
  maskedMobile?: string;
}

export function useActivationPreview(token: string) {
  return useQuery({
    queryKey: ['activation', token],
    queryFn: () => api<ActivationPreview>(`/public/tenant-activations/${encodeURIComponent(token)}`, { publicTenant: true }),
    retry: false,
    enabled: !!token,
  });
}

export const sendActivationCode = (token: string, channel: 'EMAIL' | 'SMS') =>
  api<{ expiresInSeconds: number }>(`/public/tenant-activations/${encodeURIComponent(token)}/otp`, { method: 'POST', publicTenant: true, body: { channel } });

export interface ActivateInput {
  fullName: string;
  password: string;
  otpChannel: 'EMAIL' | 'SMS';
  otp: string;
}

export const activateTenant = (token: string, body: ActivateInput) =>
  api<{ tenantCode: string; status: string }>(`/public/tenant-activations/${encodeURIComponent(token)}`, {
    method: 'POST',
    publicTenant: true,
    body,
  });

/** Shared client-side password rule; the server stays the source of truth. */
export const passwordRules = {
  required: 'Enter a password',
  minLength: { value: 8, message: 'Use at least 8 characters' },
  validate: (v: string) => (/[A-Za-z]/.test(v) && /\d/.test(v)) || 'Use both letters and numbers',
};
