import type { ChartColors } from './useChartColors';

/** No chart animates for people who asked for reduced motion. */
export const animate = () =>
  typeof window === 'undefined' || !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Recessive axes: muted 12px ticks, no axis or tick lines. */
export const axisProps = (c: ChartColors) => ({
  tick: { fill: c.muted, fontSize: 12 },
  tickLine: false,
  axisLine: false,
});

/** Horizontal guide lines only. */
export const gridProps = (c: ChartColors) => ({ stroke: c.grid, vertical: false });

/** A hover band behind bars, never a colour of its own. */
export const cursorFill = (c: ChartColors) => ({ fill: c.grid });
