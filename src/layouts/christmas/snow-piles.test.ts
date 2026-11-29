import { describe, expect, it } from 'vitest';
import {
  createSnowPile,
  depositSnow,
  scoopSnowPile,
  shakeSnowPile,
  snowHeightAt
} from './snow-piles';

const cardRect = {
  left: 100,
  top: 200,
  right: 400,
  bottom: 290,
  width: 300,
  height: 90,
  x: 100,
  y: 200,
  toJSON: () => ({})
} as DOMRect;

describe('snow-piles', () => {
  it('tapers snow smoothly at card corners and varies asymmetric profiles across seeds', () => {
    const first = createSnowPile(1, 13);
    const second = createSnowPile(2, 13);

    expect(first.heights[0]).toBe(0);
    expect(first.heights[first.heights.length - 1]).toBe(0);
    expect(snowHeightAt(first, 170, 100, 300)).toBeGreaterThan(2);
    expect(snowHeightAt(second, 330, 100, 300)).toBeGreaterThan(2);
    expect(Array.from(first.heights)).not.toEqual(Array.from(second.heights));
  });

  it('builds full-width edge-to-edge snowbanks for strip surfaces without icicles', () => {
    const strip = createSnowPile(5, { maxHeight: 8.5, kind: 'strip' });

    expect(strip.heights.length).toBeGreaterThan(36);
    expect(strip.heights[0]).toBeGreaterThan(1);
    expect(strip.heights[strip.heights.length - 1]).toBeGreaterThan(1);
    expect(strip.icicles).toHaveLength(0);
  });

  it('accumulates landed snowflakes up to the pile cap without overflowing', () => {
    const pile = createSnowPile(3, { maxHeight: 9, kind: 'panel' });
    const before = snowHeightAt(pile, 250, 100, 300);

    depositSnow(pile, 250, 100, 300, 2, 9);
    const afterOne = snowHeightAt(pile, 250, 100, 300);

    for (let step = 0; step < 30; step++) depositSnow(pile, 250, 100, 300, 2.5, 9);
    const capped = snowHeightAt(pile, 250, 100, 300);

    expect(afterOne).toBeGreaterThan(before);
    expect(capped).toBeLessThanOrEqual(9);
  });

  it('brushes sparkling snow off where the cursor sweeps and shakes a gentle flurry', () => {
    const pile = createSnowPile(4, 13);
    const peakX = 320;
    const peakBefore = snowHeightAt(pile, peakX, 100, 300);

    const scooped = scoopSnowPile(pile, cardRect, peakX, cardRect.top - peakBefore + 2, 40);
    const afterScoop = snowHeightAt(pile, peakX, 100, 300);

    expect(scooped.length).toBeGreaterThan(0);
    expect(afterScoop).toBeLessThan(peakBefore);

    const flurry = shakeSnowPile(pile, cardRect, 0.45);
    expect(flurry.length).toBeGreaterThan(0);
    expect(snowHeightAt(pile, peakX, 100, 300)).toBeLessThan(afterScoop);
  });
});
