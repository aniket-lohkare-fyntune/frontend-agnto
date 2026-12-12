import { queryOptions } from '@tanstack/react-query';
import { api, ApiProblem } from './api';

/** A postal address; city and state are read from its pincode. */
export interface Address {
  line1: string;
  line2?: string;
  line3?: string;
  pincode: string;
  city: string;
  stateCode: string;
  state: string;
}

/** What a form sends: the server derives city and state from the pincode. */
export type AddressInput = Pick<Address, 'line1' | 'line2' | 'line3' | 'pincode'>;

export interface Pincode {
  pincode: string;
  city: string;
  stateCode: string;
  state: string;
}

export const PINCODE_PATTERN = /^[1-9]\d{5}$/;

/** City and state of a pincode, or null when it isn't in the master. Pincodes don't move, so it never goes stale. */
export const pincodeQuery = (pincode: string) =>
  queryOptions({
    queryKey: ['pincodes', pincode],
    queryFn: () =>
      api<Pincode>(`/reference-data/pincodes/${pincode}`).catch((e) => {
        if (e instanceof ApiProblem && e.status === 404) return null;
        throw e;
      }),
    staleTime: Infinity,
    enabled: PINCODE_PATTERN.test(pincode),
  });

/** The address on one line, e.g. for a details list. */
export const formatAddress = (a?: Address | null) =>
  a ? [a.line1, a.line2, a.line3, `${a.city}, ${a.state} ${a.pincode}`].filter(Boolean).join(', ') : undefined;

/** The form shape of an address, without empty optional lines. */
export const toAddressInput = (a: AddressInput): AddressInput => ({
  line1: a.line1.trim(),
  line2: a.line2?.trim() || undefined,
  line3: a.line3?.trim() || undefined,
  pincode: a.pincode.trim(),
});
