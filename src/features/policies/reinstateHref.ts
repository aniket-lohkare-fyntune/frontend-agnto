/** The policy sheet opened on the reinstatement form (`?do=reinstate`), keeping the list's search and filters. */
export function reinstateHref(policyId: string, search = ''): string {
  const p = new URLSearchParams(search);
  p.set('do', 'reinstate');
  return `/policies/${policyId}?${p.toString()}`;
}
