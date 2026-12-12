import type { InputHTMLAttributes, Ref, TextareaHTMLAttributes } from 'react';

export const controlClass = (invalid?: boolean, extra = '') =>
  `w-full rounded-lg border bg-canvas px-3 text-[15px] text-ink placeholder:text-muted/80 outline-none transition-colors
   focus:border-brand focus:ring-2 focus:ring-brand-soft disabled:bg-rail-strong disabled:text-muted
   ${invalid ? 'border-danger' : 'border-line'} ${extra}`;

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  ref?: Ref<HTMLInputElement>;
  invalid?: boolean;
}

export function TextInput({ invalid, className = '', ...rest }: InputProps) {
  return <input aria-invalid={invalid || undefined} className={controlClass(invalid, `h-12 md:h-11 ${className}`)} {...rest} />;
}

interface AreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  ref?: Ref<HTMLTextAreaElement>;
  invalid?: boolean;
}

export function TextArea({ invalid, className = '', rows = 3, ...rest }: AreaProps) {
  return <textarea rows={rows} aria-invalid={invalid || undefined} className={controlClass(invalid, `py-2.5 ${className}`)} {...rest} />;
}
