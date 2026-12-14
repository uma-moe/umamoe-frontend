import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TEXT,
  loadCompanionText,
  saveCompanionText,
  textStyle,
  type CompanionText
} from './appearance';

const textKey = 'uma:companion-text-v1';

describe('Companion text preferences', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem(textKey);
  });

  it('leaves font sizing and weight unchanged by default', () => {
    const text = loadCompanionText();

    expect(text).toEqual({ size: 100, weight: 'default' });
    expect(textStyle(text, 0.52)).toEqual({
      adjust: undefined,
      weight: undefined,
      stroke: undefined
    });
  });

  it.each([
    { size: 90, weight: 'medium' },
    { size: 135, weight: 'bold' }
  ] satisfies CompanionText[])('restores $size% $weight text from local storage', (text) => {
    expect(saveCompanionText(text)).toBe(true);
    expect(loadCompanionText()).toEqual(text);
  });

  it('scales the measured font aspect with the requested size', () => {
    const style = textStyle({ size: 125, weight: 'bold' }, 0.52);

    expect(style.adjust).toBeCloseTo(0.65);
    expect(style.weight).toBe(700);
  });

  it.each([85, 140, 103, '110', null])('ignores invalid size %j and preserves weight', (size) => {
    localStorage.setItem(textKey, JSON.stringify({ size, weight: 'medium' }));

    expect(loadCompanionText()).toEqual({ size: 100, weight: 'medium' });
  });

  it('keeps a valid size when the weight is unknown', () => {
    localStorage.setItem(textKey, JSON.stringify({ size: 115, weight: 'heavy' }));

    expect(loadCompanionText()).toEqual({ size: 115, weight: 'default' });
  });

  it.each(['{', 'null', 'true'])('recovers from invalid stored preferences %s', (raw) => {
    localStorage.setItem(textKey, raw);

    expect(loadCompanionText()).toEqual(DEFAULT_TEXT);
  });

  it('returns defaults and reports failed saves when browser storage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined);

    expect(loadCompanionText()).toEqual(DEFAULT_TEXT);
    expect(saveCompanionText({ size: 105, weight: 'bold' })).toBe(false);
  });
});
