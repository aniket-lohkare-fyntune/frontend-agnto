/**
 * The short reference the server gives every request (`X-Request-Ref`, the problem's `ref`), e.g. 7F3K-21QX. Error
 * messages end with "Ref 7F3K-21QX" so a user can quote it to support; toasts and alerts show that tail subtly.
 */

const REF = '[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}';
const TAIL = new RegExp(`\\s*Ref (${REF})$`);

/** "Something went wrong." + 7F3K-21QX → "Something went wrong. Ref 7F3K-21QX". */
export function withRef(message: string, ref?: string | null): string {
  if (!ref || !new RegExp(`^${REF}$`).test(ref)) return message;
  const sentence = /[.!?]$/.test(message.trim()) ? message.trim() : `${message.trim()}.`;
  return `${sentence} Ref ${ref}`;
}

/** Splits a message made by `withRef` back into its text and reference. */
export function splitRef(message: string): { text: string; ref?: string } {
  const match = TAIL.exec(message);
  return match ? { text: message.slice(0, match.index), ref: match[1] } : { text: message };
}
