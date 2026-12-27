import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TEXT,
  loadCompanionText,
  nearestTextSize,
  saveCompanionText,
  type CompanionText
} from './appearance';

const textKey = 'uma:companion-text-v1';

describe('Companion text preferences', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem(textKey);
  });

  it('starts at 14px with the default weight', () => {
    expect(loadCompanionText()).toEqual({ size: 14, weight: 'default' });
  });

  it.each([
    { size: 12, weight: 'medium' },
    { size: 20, weight: 'bold' }
  ] satisfies CompanionText[])('restores $size px $weight text from local storage', (text) => {
    expect(saveCompanionText(text)).toBe(true);
    expect(loadCompanionText()).toEqual(text);
  });

  it.each([
    [4, 12],
    [15.4, 15],
    [99, 20]
  ])('moves a typed size of %s to the nearest allowed size', (typed, expected) => {
    expect(nearestTextSize(typed)).toBe(expected);
  });

  it('replaces a percentage saved by older versions but keeps its weight', () => {
    localStorage.setItem(textKey, JSON.stringify({ size: 135, weight: 'bold' }));

    expect(loadCompanionText()).toEqual({ size: 14, weight: 'bold' });
  });

  it.each([11, 21, 14.5, '16', null])('ignores invalid size %j and preserves weight', (size) => {
    localStorage.setItem(textKey, JSON.stringify({ size, weight: 'medium' }));

    expect(loadCompanionText()).toEqual({ size: 14, weight: 'medium' });
  });

  it('keeps a valid size when the weight is unknown', () => {
    localStorage.setItem(textKey, JSON.stringify({ size: 16, weight: 'heavy' }));

    expect(loadCompanionText()).toEqual({ size: 16, weight: 'default' });
  });

  it.each(['{', 'null', 'true'])('recovers from invalid stored preferences %s', (raw) => {
    localStorage.setItem(textKey, raw);

    expect(loadCompanionText()).toEqual(DEFAULT_TEXT);
  });

  it('returns defaults and reports failed saves when browser storage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined);

    expect(loadCompanionText()).toEqual(DEFAULT_TEXT);
    expect(saveCompanionText({ size: 16, weight: 'bold' })).toBe(false);
  });
});
