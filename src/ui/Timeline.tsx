import type { ReactNode } from 'react';

export interface TimelineItem {
  key: string | number;
  title: ReactNode;
  /** Who and when, shown small under the title. */
  meta?: ReactNode;
  body?: ReactNode;
  tone?: 'neutral' | 'danger' | 'warn' | 'success';
}

const TITLE_TONE = { neutral: '', danger: 'text-danger', warn: 'text-warn', success: 'text-success' };

/** Newest-first (or any) history as a vertical rail; the caller orders the items. */
export function Timeline({ items, className = '' }: { items: TimelineItem[]; className?: string }) {
  return (
    <ol className={`flex flex-col gap-3 border-l border-line pl-4 ${className}`}>
      {items.map((item) => (
        <li key={item.key} className="text-sm">
          <p className={`font-medium ${TITLE_TONE[item.tone ?? 'neutral']}`}>{item.title}</p>
          {item.body && <div className="text-muted">{item.body}</div>}
          {item.meta && <p className="text-[13px] text-muted">{item.meta}</p>}
        </li>
      ))}
    </ol>
  );
}
