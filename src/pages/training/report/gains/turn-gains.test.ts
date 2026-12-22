import { describe, expect, it } from 'vitest';
import { exampleRun } from '../../logs/example';
import { analyzeTrainingRun } from '../../training-analysis';
import { turnGains } from './turn-gains';

function at(second: number) {
  return new Date(Date.UTC(2026, 1, 1, 12, 0, second)).toISOString();
}

function analyze(turns: unknown[]) {
  const run = { ...exampleRun('a'), turn_log: { turns } };
  return analyzeTrainingRun(run, null).turns;
}

function readGains(turns: unknown[]) {
  const [start, next] = analyze(turns);
  if (!start) throw new Error('Missing turn');

  return turnGains(start, next);
}

const start = {
  turn: 30,
  action: 'speed',
  stats: [100, 100, 100, 100, 100],
  skill_points: 0,
  facilities: [{ facility: 0, gains: [10, 0, 3, 0, 0], sp_gain: 5 }]
};
const end = { turn: 31, stats: [110, 100, 103, 100, 100], skill_points: 5 };
const snapshot = {
  speed: 110,
  stamina: 100,
  power: 103,
  guts: 100,
  wiz: 100,
  skill_point: 5
};

describe('turn gain sources', () => {
  it('uses the home interval across turn numbers and separates story and inheritance changes', () => {
    const pending = {
      capture_id: 'story',
      captured_at: at(14),
      data: { chara_info: snapshot, unchecked_event_array: [{ story_id: 12 }] }
    };
    const afterEvent = { ...snapshot, guts: 105 };
    const beforeInheritance = {
      captured_at: at(15),
      data: { chara_info: afterEvent, resume_factor_select: 1 }
    };
    const afterInheritance = {
      captured_at: at(16),
      data: {
        single_mode_load_common: {
          chara_info: { ...afterEvent, speed: 130, skill_point: 10 },
          effected_factor_array: [103]
        }
      }
    };
    const turns = [
      { turn: 30, captured_at: at(10), payload: { ...start, events: [pending, pending] } },
      {
        turn: 31,
        captured_at: at(20),
        payload: {
          events: [afterInheritance, beforeInheritance],
          home: {
            chara_info: { ...afterEvent, turn: 31, speed: 130, stamina: 102, skill_point: 10 }
          }
        }
      }
    ];

    const split = readGains(turns);

    expect(split?.rows).toMatchObject([
      { source: 'Training', estimated: true, stats: 13, values: { Speed: 10, Power: 3, SP: 5 } },
      { source: 'Events', estimated: true, stats: 5, values: { Guts: 5 } },
      { source: 'Inheritance', estimated: true, stats: 20, values: { Speed: 20, SP: 5 } },
      { source: 'Unattributed', stats: 2, values: { Stamina: 2 } }
    ]);
  });

  it('keeps gains in other stats separate from an offer clipped by a cap', () => {
    const result = readGains([start, { ...end, stats: [102, 110, 103, 100, 100] }]);

    expect(result?.rows).toMatchObject([
      { source: 'Training', stats: 5 },
      { source: 'Unattributed', stats: 10, values: { Stamina: 10 } }
    ]);
  });

  it('does not credit a failed training or treat an SP decrease as an event', () => {
    const result = readGains([
      { ...start, training_failed: true, skill_points: 60 },
      { ...end, skill_points: 10 }
    ]);

    expect(result?.rows).toMatchObject([
      { source: 'Unattributed', stats: 13, values: { SP: -50 } }
    ]);
  });

  it('keeps the actual race receipt once and ignores packets outside the two starts', () => {
    const receipt = {
      captured_at: at(12),
      data: {
        race_reward_info: {
          params_inc_dec_info_array: [
            { target_type: 1, value: 8 },
            { target_type: 30, value: 5 },
            { target_type: 10, value: -15 }
          ],
          add_fans: 22000
        },
        race_add_reward_info: { speed: 2, power: 3 }
      }
    };
    const unrelated = { data: { race_reward_info: { speed: 500 } } };

    const result = readGains([
      {
        ...start,
        fans: 0,
        energy: 75,
        captured_at: at(10),
        action: 'race',
        events: [{ ...unrelated, captured_at: at(9) }, receipt, receipt]
      },
      {
        ...end,
        fans: 22000,
        energy: 60,
        captured_at: at(20),
        events: [{ ...unrelated, captured_at: at(21) }]
      }
    ]);

    expect(result?.rows).toMatchObject([
      { source: 'Race', estimated: false, stats: 13, values: { SP: 5, Fans: 22000, Energy: -15 } }
    ]);
  });

  it('leaves mixed gains unresolved when an activation has no before reading', () => {
    const result = readGains([
      { ...start, captured_at: at(10) },
      {
        captured_at: at(20),
        home: {
          chara_info: { ...snapshot, turn: 31, speed: 140 },
          effected_factor_array: [103]
        }
      }
    ]);

    expect(result?.inheritance).toBe(true);
    expect(result?.rows).toMatchObject([
      { source: 'Training', stats: 13 },
      { source: 'Unattributed', stats: 30 }
    ]);
  });

  it('keeps an untimed race payout on its recorded race turn', () => {
    const race = {
      ...start,
      action: 'race',
      race_reward_info: { speed: 10, power: 3, skill_point: 5 }
    };

    const result = readGains([race, end]);

    expect(result?.rows).toMatchObject([{ source: 'Race', stats: 13, values: { SP: 5 } }]);
  });

  it('does not also credit a compact race payout to the preceding training', () => {
    const receipt = { speed: 10, power: 3, skill_point: 5 };
    const [training, race, following] = analyze([
      { ...start, captured_at: at(1) },
      { ...end, captured_at: at(10), action: 'race', race_reward_info: receipt },
      { turn: 32, captured_at: at(20), stats: [120, 100, 106, 100, 100], skill_points: 10 }
    ]);
    if (!training || !race) throw new Error('Missing turn');

    expect(turnGains(training, race)?.rows).toMatchObject([{ source: 'Training', stats: 13 }]);
    expect(turnGains(race, following)?.rows).toMatchObject([{ source: 'Race', stats: 13 }]);
  });

  it('keeps simultaneous story and inheritance changes unattributed', () => {
    const events = [
      {
        captured_at: at(12),
        data: { chara_info: snapshot, unchecked_event_array: [{ story_id: 43 }] }
      },
      {
        captured_at: at(13),
        data: { chara_info: { ...snapshot, speed: 125 }, effected_factor_array: [103] }
      }
    ];

    const split = readGains([
      { ...start, captured_at: at(10), events },
      { ...end, captured_at: at(20), stats: [125, 100, 103, 100, 100] }
    ]);

    expect(split?.inheritance).toBe(true);
    expect(split?.rows).toMatchObject([
      { source: 'Training', stats: 13 },
      { source: 'Unattributed', stats: 15 }
    ]);
  });

  it('does not read a pending choice as a reward or bridge a missing turn', () => {
    const event = {
      data: { unchecked_event_array: [{ story_id: 123, choice_reward_array: [{ speed: 100 }] }] }
    };

    const result = readGains([{ ...start, events: [event] }, end]);

    expect(result?.rows).toMatchObject([{ source: 'Training', stats: 13 }]);
    expect(readGains([start, { ...end, turn: 32 }])).toBeNull();
    expect(readGains([start])).toBeNull();
  });
});
