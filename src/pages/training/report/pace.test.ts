import { describe, expect, it } from 'vitest';
import { ratingBound, finalStanding, parseRank, readPaceScenarios } from '../turn-pace';
import { analyzeTrainingRun } from '../training-analysis';
import { exampleRun } from '../logs/example';
import { nextRatingTarget, paceReport } from './pace';
import { careerSteps } from './turns';
import { luckMoments } from './moments';

const band = { p10: 420, p25: 450, p50: 500, p75: 550, p90: 580, p95: 590, p99: 598 };
const percentiles = Array.from({ length: 101 }, (_, i) => 400 + i * 2);
const turn = {
  turn: 1,
  sample_count: 42,
  stat_sum: band,
  stat_cutoffs: percentiles,
  stats_p50: [100, 100, 100, 100, 100],
  sp_p50: 10,
  orange_bonds_p50: 2
};
function read(points: unknown[]) {
  return readPaceScenarios({
    schema_version: 1,
    scenarios: [{ scenario_id: 5, sample_runs: 55, score_percentiles: band, turn_curves: points }]
  }).get(5);
}

it('shows only a known rating bound outside sparse benchmark cutoffs', () => {
  const scenario = read([]);

  expect(ratingBound(610, scenario)?.label).toBe('>P99');
  expect(ratingBound(350, scenario)?.label).toBe('<P10');
  expect(ratingBound(598, scenario)).toBeNull();
  expect(ratingBound(null, scenario)).toBeNull();
  expect(ratingBound(0, scenario)).toBeNull();
  expect(ratingBound(610, undefined)).toBeNull();
});

describe('turn percentiles', () => {
  it('uses the entire measured range and gives a tied value the middle of its ranks', () => {
    const ref = { anchors: [], percentiles };
    expect(parseRank(400, ref)).toBe(0);
    expect(parseRank(500, ref)).toBe(50);
    expect(parseRank(601, ref)).toBe(100);
    expect(parseRank(599.8, ref)).toBe(99);
    expect(parseRank(500, { anchors: [420, 450, 500, 500, 500, 590, 598] })).toBe(70);
    expect(parseRank(500, { anchors: [500, 500, 500, 500, 500, 500, 500] })).toBeNull();
  });
  it('leaves thin samples, missing turns and unsupported tails unranked', () => {
    const scenario = read([
      { ...turn, sample_count: 9 },
      { ...turn, turn: 3, stat_cutoffs: undefined }
    ]);
    expect(scenario?.turns.size).toBe(1);
    const ref = scenario?.turns.get(3)?.stats;
    if (!ref) throw new Error('Missing published band');
    expect(parseRank(520, ref)).toBe(60);
    expect(parseRank(210, ref)).toBeNull();
    expect(parseRank(640, ref)).toBeNull();
  });
  it('rejects invalid turn measurements', () => {
    for (const patch of [
      { sample_count: 65 },
      { stat_cutoffs: [1, 2] },
      { stat_sum: { ...band, p99: 12 } },
      { stats_p50: [null, 1, 1, 1, 1] }
    ]) {
      expect(() => read([{ ...turn, ...patch }])).toThrow();
    }
    expect(() => read([turn, turn])).toThrow();
  });
  it('credits a shift to the action before it, without bridging missing snapshots', () => {
    const scenario = read([turn, { ...turn, turn: 2 }, { ...turn, turn: 4 }]);
    const turns = [
      { turn: 1, stats: [100, 100, 100, 100, 100] },
      { turn: 2, stats: [140, 100, 100, 100, 100] },
      { turn: 4, stats: [90, 90, 90, 90, 90] }
    ];
    const rows = analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns } }, null).turns;
    const result = paceReport(rows, scenario);
    expect(result.peak).toEqual({ turn: 2, rank: 70 });
    expect(result.rise).toEqual({ turn: 1, change: 20 });
    expect(result.drop).toBeUndefined();
  });
});

