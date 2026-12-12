import { SearchX } from 'lucide-react';
import { isPlatform, useAuth } from '../../lib/auth';
import { ButtonLink } from '../../ui/Button';

/** Any path the app doesn't know, inside the shell so navigation stays at hand. Styled like ui/EmptyState. */
export function NotFoundPage() {
  const { me } = useAuth();
  // Home sends the platform console to its tenants, so name the place the link really lands on.
  const home = isPlatform(me) ? 'Tenants' : 'Today';
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand">
        <SearchX className="size-6" />
      </span>
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="max-w-xs text-sm text-muted">This link is wrong, or the page has moved.</p>
      <ButtonLink to="/" variant="secondary" className="mt-2">Back to {home}</ButtonLink>
    </div>
  );
}
