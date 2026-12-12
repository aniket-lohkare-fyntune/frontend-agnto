import { initials } from '../lib/format';

export function Avatar({ name, size = 'md', bordered = false }: { name?: string | null; size?: 'sm' | 'md' | 'lg'; bordered?: boolean }) {
  const s = { sm: 'size-9 text-sm', md: 'size-11 text-base', lg: 'size-14 text-lg' }[size];
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand-strong ${bordered ? 'border border-line' : ''} ${s}`}>
      {initials(name)}
    </span>
  );
}