it('ranks confirmed unlikely results by their odds and ignores inferred outcomes', () => {
  const turns = [8, 2, 91, 1].map((rate, i) => ({
    turn: i + 1,
    action: 'speed',
    stats: [125, 110, 110, 120, 98],
    training_failed: [true, true, false, undefined][i],
    facilities: [{ facility: 0, fail_rate: rate, gains: [20, 0, 0, 0, 0] }]
  }));
  const rows = analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns } }, null).turns;
  const luck = luckMoments(careerSteps(rows), []);
  expect(luck.moments.map((m) => m.turn)).toEqual([2, 1, 3]);
  expect(luck.lucky?.chance).toBeCloseTo(0.09);
  expect(luck.unlucky?.chance).toBeCloseTo(0.02);
});

it('measures repeated hint levels without inventing gains across missing data', () => {
  const turns = [
    [],
    [{ skill_id: 200331, level: 2 }],
    [
      { skill_id: 200331, level: 4 },
      { skill_id: 200331, level: 3 }
    ],
    undefined,
    [{ skill_id: 200331, level: 5 }]
  ].map((skill_tips_array, i) => ({
    turn: i + 1,
    skill_tips_array,
    stats: [100, 100, 100, 100, 100]
  }));
  const report = analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns } }, null);
  expect(report.allHints).toMatchObject([
    { turn: 1, level: 2, gain: 2 },
    { turn: 2, level: 4, gain: 2 }
  ]);
});

describe('final log score', () => {
  it('finds the next measured rating target and gap from a complete distribution', () => {
    const scenario = { id: 5, runs: 101, turns: new Map(), rating: { anchors: [], percentiles } };

    const next = nextRatingTarget(scenario, 534, 67);

    expect(next).toEqual({ rank: 75, rating: 550, gap: 16 });
    expect(nextRatingTarget(scenario, 600, 100)).toBeNull();
  });

  it('skips tied targets and does not invent a maximum for legacy samples', () => {
    const scenario = read([]);
    if (!scenario) throw new Error('Missing scenario');

    expect(nextRatingTarget(scenario, 550, 75)).toEqual({ rank: 90, rating: 580, gap: 30 });
    expect(nextRatingTarget(scenario, 598, 99)).toBeNull();
  });

  it('uses the game rating and compares it with the median finish', () => {
    expect(finalStanding(550, read([]))).toEqual({ rank: 75, difference: 50, runs: 55 });
  });
  it('keeps both extremes and a median tie visible', () => {
    const scenario = { id: 5, runs: 101, turns: new Map(), rating: { anchors: [], percentiles } };
    expect(finalStanding(400, scenario)?.rank).toBe(0);
    expect(finalStanding(500, scenario)?.difference).toBe(0);
    expect(finalStanding(600, scenario)?.rank).toBe(100);
  });
  it('skips missing ratings, sparse populations and values beyond legacy bands', () => {
    const sparse = { id: 5, runs: 9, turns: new Map(), rating: { anchors: [], percentiles } };
    expect(finalStanding(null, read([]))).toBeNull();
    expect(finalStanding(535, sparse)).toBeNull();
    expect(finalStanding(610, read([]))).toBeNull();
  });
});

it('loads per-stat and SP upper bands, skipping malformed phase rows', () => {
  const scenarios = readPaceScenarios({
    schema_version: 1,
    scenarios: [
      {
        scenario_id: 2,
        sample_runs: 55,
        score_percentiles: band,
        turn_curves: [{ ...turn, stats_p90: [1, 2, 3, 4, 5], sp_p90: 14 }],
        phase_benchmarks: [
          {},
          {
            phase: 'Junior',
            train_pct: 75,
            rest_pct: 20,
            race_pct: 5,
            recreation_pct: 0,
            infirmary_pct: 0,
            rainbow_rate_pct: 12,
            avg_stat_gain_per_turn: 15
          }
        ]
      }
    ]
  });
  expect(scenarios.get(2)?.turns.get(1)?.highSp).toBe(14);
  expect(scenarios.get(2)?.phases).toHaveLength(1);
});
