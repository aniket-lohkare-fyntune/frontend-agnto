/** Only a single DNS label directly under the base domain identifies a tenant. */
export function tenantFromHost(hostname: string, baseDomain: string): string | undefined {
  const suffix = `.${baseDomain.toLowerCase()}`;
  const host = hostname.toLowerCase();
  if (!host.endsWith(suffix)) return undefined;
  const code = host.slice(0, -suffix.length);
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(code) ? code : undefined;
}

/** The tenant's sign-in page: in-app when already on its host, else on `<code>.<baseDomain>` (same scheme and port). */
export function tenantSignInUrl(code: string, here: URL, baseDomain: string): string {
  if (tenantFromHost(here.hostname, baseDomain) === code.toLowerCase()) return '/login';
  return `${here.protocol}//${code.toLowerCase()}.${baseDomain.toLowerCase()}${here.port ? `:${here.port}` : ''}/login`;
}
