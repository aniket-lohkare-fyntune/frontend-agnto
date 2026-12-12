import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import {
  Activity, BellRing, Building2, CalendarCheck, ChevronDown, ChevronsLeft, ChevronsRight, CirclePlus, Contact, Database, Ellipsis, FilePenLine, FileStack, FileX2,
  FileWarning, Gauge, Landmark, Layers, ListChecks, ListTodo, LogOut, Plus, Repeat, Settings2, ShieldCheck, TrendingUp, UserRound, type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router';
import { isPlatform, PERMS, useAuth } from '../lib/auth';
import { useCase } from '../features/cases/api';
import { useCanSetup } from '../features/setup/SetupLayout';
import { BusinessEntitySetupGate } from '../features/setup/BusinessEntitySetupGate';
import { useBranding } from '../features/branding/api';
import { initials } from '../lib/format';
import { anyClaimsLob } from '../features/claims/api';
import { Avatar } from '../ui/Avatar';
import { SidebarInsetContext } from '../ui/SidebarInsetContext';

type Group = 'sell' | 'book' | 'service' | 'admin';
const GROUP_LABEL: Record<Group, string> = { sell: 'Sell', book: 'Customers & policies', service: 'Service', admin: 'Admin' };

interface NavItem {
  to: string;
  label: string;
  /** Under the icon on the rail and phone tabs, where the label is too long. */
  shortLabel?: string;
  icon: LucideIcon;
  permission?: string;
  /** Shown when the user holds any of these (instead of `permission`). */
  anyOf?: string[];
  end?: boolean;
  group?: Group;
  /** Phone tab order (lowest first); the first three that the user can open are tabs, the rest go under More. */
  phone?: number;
}

/**
 * Destinations only. Creating things lives in the "Create new" menu, Me in the account menu, Team under Setup:
 * new sections (renewals, claims) join a group instead of lengthening one flat list.
 */
const NAV: NavItem[] = [
  { to: '/', label: 'Today', icon: CalendarCheck, end: true, phone: 1 },
  { to: '/performance', label: 'Performance', icon: TrendingUp, anyOf: [PERMS.policyRead, PERMS.leadRead, PERMS.renewalWork], phone: 6 },
  { to: '/leads', label: 'Leads', icon: ListTodo, permission: PERMS.leadRead, group: 'sell', phone: 2 },
  { to: '/proposals', label: 'Proposals', icon: FileStack, anyOf: [PERMS.caseUnderwrite, PERMS.caseRead], group: 'sell', phone: 3 },
  { to: '/customers', label: 'Customers', icon: Contact, permission: PERMS.leadRead, group: 'book', phone: 5 },
  { to: '/policies', label: 'Policies', icon: ShieldCheck, permission: PERMS.policyRead, group: 'book', phone: 4 },
  { to: '/endorsements', label: 'Endorsements', icon: FilePenLine, anyOf: [PERMS.endorsementRaise, PERMS.endorsementAssign, PERMS.policyRead], group: 'book', phone: 6 },
  { to: '/renewals', label: 'Renewals', icon: Repeat, permission: PERMS.renewalWork, group: 'service', phone: 6 },
  { to: '/claims', label: 'Claims', icon: FileWarning, anyOf: [PERMS.claimRead, PERMS.claimReport], group: 'service', phone: 6 },
  { to: '/cancellations', label: 'Cancellations', icon: FileX2, anyOf: [PERMS.servicingRequest, PERMS.servicingDecide], group: 'service', phone: 6 },
  { to: '/payments', label: 'Payments', icon: BellRing, anyOf: [PERMS.policyRead, PERMS.paymentRecord], group: 'service', phone: 6 },
  { to: '/setup', label: 'Setup', icon: Settings2, group: 'admin', phone: 7 },
];

/** The platform operator's console: tenants and the shared insurer master. */
const PLATFORM_NAV: NavItem[] = [
  { to: '/platform/tenants', label: 'Tenants', icon: Building2, permission: PERMS.tenantRead, phone: 1 },
  { to: '/platform/masters', label: 'Masters', icon: Database, permission: PERMS.motorMasterSync, phone: 2 },
  { to: '/platform/insurers', label: 'Insurers', icon: Landmark, permission: PERMS.insurerManage, phone: 3 },
  { to: '/platform/lobs', label: 'LOBs', icon: Layers, permission: PERMS.lobManage, phone: 4 },
  { to: '/platform/endorsement-reasons', label: 'Endorsements', shortLabel: 'Endorse', icon: FilePenLine, permission: PERMS.endorsementReasons, phone: 5 },
  { to: '/platform/ops', label: 'Ops', icon: Activity, permission: PERMS.opsRead, phone: 6 },
  { to: '/platform/field-registry', label: 'Fields', icon: ListChecks, permission: PERMS.fieldRegistryRead, phone: 7 },
  { to: '/platform/usage', label: 'Usage', icon: Gauge, permission: PERMS.usageRead, phone: 8 },
];

interface CreateItem { label: string; hint: string; icon: LucideIcon; to: string; state?: unknown; permission: string }
const CREATE: CreateItem[] = [
  { label: 'New lead', hint: 'Capture an enquiry', icon: CirclePlus, to: '/leads/new', permission: PERMS.leadCreate },
  { label: 'Record claim', hint: 'Record a claim a customer reported', icon: FileWarning, to: '/claims/new', permission: PERMS.claimReport },
  { label: 'Book a policy', hint: 'Record an issued policy', icon: ShieldCheck, to: '/policies', state: { book: true }, permission: PERMS.caseBook },
];

const PHONE_TABS = 3;
const COLLAPSED_KEY = 'brocore.nav.collapsed';
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSED_KEY) === '1'; } catch { return false; } };

