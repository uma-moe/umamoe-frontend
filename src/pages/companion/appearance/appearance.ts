export const MIN_WINDOW_OPACITY = 35;
export const MIN_TEXT_SIZE = 90;
export const MAX_TEXT_SIZE = 135;
export const TEXT_SIZE_STEP = 5;

export type TextWeight = 'default' | 'medium' | 'bold';

export interface CompanionText {
  size: number;
  weight: TextWeight;
}

export const DEFAULT_TEXT: CompanionText = { size: 100, weight: 'default' };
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

function isTextSize(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    value >= MIN_TEXT_SIZE &&
    value <= MAX_TEXT_SIZE &&
    value % TEXT_SIZE_STEP === 0
  );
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

// Match the installed UI font so the same percentage scales both px and rem labels.
export function measureTextAspect(): number {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return 0.52;

  context.font = `200px ${getComputedStyle(document.body).fontFamily}`;
  const ratio = context.measureText('x').actualBoundingBoxAscent / 200;
  return ratio > 0 && ratio < 1 ? ratio : 0.52;
}

const strength = {
  default: { weight: undefined, stroke: undefined },
  medium: { weight: 550, stroke: '0.012em' },
  bold: { weight: 700, stroke: '0.024em' }
};

export function textStyle(text: CompanionText, aspect: number) {
  return {
    adjust: text.size === 100 ? undefined : (text.size * aspect) / 100,
    ...strength[text.weight]
  };
}
