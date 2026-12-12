/** Colours a tenant may override. Anything missing keeps the default from theme.css. */
export interface TenantTheme {
  brand?: string;
  stageDone?: string;
  danger?: string;
  logoUrl?: string;
}

const DARK_INK = '#111827';

/** Applies a tenant's colours to the CSS variables every component reads from. */
export function applyTheme(theme?: TenantTheme | null) {
  const root = document.documentElement.style;
  const brand = theme?.brand || import.meta.env.VITE_THEME_BRAND;

  if (brand) {
    root.setProperty('--brand', brand);
    root.setProperty('--brand-strong', `color-mix(in oklab, ${brand} 82%, black)`);
    root.setProperty('--brand-soft', `color-mix(in oklab, ${brand} 11%, white)`);
    root.setProperty('--brand-ink', readableInk(brand));
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', brand);
  }
  if (theme?.stageDone) {
    root.setProperty('--stage-done', theme.stageDone);
    root.setProperty('--stage-done-soft', `color-mix(in oklab, ${theme.stageDone} 12%, white)`);
  }
  if (theme?.danger) {
    root.setProperty('--danger', theme.danger);
    root.setProperty('--danger-soft', `color-mix(in oklab, ${theme.danger} 10%, white)`);
  }
}

/** White or near-black, whichever reads better on the given background. */
function readableInk(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return '#ffffff';
  const l = luminance(rgb);
  const onWhite = 1.05 / (l + 0.05);
  const onDark = (l + 0.05) / (luminance([17, 24, 39]) + 0.05);
  return onWhite >= 4.5 || onWhite >= onDark ? '#ffffff' : DARK_INK;
}

function parseHex(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
