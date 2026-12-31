import { describe, expect, it } from 'vitest';
import {
  chooseCompanionStageLayout,
  COMPANION_MAX_STAGE_WIDTH,
  COMPANION_STAGE_PAD_X,
  COMPANION_STAGE_PAD_Y,
  computeCompanionStageGeometry,
  createStageHeightStabilizer,
  createViewportWidthStabilizer
} from './companion-scale';

describe('chooseCompanionStageLayout', () => {
  it.each([
    { window: '1080p half screen', width: 881, height: 1008, layout: 'wide' },
    { window: '1080p Career Slot', width: 985, height: 1040, layout: 'wide' },
    { window: '4K fullscreen', width: 3600, height: 2100, layout: 'wide' },
    { window: 'beside the game', width: 588, height: 1000, layout: 'tall' },
    { window: 'narrow and short', width: 593, height: 549, layout: 'tall' },
    { window: '4K tall', width: 998, height: 1750, layout: 'tall' }
  ])('uses the $layout layout for a $window window', ({ width, height, layout }) => {
    expect(chooseCompanionStageLayout(width, height, true)).toBe(layout);
  });

  it('gives larger text a full row in a half-screen window', () => {
    expect(chooseCompanionStageLayout(900, 1008, true, 14)).toBe('wide');
    expect(chooseCompanionStageLayout(900, 1008, true, 20)).toBe('tall');
    expect(chooseCompanionStageLayout(1300, 1008, true, 20)).toBe('wide');
  });

  it('keeps other tabs and unmeasured windows on the wide layout', () => {
    expect(chooseCompanionStageLayout(588, 1000, false)).toBe('wide');
    expect(chooseCompanionStageLayout(0, 1000, true)).toBe('wide');
  });
});

describe('computeCompanionStageGeometry', () => {
  it.each([
    { window: 'beside the game', availWidth: 593, availHeight: 879 },
    { window: 'short', availWidth: 593, availHeight: 549 },
    { window: 'phone', availWidth: 323, availHeight: 774 }
  ])('keeps text at full size in a $window window', ({ availWidth, availHeight }) => {
    const geometry = computeCompanionStageGeometry({ availWidth, availHeight, layout: 'tall' });

    expect(geometry).toEqual({
      scale: 1,
      stageWidth: availWidth - COMPANION_STAGE_PAD_X,
      stageHeight: availHeight - COMPANION_STAGE_PAD_Y
    });
  });

  it('scrolls content that is too tall instead of zooming out', () => {
    const window = { availWidth: 1300, availHeight: 1000, layout: 'wide' } as const;

    expect(computeCompanionStageGeometry({ ...window, naturalHeight: 1400 }).scale).toBe(1);
    expect(computeCompanionStageGeometry({ ...window, naturalHeight: 800 }).scale).toBe(1.24);
  });

  it.each([
    { window: '4K fullscreen', availWidth: 3600, availHeight: 2100, layout: 'wide' },
    { window: '4K tall', availWidth: 998, availHeight: 1850, layout: 'tall' }
  ] as const)('zooms up to fill a $window window without overflowing it', (input) => {
    const naturalHeight = 900;
    const { scale, stageWidth } = computeCompanionStageGeometry({ ...input, naturalHeight });

    expect(scale).toBeGreaterThan(1.4);
    expect(naturalHeight * scale).toBeLessThanOrEqual(input.availHeight);
    expect(stageWidth * scale).toBeLessThanOrEqual(input.availWidth);
    expect(stageWidth).toBeLessThanOrEqual(COMPANION_MAX_STAGE_WIDTH);
  });

  it('applies userScale from 0 to 200% and preserves full window width when shrunk', () => {
    const base = computeCompanionStageGeometry({
      availWidth: 2560,
      availHeight: 1400,
      layout: 'wide',
      naturalHeight: 900
    });
    const shrunk = computeCompanionStageGeometry({
      availWidth: 2560,
      availHeight: 1400,
      layout: 'wide',
      naturalHeight: 900,
      userScale: 0.6
    });
    const enlarged = computeCompanionStageGeometry({
      availWidth: 2560,
      availHeight: 1400,
      layout: 'wide',
      naturalHeight: 900,
      userScale: 1.5
    });

    expect(shrunk.scale).toBeCloseTo(base.scale * 0.6, 2);
    expect(shrunk.stageWidth * shrunk.scale).toBeGreaterThan(2500);
    expect(enlarged.scale).toBeCloseTo(base.scale * 1.5, 2);
    expect(enlarged.stageWidth * enlarged.scale).toBeLessThanOrEqual(2560);
  });
});

