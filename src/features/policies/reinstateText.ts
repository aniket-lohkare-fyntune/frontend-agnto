import { plainDate } from '../../lib/format';

/** Why a policy cannot be reinstated, from the server's `blockedBy` codes; undefined when none is known. */
export function blockedLine(blockedBy: string[] | undefined, windowEndsOn?: string): string | undefined {
  const b = blockedBy ?? [];
  if (b.includes('WINDOW_CLOSED')) return `Reinstate was available until ${plainDate(windowEndsOn)}`;
  if (b.includes('SUPERSEDED')) return 'Replaced by a renewal';
  if (b.includes('REFUND_RECORDED')) return 'A refund was recorded — undo it with the insurer first';
  if (b.includes('PROPOSAL_WITH_INSURER')) return 'A renewal proposal is with the insurer';
  if (b.includes('NOT_ALLOWED')) return 'This insurer/product does not allow reinstatement';
  if (b.includes('NOT_CANCELLATION')) return 'Only cancellations can be reinstated';
  return undefined;
}

/** A positive, finite amount from an error body, else undefined. */
export function positiveAmount(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}
