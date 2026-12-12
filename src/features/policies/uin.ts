/** A policy's UIN is plain data: letters, digits and / . _ - space, at most 40 characters (as the API validates). */
const UIN_SHAPE = /^[A-Z0-9][A-Z0-9/._ -]*$/;

/** Strip, collapse inner whitespace, upper-case; empty when it is not a valid UIN (never prefill those). */
export function cleanUin(value: unknown): string {
  if (typeof value !== 'string') return '';
  const uin = value.trim().replace(/\s+/g, ' ').toUpperCase();
  return uin.length <= 40 && UIN_SHAPE.test(uin) ? uin : '';
}

/** Client rule for a UIN input: blank, or a valid UIN once cleaned. */
export const UIN_RULE = {
  maxLength: { value: 40, message: 'At most 40 characters' },
  validate: (v: string) => !v.trim() || cleanUin(v) !== '' || 'Use letters, digits and / . _ - only',
};