const isOn = (pathname: string, n: NavItem) => (n.end ? pathname === n.to : pathname === n.to || pathname.startsWith(`${n.to}/`));

/**
 * Wide screens: a labelled sidebar in groups, collapsible to an icon rail. Tablets: the icon rail. Phones: bottom tabs
 * with "Create new" in the middle and the rest under More.
 */
export function AppShell() {
  const { can, me } = useAuth();
  const canSetup = useCanSetup();
  const platform = isPlatform(me);
  const caseMatch = useMatch('/cases/:caseId/*');
  const proposalMatch = useMatch('/proposals/:caseId');
  const activeCaseId = caseMatch?.params.caseId ?? proposalMatch?.params.caseId;
  const activeCase = useCase(activeCaseId);
  const renewalCaseActive = activeCase.data?.businessType === 'RENEWAL';
  const allowed = (n: NavItem) => (n.to === '/setup' ? canSetup : n.anyOf ? n.anyOf.some((p) => can(p)) : !n.permission || can(n.permission));
  const items = (platform ? PLATFORM_NAV : NAV).filter(allowed);
  const create = platform ? [] : CREATE.filter((c) => can(c.permission) && (c.to !== '/claims/new' || anyClaimsLob()));
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = () => setCollapsed((c) => {
    try { localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1'); } catch { /* per-device preference only */ }
    return !c;
  });

  const byPhone = [...items].sort((a, b) => (a.phone ?? 99) - (b.phone ?? 99));
  const tabs: ReactNode[] = byPhone.slice(0, PHONE_TABS).map((n) => (
    <li key={n.to} className="flex-1">
      <NavLink to={n.to} end={n.end} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${isActive ? 'text-brand' : 'text-muted'}`}>
        <n.icon className="size-6" aria-hidden />
        {n.shortLabel ?? n.label}
      </NavLink>
    </li>
  ));
  // "Create new" sits between the two most used destinations and the rest.
  if (create.length) tabs.splice(Math.min(2, tabs.length), 0, <li key="new" className="flex-1"><CreateMenu items={create} variant="fab" /></li>);

  return (
    <div className={`min-h-dvh md:pl-20 ${collapsed ? '' : 'lg:pl-60'}`}>
      <Sidebar items={items} create={create} collapsed={collapsed} onToggle={toggle} renewalCaseActive={renewalCaseActive} />

      <main className="mx-auto max-w-6xl px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-28 md:px-8 md:pt-8 md:pb-10">
        <SidebarInsetContext.Provider value={collapsed ? 'collapsed' : 'expanded'}>
          <BusinessEntitySetupGate><Outlet /></BusinessEntitySetupGate>
        </SidebarInsetContext.Provider>
      </main>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="flex">
          {tabs}
          <li className="flex-1"><MoreTab items={byPhone.slice(PHONE_TABS)} renewalCaseActive={renewalCaseActive} /></li>
        </ul>
      </nav>
    </div>
  );
}

function Sidebar({ items, create, collapsed, onToggle, renewalCaseActive }: { items: NavItem[]; create: CreateItem[]; collapsed: boolean; onToggle: () => void; renewalCaseActive: boolean }) {
  const { me } = useAuth();
  const logoUrl = useBranding(!!me).data?.logoUrl;
  const top = items.filter((n) => !n.group);
  const groups = (Object.keys(GROUP_LABEL) as Group[]).map((g) => [g, items.filter((n) => n.group === g)] as const).filter(([, list]) => list.length);
  // Labels and headings only on wide screens with the sidebar open.
  const wide = collapsed ? 'hidden' : 'hidden lg:inline';
  return (
    <nav aria-label="Main" className={`fixed inset-y-0 left-0 z-30 hidden w-20 flex-col border-r border-line bg-rail py-4 md:flex ${collapsed ? '' : 'lg:w-60'}`}>
      <div className={`mb-4 flex items-center gap-3 px-4 ${collapsed ? 'justify-center' : 'justify-center lg:justify-start'}`}>
        {logoUrl ? (
          <img src={logoUrl} alt={me?.tenantName ?? 'Logo'} title={me?.tenantName} className="size-12 shrink-0 rounded-xl object-contain" />
        ) : (
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-sm font-bold text-brand-ink" title={me?.tenantName}>
            {initials(me?.tenantName)}
          </span>
        )}
        <span className={`${wide} truncate font-semibold`}>{me?.tenantName}</span>
      </div>
      {create.length > 0 && <div className="mb-3 px-3"><CreateMenu items={create} variant={collapsed ? 'rail' : 'sidebar'} /></div>}

      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2">
        {top.map((n) => <RailLink key={n.to} item={n} collapsed={collapsed} renewalCaseActive={renewalCaseActive} />)}
        {groups.map(([g, list]) => (
          <div key={g} className={`mt-2 flex flex-col gap-1 border-t border-line pt-2 ${collapsed ? '' : 'lg:border-t-0'}`}>
            <p className={`${wide} px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted`}>{GROUP_LABEL[g]}</p>
            {list.map((n) => <RailLink key={n.to} item={n} collapsed={collapsed} renewalCaseActive={renewalCaseActive} />)}
          </div>
        ))}
      </div>

      <div className="mt-2 flex flex-col gap-1 border-t border-line px-2 pt-2">
        <AccountMenu collapsed={collapsed} />
        <button type="button" onClick={onToggle} aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          className="hidden h-10 items-center justify-center gap-2 rounded-xl text-sm text-muted hover:bg-canvas hover:text-ink lg:flex">
          {collapsed ? <ChevronsRight className="size-4" aria-hidden /> : <><ChevronsLeft className="size-4" aria-hidden /> Collapse</>}
        </button>
      </div>
    </nav>
  );
}

function RailLink({ item: n, collapsed, renewalCaseActive }: { item: NavItem; collapsed: boolean; renewalCaseActive: boolean }) {
  const renewalActive = renewalCaseActive && n.to === '/renewals';
  const proposalActive = renewalCaseActive && n.to === '/proposals';
  return (
    <NavLink
      to={n.to}
      end={n.end}
      title={n.label}
      aria-current={renewalActive ? 'page' : undefined}
      className={({ isActive }) => {
        const active = renewalActive || (isActive && !proposalActive);
        return `group flex flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-medium ${collapsed ? '' : 'lg:flex-row lg:gap-3 lg:px-3 lg:text-sm'} ${active ? 'text-brand' : 'text-muted hover:text-ink'}`;
      }}
    >
      {({ isActive }) => {
        const active = renewalActive || (isActive && !proposalActive);
        return (
          <>
            <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${collapsed ? '' : 'lg:size-8'} ${active ? 'bg-brand text-brand-ink' : 'group-hover:bg-canvas'}`}>
              <n.icon className="size-5" aria-hidden />
            </span>
            <span className={collapsed ? '' : 'lg:hidden'}>{n.shortLabel ?? n.label}</span>
            {!collapsed && <span className="hidden lg:inline">{n.label}</span>}
          </>
        );
      }}
    </NavLink>
  );
}

