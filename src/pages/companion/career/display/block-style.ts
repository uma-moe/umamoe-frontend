export const BLOCK_STYLE_LIMITS = {
  fillOpacity: { min: 0, max: 100 },
  borderWidth: { min: 0, max: 6 },
  radius: { min: 0, max: 32 },
  padding: { min: 0, max: 32 }
} as const;

type StyleNumber = keyof typeof BLOCK_STYLE_LIMITS;

/** Looks that every block on the HUD can have, whatever it shows. */
export interface BlockStyle {
  fill?: string;
  fillOpacity?: number;
  textColor?: string;
  borderColor?: string;
  borderWidth?: number;
  radius?: number;
  padding?: number;
}

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

export function readBlockStyle(saved: Partial<Record<string, unknown>>): BlockStyle {
  const style: BlockStyle = {};
  for (const key of ['fill', 'textColor', 'borderColor'] as const) {
    const color = saved[key];
    if (isHexColor(color)) style[key] = color.toLowerCase();
  }

  let key: StyleNumber;
  for (key in BLOCK_STYLE_LIMITS) {
    const { min, max } = BLOCK_STYLE_LIMITS[key];
    const value = saved[key];
    if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max) {
      style[key] = value;
    }
  }

  return style;
}

function faded(color: string, percent: number) {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
}

export function isBlockTranslucent(style: BlockStyle | undefined, backdrop = 100): boolean {
  if (style?.fillOpacity !== undefined) return style.fillOpacity < 100;
  if (style?.fill !== undefined) return false;
  return backdrop < 100;
}

export function blockStyle(style: BlockStyle | undefined): string {
  if (!style) return '';

  const rules: string[] = [];
  const { fill, fillOpacity, textColor, borderColor, borderWidth, radius, padding } = style;
  if (fill !== undefined || fillOpacity !== undefined) {
    const opacity = fillOpacity ?? 100;
    const surface = faded(fill ?? 'var(--hud-surface-card, var(--card-surface-bg))', opacity);
    rules.push(`--block-fill: ${surface}`, `--block-surface-opacity: ${opacity}%`);
  }

  if (textColor) {
    rules.push(
      `--text-primary: ${textColor}`,
      `--color-text: ${textColor}`,
      `--text-secondary: ${faded(textColor, 75)}`,
      `--color-text-muted: ${faded(textColor, 75)}`,
      `--text-muted: ${faded(textColor, 60)}`,
      `--color-text-subtle: ${faded(textColor, 60)}`,
      `color: ${textColor}`
    );
  }

  if (borderColor) rules.push(`--block-border-color: ${borderColor}`);
  if (borderWidth !== undefined) rules.push(`--block-border-width: ${borderWidth}px`);
  if (radius !== undefined) rules.push(`--block-radius: ${radius}px`);
  if (padding !== undefined) rules.push(`--block-padding: ${padding}px`);

  return rules.join('; ');
}
