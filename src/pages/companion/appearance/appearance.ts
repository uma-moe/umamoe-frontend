export const MIN_WINDOW_OPACITY = 35;
export const MIN_TEXT_SIZE = 12;
export const MAX_TEXT_SIZE = 20;

export type TextWeight = 'default' | 'medium' | 'bold';

export interface CompanionText {
  /** Main text size in pixels. Small text and titles follow it in companion.css. */
  size: number;
  weight: TextWeight;
}

export const DEFAULT_TEXT: CompanionText = { size: 14, weight: 'default' };
const TEXT_KEY = 'uma:companion-text-v1';

export function isWindowOpacity(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_WINDOW_OPACITY &&
    value <= 100
  );
}

export function isTextWeight(value: unknown): value is TextWeight {
  return value === 'default' || value === 'medium' || value === 'bold';
}

export function isTextSize(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_TEXT_SIZE &&
    value <= MAX_TEXT_SIZE
  );
}

export function nearestTextSize(value: number): number {
  return Math.min(MAX_TEXT_SIZE, Math.max(MIN_TEXT_SIZE, Math.round(value)));
}

export function loadCompanionText(): CompanionText {
  try {
    const saved = localStorage.getItem(TEXT_KEY);
    if (!saved) return DEFAULT_TEXT;

    const value: unknown = JSON.parse(saved);
    if (!value || typeof value !== 'object') return DEFAULT_TEXT;

    return {
      size: 'size' in value && isTextSize(value.size) ? value.size : DEFAULT_TEXT.size,
      weight: 'weight' in value && isTextWeight(value.weight) ? value.weight : DEFAULT_TEXT.weight
    };
  } catch {
    return DEFAULT_TEXT;
  }
}

export function saveCompanionText(text: CompanionText): boolean {
  try {
    localStorage.setItem(TEXT_KEY, JSON.stringify(text));
    return true;
  } catch {
    return false;
  }
}

export const TEXT_WEIGHT_STYLES = {
  default: { weight: undefined, stroke: undefined },
  medium: { weight: 550, stroke: '0.012em' },
  bold: { weight: 700, stroke: '0.024em' }
} satisfies Record<TextWeight, { weight?: number; stroke?: string }>;