/** "Create new": the things you make, wherever you are. */
function CreateMenu({ items, variant }: { items: CreateItem[]; variant: 'sidebar' | 'rail' | 'fab' }) {
  const navigate = useNavigate();
  const button = {
    fab: 'flex w-full flex-col items-center py-2 text-[11px] font-medium text-muted',
    rail: 'mx-auto grid size-12 place-items-center rounded-xl bg-brand-soft text-brand-strong ring-1 ring-brand/15 hover:bg-brand hover:text-brand-ink data-open:bg-brand data-open:text-brand-ink',
    sidebar: 'group mx-auto grid size-12 place-items-center rounded-xl bg-brand-soft text-brand-strong ring-1 ring-brand/15 transition-colors hover:bg-brand hover:text-brand-ink data-open:bg-brand data-open:text-brand-ink lg:flex lg:h-11 lg:w-full lg:gap-2.5 lg:rounded-full lg:pr-3 lg:pl-1.5 lg:text-sm lg:font-semibold',
  }[variant];
  return (
    <Menu>
      <MenuButton className={button} aria-label="Create new">
        {variant === 'fab' ? (
          <>
            <span className="-mt-5 grid size-12 place-items-center rounded-full bg-brand text-brand-ink shadow-lg ring-4 ring-canvas"><Plus className="size-6" aria-hidden /></span>
            Create new
          </>
        ) : variant === 'rail' ? (
          <Plus className="size-5" aria-hidden />
        ) : (
          <>
            <span className="grid size-8 shrink-0 place-items-center rounded-full lg:bg-brand lg:text-brand-ink lg:group-hover:bg-brand-ink lg:group-hover:text-brand lg:group-data-open:bg-brand-ink lg:group-data-open:text-brand">
              <Plus className="size-5 lg:size-4" aria-hidden />
            </span>
            <span className="hidden flex-1 text-left lg:inline">Create new</span>
            <ChevronDown className="hidden size-4 opacity-70 transition-transform group-data-open:rotate-180 lg:block" aria-hidden />
          </>
        )}
      </MenuButton>
      <MenuItems anchor={variant === 'fab' ? { to: 'top', gap: 8 } : { to: 'right start', gap: 8 }} className="z-50 w-64 rounded-2xl border border-line bg-canvas p-1.5 shadow-xl outline-none">
        <p className="px-3 pt-1.5 pb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">Create new</p>
        {items.map((c) => (
          <MenuItem key={c.label}>
            <button type="button" onClick={() => navigate(c.to, { state: c.state })} className="group flex min-h-14 w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left data-focus:bg-rail">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-strong group-data-focus:bg-brand group-data-focus:text-brand-ink">
                <c.icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-medium">{c.label}</span>
                <span className="block truncate text-[13px] text-muted">{c.hint}</span>
              </span>
            </button>
          </MenuItem>
        ))}
      </MenuItems>
    </Menu>
  );
}

