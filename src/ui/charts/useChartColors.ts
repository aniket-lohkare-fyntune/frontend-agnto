import { useMemo } from 'react';

export interface ChartColors {
  /** The six categorical slots, in order (theme.css --chart-1 … --chart-6). */
  series: string[];
  other: string;
  prev: string;
  grid: string;
  brand: string;
  ink: string;
  muted: string;
  line: string;
  /** The page surface: gaps between stacked segments. */
  canvas: string;
}

const read = (style: CSSStyleDeclaration, name: string, fallback: string) =>
  style.getPropertyValue(name).trim() || fallback;

/**
 * The chart colours as plain values. Recharts writes colours into SVG attributes, so they are read from the theme
 * variables (which lib/theme.ts sets at startup, tenant brand included) rather than passed as `var(...)`.
 */
export function useChartColors(): ChartColors {
  return useMemo(() => {
    const style = getComputedStyle(document.documentElement);
    return {
      series: [1, 2, 3, 4, 5, 6].map((i) => read(style, `--chart-${i}`, '#6b7280')),
      other: read(style, '--chart-other', '#9ca3af'),
      prev: read(style, '--chart-prev', '#c4c8cf'),
      grid: read(style, '--chart-grid', '#eef0f3'),
      brand: read(style, '--brand', '#2f4bd9'),
      ink: read(style, '--ink', '#1f2430'),
      muted: read(style, '--muted', '#6b7280'),
      line: read(style, '--line', '#e5e7eb'),
      canvas: read(style, '--canvas', '#ffffff'),
    };
  }, []);
}

/** The colour of a slot from seriesColors.assignSlots (-1 is "Other"). */
export const slotColor = (colors: ChartColors, slot: number | undefined) =>
  slot == null || slot < 0 ? colors.other : colors.series[slot];
