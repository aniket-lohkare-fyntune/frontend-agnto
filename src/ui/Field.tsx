import type { ReactNode } from 'react';

interface FieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  feedbackId?: string;
  className?: string;
  children: ReactNode;
}

/** Label, control, then either the error or a hint underneath. */
export function Field({ label, htmlFor, required, error, hint, feedbackId, className = '', children }: FieldProps) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
        {label}
        {required && <span className="text-danger"> *</span>}
      </label>
      {children}
      {error ? (
        <p id={feedbackId} className="text-[13px] text-danger" role="alert">
          {error}
        </p>
      ) : (
        hint && <p id={feedbackId} className="text-[13px] text-muted">{hint}</p>
      )}
    </div>
  );
}