/** The signed-in person: their profile and sign out (replaces a "Me" destination in the nav). */
function AccountMenu({ collapsed }: { collapsed: boolean }) {
  const { me, signOut } = useAuth();
  const navigate = useNavigate();
  const name = me?.user.fullName;
  return (
    <Menu>
      <MenuButton className={`flex items-center justify-center gap-3 rounded-xl p-2 text-left hover:bg-canvas ${collapsed ? '' : 'lg:justify-start'}`} aria-label="Account">
        <Avatar name={name} size="sm" />
        <span className={`${collapsed ? 'hidden' : 'hidden lg:block'} min-w-0`}>
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="block truncate text-[12px] text-muted">{me?.user.email}</span>
        </span>
      </MenuButton>
      <MenuItems anchor={{ to: 'right end', gap: 8 }} className="z-50 w-56 rounded-xl border border-line bg-canvas py-1 shadow-xl outline-none">
        <MenuItem>
          <button type="button" onClick={() => navigate('/me')} className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-[15px] data-focus:bg-rail">
            <UserRound className="size-5" aria-hidden /> My profile
          </button>
        </MenuItem>
        <MenuItem>
          <button type="button" onClick={() => void signOut()} className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-[15px] data-focus:bg-rail">
            <LogOut className="size-5" aria-hidden /> Sign out
          </button>
        </MenuItem>
      </MenuItems>
    </Menu>
  );
}

/** The phone tab holding everything past the first tabs, plus the account. */
function MoreTab({ items, renewalCaseActive }: { items: NavItem[]; renewalCaseActive: boolean }) {
  const { pathname } = useLocation();
  const { signOut } = useAuth();
  const active = items.some((n) => isOn(pathname, n) || (renewalCaseActive && n.to === '/renewals')) || pathname === '/me';
  return (
    <Menu>
      <MenuButton className={`flex w-full flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? 'text-brand' : 'text-muted'}`}>
        <Ellipsis className="size-6" aria-hidden />
        More
      </MenuButton>
      <MenuItems anchor={{ to: 'top end', gap: 8 }} className="z-50 w-60 rounded-xl border border-line bg-canvas py-1 shadow-xl outline-none">
        {items.map((n) => (
          <MenuItem key={n.to}>
            <NavLink
              to={n.to}
              end={n.end}
              aria-current={renewalCaseActive && n.to === '/renewals' ? 'page' : undefined}
              className={({ isActive }) => {
                const active = (isActive && !(renewalCaseActive && n.to === '/proposals')) || (renewalCaseActive && n.to === '/renewals');
                return `flex min-h-12 items-center gap-3 px-4 text-[15px] data-focus:bg-rail ${active ? 'font-semibold text-brand' : ''}`;
              }}
            >
              <n.icon className="size-5" aria-hidden /> {n.label}
            </NavLink>
          </MenuItem>
        ))}
        <div className="my-1 border-t border-line" />
        <MenuItem>
          <NavLink to="/me" className={({ isActive }) => `flex min-h-12 items-center gap-3 px-4 text-[15px] data-focus:bg-rail ${isActive ? 'font-semibold text-brand' : ''}`}>
            <UserRound className="size-5" aria-hidden /> My profile
          </NavLink>
        </MenuItem>
        <MenuItem>
          <button type="button" onClick={() => void signOut()} className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-[15px] data-focus:bg-rail">
            <LogOut className="size-5" aria-hidden /> Sign out
          </button>
        </MenuItem>
      </MenuItems>
    </Menu>
  );
}
