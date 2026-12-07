import { describe, expect, it } from 'vitest';
import {
  chooseCompanionStageLayout,
  COMPANION_DESIGN_WIDTH,
  COMPANION_STAGE_PAD_X,
  COMPANION_STAGE_PAD_Y,
  COMPANION_TALL_DESIGN_WIDTH,
  computeCompanionScale,
  computeCompanionStageGeometry
} from './companion-scale';

describe('chooseCompanionStageLayout', () => {
  it('picks wide for landscape, 1080p/4K Career Slot, and non-cockpit tabs, and tall for tall portrait windows', () => {
    expect(chooseCompanionStageLayout(985, 1040, true)).toBe('wide');
    expect(chooseCompanionStageLayout(3600, 2100, true)).toBe('wide');
    expect(chooseCompanionStageLayout(2037, 2060, true)).toBe('wide');
    expect(chooseCompanionStageLayout(588, 1000, true)).toBe('tall');
    expect(chooseCompanionStageLayout(998, 1750, true)).toBe('tall');
    expect(chooseCompanionStageLayout(588, 1000, false)).toBe('wide');
    expect(chooseCompanionStageLayout(0, 1000, true)).toBe('wide');
  });
});

describe('computeCompanionScale', () => {
  it('fits a 1080p Career Profile slot near 1:1 with zero vertical cutoff', () => {
    // 1037px Career Slot minus 52px compact right rail = 985px
    const scale = computeCompanionScale({
      availWidth: 985,
      availHeight: 1040,
      naturalHeight: 900,
      fitHeight: true
    });
    expect(scale).toBeCloseTo((985 - COMPANION_STAGE_PAD_X) / COMPANION_DESIGN_WIDTH, 3);
    expect(900 * scale).toBeLessThanOrEqual(1040 - COMPANION_STAGE_PAD_Y);
  });

  it('uses the tall stage to boost readability and fill height on Right Third and 4K tall windows', () => {
    const rightThirdTall = computeCompanionScale({
      availWidth: 640 - 52,
      availHeight: 1000,
      naturalHeight: 1260,
      fitHeight: true,
      designWidth: COMPANION_TALL_DESIGN_WIDTH
    });
    expect(rightThirdTall).toBeGreaterThan(0.75);
    expect(COMPANION_TALL_DESIGN_WIDTH * rightThirdTall).toBeLessThanOrEqual(640 - 52);
    expect(1260 * rightThirdTall).toBeLessThanOrEqual(1000 - COMPANION_STAGE_PAD_Y);

    const tall4k = computeCompanionScale({
      availWidth: 1050 - 52,
      availHeight: 1850,
      naturalHeight: 1260,
      fitHeight: true,
      designWidth: COMPANION_TALL_DESIGN_WIDTH
    });
    expect(tall4k).toBeGreaterThan(1.4);
    expect(1260 * tall4k).toBeLessThanOrEqual(1850 - COMPANION_STAGE_PAD_Y);
    expect(1260 * tall4k).toBeGreaterThanOrEqual(1850 - COMPANION_STAGE_PAD_Y - 2);
    expect(COMPANION_TALL_DESIGN_WIDTH * tall4k).toBeLessThanOrEqual(1050 - 52);

    const slot720p = computeCompanionScale({
      availWidth: 691 - 52,
      availHeight: 720,
      naturalHeight: 900,
      fitHeight: true
    });
    expect(COMPANION_DESIGN_WIDTH * slot720p).toBeLessThanOrEqual(691 - 52);
    expect(900 * slot720p).toBeLessThanOrEqual(720);
  });

  it('scales by height on wide 1080p and 4K fullscreen viewports so the full window height is used', () => {
    const besideGame = computeCompanionScale({
      availWidth: 1351 - 52,
      availHeight: 1000,
      naturalHeight: 900,
      fitHeight: true
    });
    expect(besideGame).toBeCloseTo((1000 - COMPANION_STAGE_PAD_Y) / 900, 3);
    expect(900 * besideGame).toBeLessThanOrEqual(1000);
    expect(COMPANION_DESIGN_WIDTH * besideGame).toBeLessThanOrEqual(1351 - 52);

    const eventOpen = computeCompanionScale({
      availWidth: 1351 - 52,
      availHeight: 1000,
      naturalHeight: 1030,
      fitHeight: true
    });
    expect(1030 * eventOpen).toBeLessThanOrEqual(1000);

    const full1080p = computeCompanionScale({
      availWidth: 1920 - 240,
      availHeight: 1040,
      naturalHeight: 956,
      fitHeight: true
    });
    expect(956 * full1080p).toBeLessThanOrEqual(1040 - COMPANION_STAGE_PAD_Y);

    const full4k = computeCompanionScale({
      availWidth: 3840 - 240,
      availHeight: 2100,
      naturalHeight: 880,
      fitHeight: true
    });
    expect(full4k).toBeGreaterThan(2.3);
    expect(full4k).toBeLessThanOrEqual(3.6);
    expect(880 * full4k).toBeCloseTo(2100 - COMPANION_STAGE_PAD_Y, 0);
  });

  it('scales up smoothly on 1440p and 4K Career Slot and guards flat viewports safely', () => {
    const slot1440p = computeCompanionScale({
      availWidth: 1382 - 52,
      availHeight: 1440,
      naturalHeight: 900,
      fitHeight: true
    });
    expect(slot1440p).toBeGreaterThan(1.3);
    expect(slot1440p).toBeLessThanOrEqual(2.0);

    const slot4k = computeCompanionScale({
      availWidth: 2089 - 52,
      availHeight: 2100,
      naturalHeight: 880,
      fitHeight: true
    });
    expect(slot4k).toBeGreaterThan(2.0);
    expect(COMPANION_DESIGN_WIDTH * slot4k).toBeLessThanOrEqual(2089 - 52);

    const pancake = computeCompanionScale({
      availWidth: 1200,
      availHeight: 260,
      naturalHeight: 900,
      fitHeight: true
    });
    expect(pancake).toBeGreaterThanOrEqual(0.45);
  });

  it('scales by width only when fitHeight is false (Setup / Runs / Sync tabs) and guards invalid inputs', () => {
    const setupTab = computeCompanionScale({
      availWidth: 985,
      availHeight: 1000,
      naturalHeight: 2200,
      fitHeight: false
    });
    expect(setupTab).toBeCloseTo((985 - COMPANION_STAGE_PAD_X) / COMPANION_DESIGN_WIDTH, 3);

    const mobileSetup = computeCompanionStageGeometry({
      availWidth: 338,
      availHeight: 844,
      naturalHeight: 1600,
      fitHeight: false
    });
    expect(mobileSetup.stageWidth * mobileSetup.scale).toBeLessThanOrEqual(338);

    expect(
      computeCompanionScale({
        availWidth: 0,
        availHeight: 0,
        naturalHeight: 900,
        fitHeight: true
      })
    ).toBe(1);
  });

  it('expands logical stage width to fill 100% of available viewport width across 4K, 2K, and tall windows', () => {
    const tall4k = computeCompanionStageGeometry({
      availWidth: 1050 - 52,
      availHeight: 1850,
      naturalHeight: 1260,
      fitHeight: true,
      designWidth: COMPANION_TALL_DESIGN_WIDTH
    });
    expect(tall4k.stageWidth * tall4k.scale).toBeGreaterThanOrEqual(
      1050 - 52 - COMPANION_STAGE_PAD_X - 4
    );
    expect(tall4k.stageWidth * tall4k.scale).toBeLessThanOrEqual(1050 - 52);

    const full2k = computeCompanionStageGeometry({
      availWidth: 2560 - 64,
      availHeight: 1440,
      naturalHeight: 820,
      fitHeight: true
    });
    expect(full2k.stageWidth).toBeGreaterThan(COMPANION_DESIGN_WIDTH);
    expect(full2k.stageWidth * full2k.scale).toBeGreaterThanOrEqual(
      2560 - 64 - COMPANION_STAGE_PAD_X - 4
    );

    const full4k = computeCompanionStageGeometry({
      availWidth: 3840 - 64,
      availHeight: 2160,
      naturalHeight: 820,
      fitHeight: true
    });
    expect(full4k.scale).toBeGreaterThan(2.5);
    expect(full4k.stageWidth * full4k.scale).toBeGreaterThanOrEqual(
      3840 - 64 - COMPANION_STAGE_PAD_X - 4
    );
  });
});
