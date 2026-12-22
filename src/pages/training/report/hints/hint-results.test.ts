import { describe, it, expect } from 'vitest';
import fixture from '../../../../../tests/fixtures/resources/training_catalog.json';
import { readTrainingCatalog } from '@/lib/game-data/training-catalog';
import { exampleRun } from '../../logs/example';
import { analyzeTrainingRun } from '../../training-analysis';
import { hintResults } from './hint-results';

const training = readTrainingCatalog(fixture);

function analyze(turns: unknown[], scenarioId = 1) {
  const report = analyzeTrainingRun(
    { ...exampleRun('a', training.global), scenario_id: scenarioId, turn_log: { turns } },
    null,
    undefined,
    training
  );
  return hintResults(report);
}

function board(turn: number, position: number, flagged = true) {
  const rooms = [101, 105, 102, 103, 106].map((command_id, i) => ({
    command_id,
    training_partner_array: position === i ? [1] : [],
    tips_event_partner_array: position === i && flagged ? [1] : []
  }));
  return {
    turn,
    action: 'speed',
    home: {
      home_info: { command_info_array: rooms },
      chara_info: { turn, skill_tips_array: [] }
    }
  };
}

describe('hint gains', () => {
  it('counts repeated gains and their levels once each on the receiving turn', () => {
    const turns = [0, 2, 2, 4].map((level, i) => ({
      turn: i + 1,
      skill_tips_array: level ? [{ skill_id: 200012, level }] : []
    }));
    const result = analyze(turns);
    expect(result.gains).toMatchObject([
      { turn: 1, skillId: 200012, gain: 2, level: 2 },
      { turn: 3, skillId: 200012, gain: 2, level: 4 }
    ]);
    expect(result).toMatchObject({
      skills: 1,
      levels: 4,
      measuredTurns: 3,
      offers: [],
      placement: null
    });
  });

  it('keeps new hints with unknown levels and skips missing or nonconsecutive snapshots', () => {
    const result = analyze([
      { turn: 1, skill_tips_array: [] },
      { turn: 2, skill_tips_array: [{ skill_id: 200012 }] },
      { turn: 3 },
      { turn: 4, skill_tips_array: [{ skill_id: 200012, level: 2 }] },
      { turn: 6, skill_tips_array: [{ skill_id: 200012, level: 4 }] }
    ]);
    expect(result.gains).toMatchObject([{ turn: 1, gain: null }]);
    expect(result).toMatchObject({ measuredTurns: 1, levels: null });
  });

  it('distinguishes no gains from no comparable turns', () => {
    expect(analyze([{ turn: 1 }, { turn: 2 }]).measuredTurns).toBe(0);
    expect(analyze([board(1, 0, false), board(2, 0, false)])).toMatchObject({
      measuredTurns: 1,
      completeBoards: 2,
      boardsWithHints: 0,
      placement: null
    });
  });
});

describe('hint placements', () => {
  it('conditions placement odds on the flagged card being present, including skipped offers', () => {
    const result = analyze([board(1, 0), board(2, 1), board(3, 0, false)]);
    expect(result.gains).toHaveLength(0);
    expect(result.offers).toMatchObject([
      { turn: 1, chosen: true, placement: { kind: 'measured', onStat: true } },
      { turn: 2, chosen: false, placement: { kind: 'measured', onStat: false } }
    ]);
    expect(result).toMatchObject({
      completeBoards: 3,
      boardsWithHints: 2,
      placement: { total: 2, onStat: 1 }
    });
    const chance = 216 / (216 + 400);
    expect(result.placement?.expected).toBeCloseTo(chance * 2);
    expect(result.placement?.percentile).toBeCloseTo(1 - chance);
  });

  it('counts multiple supports on one turn separately and ignores duplicate partner IDs', () => {
    const shared = board(1, 0);
    const speed = shared.home.home_info.command_info_array[0];
    speed?.training_partner_array.push(1, 2);
    speed?.tips_event_partner_array.push(1, 2);

    const result = analyze([shared]);

    expect(result.offers.map((offer) => offer.cardId)).toEqual([30028, 30010]);
    expect(result.boardsWithHints).toBe(1);
    expect(result.placement?.total).toBe(2);
  });

  it('shows forced and unverified offers without ranking them', () => {
    const forced = board(1, 0, false);
    const blue = {
      ...forced,
      home: {
        ...forced.home,
        venus_data_set: { venus_spirit_active_effect_info_array: [{ chara_id: 9041 }] }
      }
    };
    const result = analyze([blue, board(2, 1)], 5);
    expect(result.offers).toMatchObject([
      { turn: 1, placement: { kind: 'forced' } },
      { turn: 2, placement: { kind: 'unknown' } }
    ]);
    expect(result).toMatchObject({ completeBoards: 0, forced: 1, placement: null });
  });

  it('excludes incomplete boards and ambiguous card positions from placement luck', () => {
    const missing = board(1, 0);
    missing.home.home_info.command_info_array.pop();
    const ambiguous = board(2, 0);
    ambiguous.home.home_info.command_info_array[1]?.training_partner_array.push(1);
    const result = analyze([missing, ambiguous]);
    expect(result.offers).toHaveLength(2);
    expect(result.placement).toBeNull();
  });
});
