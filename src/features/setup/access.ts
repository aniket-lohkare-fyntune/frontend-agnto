/** UI navigation policy only; backend permissions remain authoritative. */
export function setupAccess(me: { product: string; businessEntitySetupRequired: boolean; permissions: string[] }, pathname: string): 'allowed' | 'create' | 'waiting' {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (me.product === 'PLATFORM' || !me.businessEntitySetupRequired || path === '/me') return 'allowed';
  const canCreate = me.permissions.includes('entity:read') && me.permissions.includes('entity:manage');
  if (path === '/setup/entities/new' && !canCreate) return 'waiting';
  if (path === '/setup' || path.startsWith('/setup/')) return 'allowed';
  return canCreate ? 'create' : 'waiting';
}
