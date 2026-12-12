import { CircleAlert, Info } from 'lucide-react';
import { Children, type ReactNode } from 'react';
import { RefText } from './RefText';

export function Alert({ tone = 'danger', children }: { tone?: 'danger' | 'info'; children: ReactNode }) {
  const styles = tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-brand-soft text-brand-strong';
  const Icon = tone === 'danger' ? CircleAlert : Info;
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm ${styles}`}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div>{Children.map(children, (child) => (typeof child === 'string' ? <RefText message={child} /> : child))}</div>
    </div>
  );
}