describe('createStageHeightStabilizer', () => {
  it('breaks exact 2-cycle and fuzzy 4-cycle height oscillations and unlocks on context change', () => {
    const stab = createStageHeightStabilizer(1271);
    const ctxA = '640x980|tall|career|1';
    expect(stab.reconcile(1289, 100, ctxA)).toBe(1289);
    expect(stab.reconcile(1271, 116, ctxA)).toBe(1289);
    expect(stab.reconcile(1289, 132, ctxA)).toBe(1289);
    expect(stab.reconcile(1271, 148, ctxA)).toBe(1289);

    const ctxB = '640x1040|tall|career|1';
    expect(stab.reconcile(1271, 200, ctxB)).toBe(1271);

    const fuzzy = createStageHeightStabilizer(2250);
    expect(fuzzy.reconcile(2268, 100, ctxA)).toBe(2268);
    expect(fuzzy.reconcile(2249, 116, ctxA)).toBe(2268);
    expect(fuzzy.reconcile(2267, 132, ctxA)).toBe(2268);
  });

  it('allows genuine non-cycling shrinks and growth', () => {
    const stab = createStageHeightStabilizer(1350);
    const ctx = '1280x900|wide|career|1';
    expect(stab.reconcile(1150, 100, ctx)).toBe(1150);
    expect(stab.reconcile(1210, 900, ctx)).toBe(1210);
  });

  it('accepts a shorter saved layout after resetting a height lock in the same window', () => {
    const stabilizer = createStageHeightStabilizer(1280);
    const context = '960x1008|wide|career|1|turn';
    stabilizer.reconcile(1296, 100, context);
    expect(stabilizer.reconcile(1280, 116, context)).toBe(1296);

    stabilizer.reset();

    expect(stabilizer.reconcile(1120, 132, context)).toBe(1120);
  });

  it('drops stale pre-CSS spikes and old-context heights on large drops and context switches', () => {
    const stab = createStageHeightStabilizer(900);
    const ctxCockpit = '1280x900|wide|career|1|0';
    const ctxSpark = '1280x900|wide|career|1|1';
    expect(stab.reconcile(5212, 100, ctxCockpit)).toBe(5212);
    expect(stab.reconcile(1029, 116, ctxCockpit)).toBe(1029);
    expect(stab.reconcile(1005, 132, ctxCockpit)).toBe(1005);
    expect(stab.reconcile(1006, 148, ctxCockpit)).toBe(1029);

    expect(stab.reconcile(768, 200, ctxSpark)).toBe(768);
    expect(stab.reconcile(764, 216, ctxSpark)).toBe(768);
    expect(stab.reconcile(768, 232, ctxSpark)).toBe(768);
  });
});

describe('createViewportWidthStabilizer', () => {
  it('locks classic scrollbar-width 2-cycles within the same window size and unlocks on resize', () => {
    const stab = createViewportWidthStabilizer(588);
    expect(stab.reconcile(573, 100, '640x980')).toBe(573);
    expect(stab.reconcile(588, 116, '640x980')).toBe(573);
    expect(stab.reconcile(588, 132, '640x980')).toBe(573);
    expect(stab.reconcile(748, 200, '800x980')).toBe(748);
  });
});
