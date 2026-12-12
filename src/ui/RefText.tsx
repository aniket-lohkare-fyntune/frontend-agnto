import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { splitRef } from '../lib/requestRef';

/** The reference after an error message ("Ref 7F3K-21QX"): small, selectable, and copied with a tap. */
export function RefTag({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }, () => {});
  };
  return (
    <button type="button" onClick={copy} title="Copy reference for support" aria-label={`Reference ${value}, copy`}
      className="ml-1 inline-flex select-text items-center gap-1 whitespace-nowrap rounded px-1 align-baseline font-mono text-xs opacity-70 hover:opacity-100">
      Ref {value}
      {copied ? <Check aria-hidden className="size-3" /> : <Copy aria-hidden className="size-3" />}
    </button>
  );
}

/** A message from `problemMessage`, its trailing reference shown as a {@link RefTag}. */
export function RefText({ message }: { message: string }) {
  const { text, ref } = splitRef(message);
  return <>{text}{ref && <RefTag value={ref} />}</>;
}
