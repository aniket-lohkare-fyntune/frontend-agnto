import { LOB, LOB_GROUP, type Lob, type LobGroup } from '../../lib/enums';
import { OTHER } from './seriesColors';
import type { SplitLevel } from './types';

/** A split segment's name: a LOB group, a LOB, or new vs renewal business. */
export function segmentLabel(level: SplitLevel, key: string): string {
  if (key === OTHER) return 'Other';
  if (key === 'NEW' && level === 'BUSINESS_TYPE') return 'New business';
  if (key === 'RENEWAL' && level === 'BUSINESS_TYPE') return 'Renewals';
  return LOB_GROUP[key as LobGroup] ?? LOB[key as Lob] ?? key;
}

/** What the split is called in headings. */
export const SPLIT_NAME: Record<SplitLevel, string> = {
  GROUP: 'line of business',
  LOB: 'LOB',
  BUSINESS_TYPE: 'business type',
};

/** "42%" from a 0–1 rate. */
export const rateText = (rate?: number | null) => (rate == null ? '—' : `${Math.round(rate * 100)}%`);

/** "+2.0 pts" style amount for a rate change, without the sign (the pill says up or down). */
export const pointsText = (points: number) => `${Math.abs(points).toFixed(1)} pts`;
