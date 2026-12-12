import type { PartyType } from '../../../lib/enums';

const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
/** Fourth PAN letter of non-individual holders (company, firm, HUF, AOP, trust, BOI, local authority, AJP, government). */
const ORGANISATION_HOLDERS = 'CFHATBLJG';
export const CKYC_PATTERN = /^\d{14}$/;

/** Client-side PAN check matching the server: shape, then the holder letter for the party type. */
export function panProblem(value: string | undefined, type: PartyType): string | true {
  const pan = value?.trim().toUpperCase();
  if (!pan) return true;
  if (!PAN.test(pan)) return 'PAN looks like ABCPE1234F';
  const holder = pan[3];
  if (type === 'PERSON' && holder !== 'P') return 'An individual’s PAN has P as its 4th letter';
  if (type === 'ORGANISATION' && !ORGANISATION_HOLDERS.includes(holder)) return 'This looks like an individual’s PAN, not a company’s';
  return true;
}
