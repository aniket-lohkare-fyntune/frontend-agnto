import { Eye, EyeOff } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { TextInput } from './TextInput';

/** Password field with a show/hide toggle; `noClipboard` blocks copy, cut and paste (for confirm fields). */
export function PasswordInput({ noClipboard, className = '', ...rest }: ComponentProps<typeof TextInput> & { noClipboard?: boolean }) {
  const [shown, setShown] = useState(false);
  const block = (event: { preventDefault: () => void }) => event.preventDefault();
  const clipboard = noClipboard ? { onCopy: block, onCut: block, onPaste: block } : {};
  return (
    <div className="relative">
      <TextInput {...rest} {...clipboard} type={shown ? 'text' : 'password'} className={`pr-11 ${className}`} />
      <button type="button" onClick={() => setShown((s) => !s)} aria-label={shown ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted">
        {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}
