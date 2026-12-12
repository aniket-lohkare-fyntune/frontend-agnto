import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api, type Page } from '../../lib/api';
import type { PartyType } from '../../lib/enums';
import type { PartySummary } from '../leads/types';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { OptionSelect, type OptionValue } from '../../ui/OptionSelect';
import { TextInput } from '../../ui/TextInput';

/** PII searches remain transient component state; composition never dispatches a partial query. */
export function CustomerSearch({ onSearch }: { onSearch: (q: string) => void }) {
  const [value, setValue] = useState('');
  const [composing, setComposing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!composing) { const timer = setTimeout(() => onSearch(value.trim()), value ? 300 : 0); return () => clearTimeout(timer); } }, [value, composing, onSearch]);
  return <Field label="Search customers" htmlFor="customer-search"><div className="relative">
    <TextInput id="customer-search" ref={input} value={value} maxLength={100} placeholder="Name, mobile or email" className="pr-12" onChange={e => setValue(e.target.value)} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} />
    {value && <Button variant="ghost" aria-label="Clear customer search" className="absolute inset-y-0 right-0" onClick={() => { setValue(''); onSearch(''); input.current?.focus(); }}><X className="size-4" /></Button>}
  </div></Field>;
}

/** Name plus what tells same-name people apart: mobile, else a masked email. */
function customerLabel(p: PartySummary) {
  const email = p.email?.includes('@') && !p.email.includes('*') ? p.email.replace(/^(.).*(@.*)$/, '$1***$2') : p.email;
  const hint = p.mobile || email;
  return hint ? `${p.displayName} · ${hint}` : p.displayName;
}

export function CustomerPicker({ id, label, value, onChange, type, exclude, familyOf, customersOnly }: { id: string; label: string; value?: OptionValue | null; onChange: (value: OptionValue | null) => void; type?: PartyType; exclude?: string; familyOf?: string; customersOnly?: boolean }) {
  return <Field label={label} htmlFor={id}><OptionSelect id={id} source={`customer-picker:${type}:${exclude}:${familyOf}:${!!customersOnly}`} clearable value={value} onChange={onChange}
    fetchOptions={async q => {
      if (!q.trim() && familyOf) {
        const branch = await api<import('./api').FamilyBranch>(`/customers/${familyOf}/family`);
        return { items: branch.nodes.filter(n => n.canOpen && n.customer.id !== exclude && (!type || n.customer.type === type)).map(n => ({ value: n.customer.id, label: n.customer.displayName })), freeTextAllowed: false };
      }
      // customersOnly: the Customers directory (proposers/insured of issued policies), not every visible party.
      const found = await api<Page<PartySummary>>(customersOnly ? '/customers' : '/parties/search', { query: { q, type, size: 25 } });
      return { items: found.content.filter(p => p.id !== exclude).map(p => ({ value: p.id, label: customersOnly ? customerLabel(p) : `${p.displayName}${p.mobile ? ` · ${p.mobile}` : ''}` })), freeTextAllowed: false };
    }} placeholder={familyOf ? 'Choose family or search customers' : 'Search customers'} /></Field>;
}

export function PageControls({ page, totalPages, totalElements, onChange }: { page: number; totalPages: number; totalElements: number; onChange: (page: number) => void }) {
  return <nav aria-label="Pagination" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
    <span role="status">{totalElements} result{totalElements === 1 ? '' : 's'}{totalPages > 0 && ` · Page ${page + 1} of ${totalPages}`}</span>
    <span className="flex gap-2"><Button variant="secondary" disabled={page === 0} onClick={() => onChange(page - 1)}>Previous</Button><Button variant="secondary" disabled={page + 1 >= totalPages} onClick={() => onChange(page + 1)}>Next</Button></span>
  </nav>;
}
