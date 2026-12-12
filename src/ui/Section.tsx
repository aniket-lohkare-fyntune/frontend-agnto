import { Info } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

interface SectionProps {
  title: string;
  titleClassName?: string;
  description?: string;
  /** Anchor for section navigation; the heading gets `<id>-title` and can take focus. */
  id?: string;
  /** Shown under the title, e.g. an error count. */
  aside?: ReactNode;
  /** Places the title above the fields, for focused one-section-at-a-time forms. */
  stacked?: boolean;
  children: ReactNode;
}

/** brocore's form rhythm: section title on the left, fields on the right (stacked on phones). */
export function Section({ title, titleClassName = '', description, id, aside, stacked = false, children }: SectionProps) {
  const [hintOpen, setHintOpen] = useState(false);

  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className={
        stacked
          ? 'flex scroll-mt-4 flex-col gap-5 rounded-2xl border border-line bg-canvas p-4  md:gap-6 md:p-6'
          : 'grid scroll-mt-4 gap-4 border-b border-line py-6 first:pt-0 last:border-0 md:grid-cols-[minmax(0,14rem)_1fr] md:gap-10'
      }
    >
      <div className={stacked ? 'flex items-start justify-between gap-4 border-b border-line pb-4' : undefined}>
        <div className="min-w-0">
          <div className={`flex items-center gap-2 ${stacked && description ? 'group relative' : ''}`}>
            <h2
              id={id ? `${id}-title` : undefined}
              tabIndex={id ? -1 : undefined}
              className={`${stacked ? 'text-lg font-semibold tracking-tight text-ink outline-none md:text-xl' : 'text-lg font-medium outline-none'} ${titleClassName}`}
            >
              {title}
            </h2>
            {stacked && description && (
              <>
                <button
                  type="button"
                  onClick={() => setHintOpen((open) => !open)}
                  aria-label={`Information about ${title}`}
                  aria-expanded={hintOpen}
                  aria-controls={id ? `${id}-hint` : undefined}
                  aria-describedby={id ? `${id}-hint` : undefined}
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-rail hover:text-brand focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <Info className="size-4" aria-hidden />
                </button>
                <span
                  id={id ? `${id}-hint` : undefined}
                  role="tooltip"
                  className={`invisible absolute left-0 top-full z-30 mt-2 w-[min(18rem,calc(100vw-3rem))] rounded-lg border border-brand/20 bg-canvas px-3 py-2.5 text-sm leading-5 text-ink opacity-0 transition-opacity ${
                    hintOpen ? 'visible opacity-100' : ''
                  } group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100`}
                >
                  <span className="relative">{description}</span>
                </span>
              </>
            )}
          </div>
          {description && !stacked && <p className="mt-1 text-sm leading-5 text-muted">{description}</p>}
        </div>
        {aside && <div className={stacked ? 'shrink-0' : 'mt-2'}>{aside}</div>}
      </div>
      <div className={`flex min-w-0 flex-col ${stacked ? 'gap-5' : 'gap-4'}`}>{children}</div>
    </section>
  );
}
