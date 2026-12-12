import { ArrowLeft, ArrowRight, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { PageHeader } from './PageHeader';

export interface DirectoryItem {
  to: string;
  label: string;
  description: string;
  icon: LucideIcon;
  featured?: boolean;
  eyebrow?: string;
  action?: string;
}

/** Shared flat directory for setup and platform masters. */
export function DirectoryGrid({ items }: { items: DirectoryItem[] }) {
  return <div className="mt-3 grid gap-4 md:grid-cols-2">
    {items.map(({ icon: Icon, ...item }) => <Link key={item.to} to={item.to}
      className={`group flex min-h-48 flex-col items-start border border-line p-6 transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand md:p-7 ${item.featured ? 'bg-brand-soft/40 md:col-span-2 md:min-h-56' : 'bg-canvas'}`}>
      <div className="mb-5 flex w-full items-center justify-between gap-3">
        <Icon className="size-6 text-brand" aria-hidden />
        {item.eyebrow && <span className="text-xs font-semibold text-brand">{item.eyebrow}</span>}
      </div>
      <h2 className="text-xl font-semibold tracking-tight">{item.label}</h2>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">{item.description}</p>
      <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-brand">
        {item.action ?? `Open ${item.label.toLowerCase()}`} <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden />
      </span>
    </Link>)}
  </div>;
}

/** Nested directory routes share heading focus and document-title behavior. */
export function DirectoryOutlet() {
  const { pathname } = useLocation();
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const heading = content.current?.querySelector('h1');
    if (!heading) return;
    const previous = document.title;
    document.title = `${heading.textContent} — brocore`;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    return () => { document.title = previous; };
  }, [pathname]);
  return <div ref={content} className="[&_h1]:outline-none"><Outlet /></div>;
}

export function DirectorySection({ backTo, backLabel, title, description, action, children }: {
  backTo: string; backLabel: string; title: string; description: string; action?: ReactNode; children: ReactNode;
}) {
  return <section>
    <Link to={backTo} className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-brand hover:underline">
      <ArrowLeft className="size-4" aria-hidden /> {backLabel}
    </Link>
    <PageHeader title={title} subtitle={description} actions={action} />
    {children}
  </section>;
}
