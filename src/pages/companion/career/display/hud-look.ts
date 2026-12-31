import { CAREER_STAT_KEYS } from '@/components/game/career-types';
import { isHexColor } from './block-style';

export const LOOK_COLORS = [...CAREER_STAT_KEYS, 'good', 'high', 'warn', 'bad'] as const;
export type LookColor = (typeof LOOK_COLORS)[number];

export type HudPalette = 'game' | 'colorblind' | 'plain';
export type HudHighlight = 'best' | 'all' | 'none';
export type HudDividers = 'full' | 'faint' | 'none';

export interface HudLook {
  palette: HudPalette;
  /** Colors the player picked over the palette, as six-digit hex. */
  colors: Partial<Record<LookColor, string>>;
  highlight: HudHighlight;
  dividers: HudDividers;
  /** Backdrop behind all panels, from 0 for none to 100 for solid. */
  backdrop: number;
  /** Overall HUD scale percentage, from 0 to 200. */
  scale: number;
  failWarn: number;
  failDanger: number;
}

interface ThemeColor {
  dark: string;
  light: string;
}

type Palette = Record<LookColor, ThemeColor>;

const gamePalette: Palette = {
  speed: { dark: '#64b5f6', light: '#1769aa' },
  stamina: { dark: '#ef9a9a', light: '#b42335' },
  power: { dark: '#ffcc80', light: '#a65d00' },
  guts: { dark: '#ce93d8', light: '#7b2b88' },
  wit: { dark: '#81c784', light: '#287a31' },
  good: { dark: '#4ade80', light: '#15803d' },
  high: { dark: '#38bdf8', light: '#0369a1' },
  warn: { dark: '#fbbf24', light: '#b45309' },
  bad: { dark: '#f87171', light: '#dc2626' }
};

// Hues from the Okabe-Ito set, which stay apart with red-green color blindness.
const colorblindPalette: Palette = {
  speed: { dark: '#56b4e9', light: '#0072b2' },
  stamina: { dark: '#ff9461', light: '#a84300' },
  power: { dark: '#f0e442', light: '#7a6a00' },
  guts: { dark: '#e3a1c8', light: '#93457a' },
  wit: { dark: '#2fc49b', light: '#00664a' },
  good: { dark: '#56b4e9', light: '#0072b2' },
  high: { dark: '#a3d5f2', light: '#33658a' },
  warn: { dark: '#f0e442', light: '#7a6a00' },
  bad: { dark: '#ff9461', light: '#a84300' }
};

const plainStat: ThemeColor = { dark: '#d4d8de', light: '#374151' };
const plainPalette: Palette = {
  ...gamePalette,
  speed: plainStat,
  stamina: plainStat,
  power: plainStat,
  guts: plainStat,
  wit: plainStat,
  high: plainStat
};

const PALETTES: Record<HudPalette, Palette> = {
  game: gamePalette,
  colorblind: colorblindPalette,
  plain: plainPalette
};

export const FAIL_RATE = { min: 1, max: 60 };
export const HUD_SCALE = { min: 0, max: 200, step: 5 } as const;
export const HUD_SCALE_FLOOR = 0.2;

export const DEFAULT_LOOK: HudLook = {
  palette: 'game',
  colors: {},
  highlight: 'best',
  dividers: 'full',
  backdrop: 100,
  scale: 100,
  failWarn: 1,
  failDanger: 15
};

export function hudScaleFactor(scale: number): number {
  if (!Number.isFinite(scale)) return 1;

  const clamped = Math.max(HUD_SCALE.min, Math.min(HUD_SCALE.max, scale));
  return Math.max(HUD_SCALE_FLOOR, clamped / 100);
}

function readChoice<Value extends string>(
  value: unknown,
  choices: readonly Value[],
  fallback: Value
): Value {
  return choices.find((choice) => choice === value) ?? fallback;
}

function readFailRate(value: unknown, fallback: number) {
  if (typeof value !== 'number' || !Number.isInteger(value)) return fallback;

  return value >= FAIL_RATE.min && value <= FAIL_RATE.max ? value : fallback;
}

export function readLook(value: unknown): HudLook {
  const saved: Partial<Record<string, unknown>> =
    typeof value === 'object' && value !== null ? { ...value } : {};
  const savedColors: Partial<Record<string, unknown>> =
    typeof saved.colors === 'object' && saved.colors !== null ? { ...saved.colors } : {};

  const colors: HudLook['colors'] = {};
  for (const key of LOOK_COLORS) {
    const color = savedColors[key];
    if (isHexColor(color)) colors[key] = color.toLowerCase();
  }

  const failWarn = readFailRate(saved.failWarn, DEFAULT_LOOK.failWarn);
  const failDanger = readFailRate(saved.failDanger, DEFAULT_LOOK.failDanger);

  return {
    palette: readChoice(saved.palette, ['game', 'colorblind', 'plain'], DEFAULT_LOOK.palette),
    colors,
    highlight: readChoice(saved.highlight, ['best', 'all', 'none'], DEFAULT_LOOK.highlight),
    dividers: readChoice(saved.dividers, ['full', 'faint', 'none'], DEFAULT_LOOK.dividers),
    backdrop:
      typeof saved.backdrop === 'number' &&
      Number.isInteger(saved.backdrop) &&
      saved.backdrop >= 0 &&
      saved.backdrop <= 100
        ? saved.backdrop
        : DEFAULT_LOOK.backdrop,
    scale:
      typeof saved.scale === 'number' &&
      Number.isInteger(saved.scale) &&
      saved.scale >= HUD_SCALE.min &&
      saved.scale <= HUD_SCALE.max
        ? saved.scale
        : DEFAULT_LOOK.scale,
    failWarn,
    failDanger: Math.max(failWarn, failDanger)
  };
}

export function lookColor(look: HudLook, key: LookColor, theme: 'light' | 'dark') {
  return look.colors[key] ?? PALETTES[look.palette][key][theme];
}

function colorVariable(key: LookColor) {
  return CAREER_STAT_KEYS.some((stat) => stat === key) ? `--stat-${key}` : `--hud-${key}`;
}

/** Custom properties for the HUD frame. The panels inherit them. */
export function lookStyle(look: HudLook): string {
  const rules = LOOK_COLORS.map((key) => {
    const { light, dark } = PALETTES[look.palette][key];
    const color = look.colors[key] ?? `light-dark(${light}, ${dark})`;
    return `${colorVariable(key)}: ${color}`;
  });

  if (look.backdrop < 100) {
    const surface = `color-mix(in srgb, var(--card-surface-bg) ${look.backdrop}%, transparent)`;
    rules.push(
      `--hud-backdrop: ${surface}`,
      `--block-fill: transparent`,
      `--hud-block-surface-opacity: ${look.backdrop}%`
    );
  }

  if (look.dividers !== 'full') {
    const strength = look.dividers === 'none' ? '0' : '0.03';
    rules.push(`--border-subtle: rgb(var(--on-surface-rgb) / ${strength})`);
  }

  return rules.join('; ');
}

export function failTone(rate: number | null, look: HudLook): 'safe' | 'warn' | 'danger' {
  if (rate === null || rate < look.failWarn) return 'safe';

  return rate >= look.failDanger ? 'danger' : 'warn';
}
