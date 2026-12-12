import type { ReactNode } from 'react';
import { TrendingUp } from 'lucide-react';
import { Link } from 'react-router';
import { PERMS, useAuth } from '../../lib/auth';

/** From the day's numbers to the longer view; hidden from users who can see none of its sections. */
export function PerformanceLink({ children }: { children?: ReactNode }) {
  const { can } = useAuth();
  if (!can(PERMS.policyRead) && !can(PERMS.leadRead) && !can(PERMS.renewalWork)) return null;
  return (
    <Link to="/performance" className="inline-flex items-center gap-1 self-end text-sm font-medium text-brand hover:underline">
      <TrendingUp aria-hidden className="size-4" /> {children ?? <>See performance →</>}
    </Link>
  );
}
