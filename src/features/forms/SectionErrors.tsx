import { ChevronRight, CircleAlert } from 'lucide-react';
import type { FieldErrors } from 'react-hook-form';
import type { FormSection, FormValues } from './types';

/** Number of field errors under one node of react-hook-form's errors (each leaf has a `type`). */
export function countErrors(node: unknown): number {
  if (!node || typeof node !== 'object') return 0;
  if (typeof (node as { type?: unknown }).type === 'string' && 'message' in (node as object)) return 1;
  let n = 0;
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) if (k !== 'ref') n += countErrors(v);
  return n;
}

/** Error count per section code, only for sections with errors. */
export function errorsBySection(sections: FormSection[], errors: FieldErrors<FormValues>): { section: FormSection; count: number }[] {
  return sections.map((section) => ({ section, count: countErrors(errors[section.code]) })).filter((x) => x.count > 0);
}

interface SectionErrorsProps {
  sections: FormSection[];
  errors: FieldErrors<FormValues>;
  /** Opens the section and focuses its first invalid field. */
  onJump: (code: string) => void;
  /** Banner text above the list, e.g. from applyFormProblem. */
  message?: string;
}

/** "3 fields need attention" with one link per section that has errors. Renders nothing when all is well. */
export function SectionErrors({ sections, errors, onJump, message }: SectionErrorsProps) {
  const rows = errorsBySection(sections, errors);
  if (!rows.length && !message) return null;
  const total = rows.reduce((n, r) => n + r.count, 0);
  return (
    <div role="alert" className="mb-5 rounded-xl bg-danger-soft px-4 py-3 text-danger">
      <p className="flex items-start gap-2 text-sm font-semibold">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        {message ?? `${total} ${total === 1 ? 'field needs' : 'fields need'} attention`}
      </p>
      {rows.length > 0 && (
        <ul className="mt-1">
          {rows.map(({ section, count }) => (
            <li key={section.code}>
              <button
                type="button"
                onClick={() => onJump(section.code)}
                className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 text-left text-sm text-ink hover:bg-canvas/60"
              >
                <span className="font-medium">{section.label}</span>
                <span className="flex items-center gap-1 text-danger">
                  {count} {count === 1 ? 'error' : 'errors'}
                  <ChevronRight className="size-4" aria-hidden />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
