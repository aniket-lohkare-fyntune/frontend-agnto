import type { ReactNode } from 'react';
import { useLoginOptions } from './api';

/** What the sign-in page says about the app: agents get their day's work, the platform console its admin jobs. */
const PITCH = {
  tenant: {
    subtitle: 'Your leads, follow-ups and customers in one place',
    headline: ['Start the day with what’s due.', 'Call, log, set the next follow-up — in three taps.'],
    points: ['Follow-ups due today, ready on sign-in', 'One-tap call and WhatsApp from any lead', 'Capture a new enquiry in under a minute'],
  },
  platform: {
    subtitle: 'Manage tenants, insurers and lines of business',
    headline: ['Run the platform from one console.', 'Onboard tenants and keep the shared masters current.'],
    points: ['Onboard and review tenants', 'Maintain insurers, lines of business and masters', 'Turn features on per tenant as they roll out'],
  },
};

/** Split card from brocore's sign-in: tenant welcome on top, a quiet brand panel beside the form on desktop. */
export function AuthLayout({ title, subtitle, tenantName, children }: { title: string; subtitle?: string; tenantName?: string; children: ReactNode }) {
  const { data } = useLoginOptions();
  const tenant = tenantName ?? data?.tenantName ?? 'brocore';
  const pitch = data?.product === 'PLATFORM' ? PITCH.platform : PITCH.tenant;

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-8 md:justify-center md:py-12">
        <div className="mb-6 text-center md:mb-10">
          {data?.theme?.logoUrl && <img src={data.theme.logoUrl} alt="" className="mx-auto mb-4 h-10" />}
          <p className="text-2xl font-bold tracking-tight md:text-4xl">Welcome to {tenant}</p>
          <p className="mt-1 text-sm text-muted md:text-base">{pitch.subtitle}</p>
        </div>

        <div className="grid overflow-hidden rounded-2xl border border-line md:grid-cols-[1fr_1.1fr]">
          <aside className="hidden flex-col justify-between bg-brand p-10 text-brand-ink md:flex">
            <p className="text-lg font-semibold leading-snug">
              {pitch.headline[0]}
              <br />
              {pitch.headline[1]}
            </p>
            <ul className="space-y-3 text-sm opacity-90">
              {pitch.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </aside>
          <section className="p-5 md:p-12">
            <h1 className="text-xl font-semibold md:text-2xl">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </section>
        </div>
      </main>
      <footer className="py-4 text-center text-[13px] text-muted">© {new Date().getFullYear()} {tenant}</footer>
    </div>
  );
}
