import { describe, expect, it } from 'vitest';
import {
  buildBackgroundBars,
  fullSpurtNeedAt,
  hpCalculatorChartOption,
  spurtViewStartDistance,
  type HpCourseEvent
} from './hp-chart';

const band = {
  distance_m: [0, 500, 1000, 1334, 1600, 1900, 2000],
  p10: [2400, 2000, 1500, 1100, 620, 40, 0],
  p50: [2400, 2020, 1520, 1131, 650, 70, 0],
  p90: [2400, 2040, 1540, 1160, 680, 100, 0]
};

describe('Reusable HP chart option', () => {
  it('computes spurt zoom start shortly before the check distance', () => {
    expect(spurtViewStartDistance(1334, 2000)).toBe(1250);
    expect(spurtViewStartDistance(undefined, 2000)).toBe(0);
    expect(fullSpurtNeedAt(1334, { at: 1334, check: 1131, need: 1218 }, 2000)).toBeCloseTo(1218);
    expect(fullSpurtNeedAt(2000, { at: 1334, check: 1131, need: 1218 }, 2000)).toBeCloseTo(0);
  });

  it('packs overlapping race modes and spurt delay onto distinct labeled background bar lanes', () => {
    const events: HpCourseEvent[] = [
      {
        kind: 'mode',
        label: 'Rushed in 14% of races, early to mid race',
        detail: 'Rushed',
        at: 170,
        length: 580,
        source: 'plan'
      },
      {
        kind: 'mode',
        label: 'Downhill 83%',
        detail: 'Downhill',
        at: 625,
        length: 300,
        source: 'plan'
      },
      {
        kind: 'mode',
        label: 'Spot struggle',
        detail: 'Spot struggle',
        at: 180,
        length: 220,
        source: 'plan'
      },
      {
        kind: 'mode',
        label: 'Duel',
        detail: 'Duel',
        at: 1690,
        length: 310,
        source: 'plan'
      }
    ];

    const bars = buildBackgroundBars({
      events,
      decision: { at: 1334, check: 1131, need: 1218, delayedStart: 1450 },
      xMin: 0,
      distance: 2000
    });

    expect(bars.map((bar) => [bar.label, bar.lane])).toEqual([
      ['Rushed 14%', 0],
      ['Spot struggle', 1],
      ['Downhill 83%', 2],
      ['Spurt delay', 0],
      ['Duel', 1]
    ]);
    expect(new Set(bars.map((bar) => bar.color)).size).toBe(5);
  });

  it('renders phase bars, mode bars, check marks, and spurt zoom cleanly', () => {
    const events: HpCourseEvent[] = [
      {
        kind: 'debuff',
        label: 'Racing Spirit: Stamina',
        detail: 'Racing Spirit: Stamina at 1,791 m',
        at: 1791,
        hpDelta: -48,
        source: 'owned'
      },
      {
        kind: 'mode',
        label: 'Duel',
        detail: 'Duel',
        at: 1690,
        length: 310,
        source: 'plan'
      }
    ];

    const fullOpt = hpCalculatorChartOption({
      distance: 2000,
      band,
      maxHp: 2400,
      decision: { at: 1334, check: 1131, need: 1218, delayedStart: 1410 },
      exhaustedAt: 1920,
      events,
      view: 'full',
      dark: true
    });

    const spurtOpt = hpCalculatorChartOption({
      distance: 2000,
      band,
      maxHp: 2400,
      decision: { at: 1334, check: 1131, need: 1218, delayedStart: 1410 },
      exhaustedAt: 1920,
      events,
      view: 'spurt',
      dark: true
    });

    const fullX = fullOpt.xAxis as { min: number; max: number };
    const spurtX = spurtOpt.xAxis as { min: number; max: number };
    const fullY = fullOpt.yAxis as { max: number };
    const spurtY = spurtOpt.yAxis as { max: number };

    expect(fullX.min).toBe(0);
    expect(spurtX.min).toBe(1250);
    expect(spurtY.max).toBeLessThan(fullY.max);

    const fullSeries = (fullOpt.series as Array<{ name: string }>).map((s) => s.name);
    expect(fullSeries).toContain('Phase sections');
    expect(fullSeries).toContain('Mode bars');
    expect(fullSeries).toContain('Median HP');
    expect(fullSeries).toContain('Full-spurt need');
    expect(fullSeries).toContain('HP marks');
    expect(fullSeries).toContain('HP skills');

    const medianSeries = (fullOpt.series as Array<{ name: string; areaStyle?: unknown }>).find(
      (s) => s.name === 'Median HP'
    );
    expect(medianSeries?.areaStyle).toBeUndefined();
  });

  it('omits the 80% range series for single-race bands with zero spread', () => {
    const single = {
      distance_m: [0, 800, 1600],
      p10: [2000, 1100, 120],
      p50: [2000, 1100, 120],
      p90: [2000, 1100, 120]
    };

    const opt = hpCalculatorChartOption({
      distance: 1600,
      band: single,
      maxHp: 2000,
      events: [],
      view: 'full',
      dark: true
    });

    const names = (opt.series as Array<{ name: string }>).map((s) => s.name);
    expect(names).not.toContain('HP 80% range');
  });
});
