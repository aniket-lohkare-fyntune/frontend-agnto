/*
 * Starting values a claim's suggested policy action gives the existing servicing sheets. Pure: the sheets own the
 * forms; these only map the server's `prefill` onto their default values. Nothing is saved until the user confirms.
 */

export interface CancelPrefill { kind?: 'CANCELLATION'; reasonCode?: string; requestedEffectiveOn?: string; note?: string }
export interface LifeStatusPrefill { expectedCurrent?: string; status?: string; effectiveOn?: string; insurerReference?: string; note?: string }

export function cancelDefaults(p?: CancelPrefill) {
  return { reasonCode: p?.reasonCode ?? '', requestedEffectiveOn: p?.requestedEffectiveOn ?? '', note: p?.note ?? '' };
}

export function lifeStatusDefaults(p: LifeStatusPrefill | undefined, today: string) {
  return { status: p?.status ?? '', effectiveOn: p?.effectiveOn ?? today, insurerReference: p?.insurerReference ?? '', note: p?.note ?? '' };
}
