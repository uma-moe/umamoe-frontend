import { describe, expect, it } from 'vitest';
import type { PaceTurn } from '../turn-pace';
import { analyzeTrainingRun } from '../training-analysis';
import { exampleRun } from '../logs/example';
import { trendPlot, turnTrend, turnWindow } from './scenario-trends';

function turn(turn: number, gap: number): PaceTurn {
  return {
    turn,
    runs: 16,
    stats: { anchors: [] },
    median: 100,
    topTen: 100 + gap,
    medianStats: [20, 20, 20, 20, 20],
    highStats: [30, 20, 25, 30, 30],
    medianSp: 0,
    medianBonds: 0
  };
}

describe('community turn progression', () => {
  it('distinguishes the widest gap from its largest single-turn increase', () => {
    const points = [turn(1, 3), turn(2, 20), turn(3, 25), turn(4, 17)];

    const trend = turnTrend(points, 'Stats');

    expect(trend.jump).toEqual({ turn: 2, change: 17 });
    expect(trend.widest).toEqual({ turn: 3, gap: 25 });
  });

  it('does not bridge a missing turn with a line or an apparent gap increase', () => {
    const points = [turn(1, 4), turn(2, 3), turn(4, 250)];

    const trend = turnTrend(points, 'Stats');
    const plot = trendPlot(trend, 512);

    expect(trend.jump).toBeUndefined();
    expect(plot.lines[0]?.singles).toHaveLength(1);
    expect(plot.lines[1]?.singles).toHaveLength(1);
    expect(plot.lines[0]?.singles[0]?.x).toBe(plot.x(4));
  });

  it('preserves zero SP and leaves a missing P90 empty', () => {
    const points = [{ ...turn(1, 0), highSp: 0 }, turn(2, 0), { ...turn(3, 0), highSp: 15 }];

    const trend = turnTrend(points, 'SP');

    expect(trend.values.map(({ gap }) => gap)).toEqual([0, undefined, 15]);
    expect(trend.jump).toBeUndefined();
    expect(trend.widest).toEqual({ turn: 3, gap: 15 });
  });

  it('shows only measured metrics and hides the gap axis for median-only data', () => {
    const points = [turn(72, 450), { ...turn(73, 700), medianFans: 0 }];

    const trend = turnTrend(points, 'Fans');
    const plot = trendPlot(trend, 278);

    expect(trend.values[0]?.median).toBe(0);
    expect(trend.widest).toBeUndefined();
    expect(plot.hasBars).toBe(false);
    expect(plot.ticks).toEqual([73]);
    expect(plot.phases.map((phase) => phase.name)).toEqual(['Finals']);
  });

  it('compares measured turns only and does not connect through a missing recording', () => {
    const turns = [
      { turn: 1, stats: [12, 12, 12, 12, 12], skill_points: 0 },
      { turn: 2, skill_points: 50 },
      { turn: 3, stats: [55, 55, 55, 55, 55] }
    ];
    const rows = analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns } }, null).turns;
    const run = new Map(rows.map((row) => [row.turn, row]));
    const points = [turn(1, 10), turn(2, 10), turn(3, 10), turn(4, 10)];

    const trend = turnTrend(points, 'Stats', run);
    const plot = trendPlot(trend, 600);

    expect(trend.values.map(({ delta }) => delta)).toEqual([-40, undefined, 175, undefined]);
    expect(trend.lastMeasured).toBe(3);
    expect(trend.lastChange).toBeUndefined();
    expect(plot.scale.max).toBeGreaterThanOrEqual(275);
    expect(plot.hasBars).toBe(false);
    expect(plot.lines.find((line) => line.key === 'personal')?.singles).toHaveLength(2);
    expect(turnTrend(points, 'SP', run).values.map(({ personal }) => personal)).toEqual([
      0,
      50,
      undefined,
      undefined
    ]);
    expect(turnTrend(points, 'Orange bonds', run).lastMeasured).toBeUndefined();
  });

  it('keeps community gaps out of a run with no readings for the selected metric', () => {
    const points = [turn(1, 25), turn(2, 20)];

    const trend = turnTrend(points, 'Stats', new Map());
    const plot = trendPlot(trend, 600);

    expect(trend.lastMeasured).toBeUndefined();
    expect(plot.hasBars).toBe(false);
  });

  it('uses the selected stat cutoffs independently of the stat total', () => {
    const points = [turn(6, 250), turn(7, 400)];

    const trend = turnTrend(points, 'Speed');

    expect(trend.values.map(({ gap }) => gap)).toEqual([10, 10]);
    expect(trend.jump).toBeUndefined();
  });

  it('uses the year boundaries even across a gap in publication', () => {
    const points = [24, 25, 48, 49, 72, 73, 78].map((value) => turn(value, 30));

    const classic = turnWindow(points, 'Stats', 'Classic');
    const finals = turnWindow(points, 'Stats', 'Finals');
    const plot = trendPlot(turnTrend(classic.points, 'Stats'), 390, classic.year);

    expect(classic.options).toEqual(['Junior', 'Classic', 'Senior', 'Finals']);
    expect(classic.points.map((p) => p.turn)).toEqual([25, 48]);
    expect(finals.points.map((p) => p.turn)).toEqual([73, 78]);
    expect(plot.first).toBe(25);
    expect(plot.last).toBe(48);
    expect(plot.scale.min).toBe(100);
    expect(plot.scale.max).toBeGreaterThanOrEqual(130);
    expect(plot.y(100)).toBe(plot.baseline);
  });

  it('keeps a flat, nonzero year in view when zooming', () => {
    const points = [turn(25, 0), turn(26, 0)];

    const plot = trendPlot(turnTrend(points, 'Stats'), 320, 'Classic');

    expect(plot.scale.min).toBe(100);
    expect(plot.scale.max).toBeGreaterThan(100);
    expect(plot.y(100)).toBe(plot.baseline);
  });

  it('falls back to the available data if a metric is missing for the selected year', () => {
    const points = [{ ...turn(18, 30), medianFans: 0 }, turn(25, 20)];

    const range = turnWindow(points, 'Fans', 'Classic');
    const trend = turnTrend(range.points, 'Fans');

    expect(range.year).toBeUndefined();
    expect(range.options).toEqual(['Junior']);
    expect(trend.values.map((item) => item.median)).toEqual([0]);
  });

  it('plots net SP for consecutive turns, including spending and no change', () => {
    const turns = [
      { turn: 1, skill_points: 0 },
      { turn: 2, skill_points: 12 },
      { turn: 3, skill_points: 2 },
      { turn: 4 },
      { turn: 5, skill_points: 300 },
      { turn: 7, skill_points: 800 },
      { turn: 8, skill_points: 800 }
    ];
    const rows = analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns } }, null).turns;
    const run = new Map(rows.map((row) => [row.turn, row]));
    const points = turns.map((row) => turn(row.turn, 100));

    const trend = turnTrend(points, 'SP', run);
    const plot = trendPlot(trend, 600);

    expect(trend.values.map(({ net }) => net)).toEqual([
      12,
      -10,
      undefined,
      undefined,
      undefined,
      0,
      undefined
    ]);
    expect(trend.lastChange).toBe(7);
    expect(plot.upperBar).toBe(12);
    expect(plot.lowerBar).toBe(-10);
    expect(plot.zero + 10 * plot.barScale).toBeCloseTo(plot.bottom);
    expect(plot.zero - 12 * plot.barScale).toBeCloseTo(plot.bottom - 48);
  });

  it('uses the next recorded start across a year boundary without needing its benchmark', () => {
    const turns = [
      { turn: 24, skill_points: 80 },
      { turn: 25, skill_points: 5 }
    ];
    const rows = analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns } }, null).turns;
    const run = new Map(rows.map((row) => [row.turn, row]));

    const trend = turnTrend([turn(24, 30)], 'SP', run);

    expect(trend.values[0]).toMatchObject({ personal: 80, next: 5, net: -75 });
    expect(trend.lastChange).toBe(24);
  });
});
