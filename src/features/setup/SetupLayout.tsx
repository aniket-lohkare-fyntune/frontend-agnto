import { ArrowRight, Building2, Palette, Radio, ShieldCheck, UsersRound, Waypoints } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { PERMS, useAuth, useMe } from '../../lib/auth';
import { ButtonLink } from '../../ui/Button';
import { PageHeader } from '../../ui/PageHeader';
import { DirectoryGrid, DirectoryOutlet, DirectorySection } from '../../ui/Directory';
import { SetupRequired } from './BusinessEntitySetupGate';

/** `href` places a page outside /setup (Team keeps its own /users route). */
export const SETUP_PAGES: { to: string; href?: string; label: string; permission: string; icon: typeof Building2; description: string }[] = [
  { to: 'entities', label: 'Business entities', permission: PERMS.entityRead, icon: Building2, description: 'Record the agencies, POS and partners you sell through, and who appointed them.' },
  { to: 'roles', label: 'Roles & access', permission: PERMS.roleRead, icon: ShieldCheck, description: 'Manage what each role can do and the information it can see.' },
  { to: 'users', href: '/users', label: 'Team', permission: PERMS.userRead, icon: UsersRound, description: 'Invite colleagues, set who they report to and the roles they hold.' },
  { to: 'lead-sources', label: 'Lead sources', permission: PERMS.leadConfigManage, icon: Radio, description: 'Give enquiries a source, from referrals and walk-ins to your website.' },
  { to: 'outcomes', label: 'Outcomes', permission: PERMS.leadConfigManage, icon: Waypoints, description: 'Define the reasons and follow-ups agents record after a conversation.' },
  { to: 'branding', label: 'Branding', permission: PERMS.brandingManage, icon: Palette, description: 'Make your sign-in page and workspace recognisable with your logo.' },
];

export const useCanSetup = () => {
  const { can } = useAuth();
  return SETUP_PAGES.some((p) => can(p.permission));
};

/** Each destination owns its page header; the index is a directory, not a tab selection. */
export function SetupLayout() {
  const canSetup = useCanSetup();
  const me = useMe();
  if (!canSetup) return me.businessEntitySetupRequired ? <SetupRequired /> : <Navigate to="/" replace />;
  return <DirectoryOutlet />;
}

export function SetupDirectory() {
  const { can } = useAuth();
  const me = useMe();
  const required = me.businessEntitySetupRequired;
  const canCreate = can(PERMS.entityRead) && can(PERMS.entityManage);
  return (
    <>
      <PageHeader
        title="Setup"
        subtitle={required ? 'Start with your first business entity. The rest can follow when you’re ready.' : 'How your organisation sells, who can do what, and the choices agents see on leads'}
        actions={!required && <ButtonLink to="/" variant="secondary">Go to Today <ArrowRight className="size-4" aria-hidden /></ButtonLink>}
      />
      {required && !canCreate && <p className="mb-5 text-sm text-muted">Ask an administrator to add your first business entity before starting work.</p>}
      <DirectoryGrid items={SETUP_PAGES.filter((p) => can(p.permission)).map((p) => {
        const leading = p.to === 'entities';
        const first = leading && required && canCreate;
        return {
          ...p, to: first ? '/setup/entities/new' : p.href ?? `/setup/${p.to}`,
          label: first ? 'Create your first business entity' : p.label,
          featured: leading,
          eyebrow: leading ? (required ? 'Start here' : 'Your selling arrangements') : undefined,
          action: first ? 'Create business entity' : `Open ${p.label.toLowerCase()}`,
        };
      })} />
    </>
  );
}

/** Standalone setup pages share one visible title and parent link. */
export function SetupSection({ title, description, action, backTo = '/setup', backLabel = 'Back to setup', children }: { title: string; description: string; action?: ReactNode; backTo?: string; backLabel?: string; children: ReactNode }) {
  return <DirectorySection backTo={backTo} backLabel={backLabel} title={title} description={description} action={action}>{children}</DirectorySection>;
}
