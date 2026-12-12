import type { ReactNode } from 'react';

export function PageHeader({ title, titleAccessory, subtitle, actions, avatar }: { title: string; titleAccessory?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; avatar?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 pb-4">
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-4">
        {avatar}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight text-brand">{title}</h1>
            {titleAccessory}
          </div>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
