import { Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { animate } from './chartTheme';
import { useChartColors } from './useChartColors';

/**
 * A trend line with no axes, for a stat card. Decorative: the card states the figures, and the trend chart below
 * has them in full, so it is hidden from screen readers. A missing value (no rate) breaks the line.
 */
export function Sparkline({ values }: { values: (number | null | undefined)[] }) {
  const c = useChartColors();
  const data = values.map((v, i) => ({ i, v: v ?? null }));
  // Fewer than two points, or nothing but zeros, has no shape worth drawing.
  if (data.filter((d) => d.v != null).length < 2 || data.every((d) => !d.v)) return null;
  return (
    <div aria-hidden className="h-8 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
          {/* Without an explicit x-axis the points do not span the card's width. */}
          <XAxis hide dataKey="i" type="number" domain={['dataMin', 'dataMax']} />
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Line type="monotone" dataKey="v" stroke={c.brand} strokeWidth={2} dot={false} connectNulls={false}
            isAnimationActive={animate()} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
