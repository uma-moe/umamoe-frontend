import { describe, expect, it } from 'vitest';
import { exampleRun } from '../../logs/example';
import { analyzeTrainingRun } from '../../training-analysis';
import { careerGains } from './career-gains';

const stats = [100, 100, 100, 100, 100];
const partial = { status: 'in_progress', last_turn: null, final_stats: {}, summary_metrics: {} };

function analyze(turns: unknown[]) {
  const run = { ...exampleRun('a'), ...partial, turn_log: { turns } };
  return analyzeTrainingRun(run, null).turns;
}

describe('whole run gains', () => {
  it('separates positive stats from decreases and preserves SP payouts even on a purchase turn', () => {
    const turns = analyze([
      {
        turn: 1,
        stats,
        skill_points: 0,
        action: 'speed',
        facilities: [{ facility: 0, gains: [10, 0, 0, 0, 0], sp_gain: 5 }]
      },
      {
        turn: 2,
        stats: [110, 100, 100, 100, 100],
        skill_points: 5,
        action: 'race',
        events: [{ data: { race_reward_info: { power: 3, skill_point: 20 } } }]
      },
      { turn: 3, stats: [112, 98, 103, 100, 100], skill_points: 0 }
    ]);

    const summary = careerGains(turns, partial);

    expect(summary.stats).toMatchObject({
      sources: { Training: 10, Race: 3, Unattributed: 2 },
      opening: 500,
      gains: 15,
      decreases: -2,
      net: 13,
      closing: 513,
      outside: 0
    });
    expect(summary.sp).toMatchObject({
      sources: { Training: 5, Race: 20, Unattributed: 0 },
      opening: 0,
      gains: 25,
      decreases: -25,
      net: 0,
      closing: 0,
      outside: 0
    });
  });

  it('counts event and inheritance deltas once across consecutive turns', () => {
    const at = (second: number) => new Date(second * 1000).toISOString();
    const events = [
      {
        captured_at: at(2),
        data: {
          chara_info: { speed: 100, skill_point: 0 },
          unchecked_event_array: [{ story_id: 12 }]
        }
      },
      { captured_at: at(3), data: { chara_info: { speed: 105, skill_point: 4 } } },
      {
        captured_at: at(4),
        data: { chara_info: { speed: 113, skill_point: 11 }, effected_factor_array: [103] }
      }
    ];
    const turns = analyze([
      { turn: 30, stats, skill_points: 0, captured_at: at(1), events },
      { turn: 31, stats: [113, 100, 100, 100, 100], skill_points: 11, captured_at: at(5) },
      { turn: 32, stats: [113, 100, 100, 100, 100], skill_points: 11, captured_at: at(6) }
    ]);

    const summary = careerGains(turns, partial);

    expect(summary.stats.sources).toMatchObject({ Events: 5, Inheritance: 8, Unattributed: 0 });
    expect(summary.sp.sources).toMatchObject({ Events: 4, Inheritance: 7, Unattributed: 0 });
    expect(summary.stats.measured).toBe(2);
  });

  it('does not bridge gaps or treat missing SP as a recorded zero', () => {
    const turns = analyze([
      { turn: 1, stats, skill_points: 0 },
      { turn: 2, stats },
      { turn: 4, stats: [160, 100, 100, 100, 100], skill_points: 15 },
      { turn: 5, stats: [161, 100, 100, 100, 100] }
    ]);

    const summary = careerGains(turns, partial);

    expect(summary.stats).toMatchObject({ measured: 2, gains: 1, net: 1, outside: 60 });
    expect(summary.sp).toMatchObject({ measured: 0, opening: 0, closing: 15, outside: 15 });
  });

  it('uses the finish only for the confirmed final action and respects explicit zero unspent SP', () => {
    const turns = analyze([
      {
        turn: 72,
        stats,
        skill_points: 12,
        action: 'race',
        events: [{ data: { race_reward_info: { power: 5, skill_point: 15 } } }]
      }
    ]);
    const finish = {
      status: 'completed',
      last_turn: 72,
      final_stats: { speed: 100, stamina: 100, power: 105, guts: 100, wiz: 100 },
      summary_metrics: { unspent_sp: 0 }
    };

    const summary = careerGains(turns, finish);
    const truncated = careerGains(turns, { ...finish, last_turn: 78 });
    const noSp = careerGains(turns, { ...finish, summary_metrics: {} });

    expect(summary.stats).toMatchObject({
      measured: 1,
      sources: { Race: 5 },
      outside: 0,
      finished: true
    });
    expect(summary.sp).toMatchObject({ measured: 1, gains: 15, decreases: -27, closing: 0 });
    expect(truncated.stats).toMatchObject({ measured: 0, outside: 5 });
    expect(noSp.sp).toMatchObject({ measured: 0, closing: 12, finished: false });
  });

  it('separates the inheritance reading after a race from the race payout and later events', () => {
    const run = exampleRun('gm');
    const report = analyzeTrainingRun(run, null);

    const summary = careerGains(report.turns, run);

    expect(summary.stats.sources).toMatchObject({
      Race: 225,
      Events: 30,
      Inheritance: 60,
      Unattributed: 25
    });
    expect(summary.sp.sources).toMatchObject({ Race: 342, Events: 30, Inheritance: 0 });
    expect(summary.stats.outside).toBe(0);
    expect(summary.sp.outside).toBe(0);
  });

  it('reconciles an entire example including the final race', () => {
    const run = exampleRun('a');
    const report = analyzeTrainingRun(run, null);

    const summary = careerGains(report.turns, run);

    expect(summary.stats.sources).toMatchObject({ Inheritance: null, Unattributed: 85 });
    expect(summary.stats).toMatchObject({ measured: 72, closing: report.statSum, outside: 0 });
    expect(summary.sp).toMatchObject({ measured: 72, closing: report.unspentSp, outside: 0 });
  });
});
