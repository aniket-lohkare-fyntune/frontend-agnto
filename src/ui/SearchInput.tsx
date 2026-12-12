import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { TextInput } from './TextInput';

/** Remote list search: transient text, composition-safe debounce and immediate clear/Enter. */
export function SearchInput({ value, onChange, onSearch, label, placeholder, clearLabel }: {
  value: string; onChange: (value: string) => void; onSearch: (value: string) => void;
  label: string; placeholder: string; clearLabel: string;
}) {
  const [composing, setComposing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!composing) timer.current = setTimeout(() => onSearch(value.trim()), value ? 300 : 0);
    return () => clearTimeout(timer.current);
  }, [value, composing, onSearch]);
  return <div className="relative min-w-0 flex-1">
    <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
    <TextInput ref={input} type="search" aria-label={label} value={value} placeholder={placeholder} className="pr-11 pl-9 [&::-webkit-search-cancel-button]:appearance-none"
      onChange={e => onChange(e.target.value)} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
      onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !composing) { e.preventDefault(); clearTimeout(timer.current); onSearch(value.trim()); } }} />
    {value && <button type="button" aria-label={clearLabel} className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-muted hover:bg-rail hover:text-ink"
      onClick={() => { clearTimeout(timer.current); onChange(''); onSearch(''); input.current?.focus(); }}><X aria-hidden className="size-4" /></button>}
  </div>;
}
