import { describe, expect, it } from 'vitest';
import {
  extractPacketWinSaddleIds,
  isSameSparkRun,
  shouldAcceptCareerPacket,
  withEventCharaInfo,
  withKnownWinSaddleIds,
  type LiveCareerFactorsPayload,
  type LiveCareerPacketPayload
} from './companion-live-state';

const homePacket: LiveCareerPacketPayload = {
  capture_id: 'cap-home',
  turn: 20,
  card_id: 100601,
  scenario_id: 5,
  fans: 0,
  deck_ids: [],
  kind: 'home',
  career_static: {},
  data: {
    chara_info: { vital: 40 },
    home_info: { command_info_array: [{ command_type: 1, command_id: 101 }] }
  }
};

function eventPacket(overrides: Partial<LiveCareerPacketPayload>): LiveCareerPacketPayload {
  return {
    ...homePacket,
    capture_id: 'cap-event',
    kind: 'event',
    data: { chara_info: { vital: 70 } },
    ...overrides
  };
}

describe('same-turn event packets', () => {
  it('adds event chara_info to the home packet when the event has no card_id', () => {
    const event = eventPacket({ card_id: 0 });

    const refreshed = withEventCharaInfo(homePacket, event);

    expect(shouldAcceptCareerPacket(homePacket, event)).toBe(false);
    expect(refreshed?.data).toBe(homePacket.data);
    expect(refreshed?.event_chara_info).toEqual({ vital: 70 });
  });

  it('reads chara_info nested in single_mode_load_common', () => {
    const event = eventPacket({
      data: { single_mode_load_common: { chara_info: { vital: 55 } } }
    });

    expect(withEventCharaInfo(homePacket, event)?.event_chara_info).toEqual({ vital: 55 });
  });

  it('lets an event from another turn replace the packet', () => {
    const nextTurnEvent = eventPacket({ turn: 21 });

    expect(withEventCharaInfo(homePacket, nextTurnEvent)).toBeNull();
    expect(shouldAcceptCareerPacket(homePacket, nextTurnEvent)).toBe(true);
  });

  it('lets an event from another trainee replace the packet', () => {
    const otherTraineeEvent = eventPacket({ card_id: 100701 });

    expect(withEventCharaInfo(homePacket, otherTraineeEvent)).toBeNull();
    expect(shouldAcceptCareerPacket(homePacket, otherTraineeEvent)).toBe(true);
  });
});

describe('packet race wins', () => {
  const racePacket: LiveCareerPacketPayload = {
    ...homePacket,
    data: {
      chara_info: { vital: 40 },
      race_history: [],
      win_saddle_id_array: [11, 12, 14, 18, 26, 79, 141]
    }
  };

  it('reads the wins next to chara_info', () => {
    expect(extractPacketWinSaddleIds(racePacket)).toEqual([11, 12, 14, 18, 26, 79, 141]);
  });

  it('keeps the known wins when a later packet omits them', () => {
    const laterPacket = withKnownWinSaddleIds(racePacket, { ...homePacket, turn: 21 });

    expect(extractPacketWinSaddleIds(laterPacket)).toEqual([11, 12, 14, 18, 26, 79, 141]);
  });

  it('updates the wins from a same-turn event packet', () => {
    const event = eventPacket({
      data: { chara_info: { vital: 70 }, win_saddle_id_array: [11, 12, 14, 18, 26, 79, 141, 10] }
    });

    const refreshed = withEventCharaInfo(racePacket, event);

    expect(extractPacketWinSaddleIds(refreshed)).toEqual([11, 12, 14, 18, 26, 79, 141, 10]);
  });
});

describe('spark runs without a trained_chara_id', () => {
  const firstRoll: LiveCareerFactorsPayload = {
    capture_id: 'idle-1',
    trained_chara_id: 0,
    card_id: 100102,
    scenario_id: 5,
    rank_score: 16486,
    rarity: 4,
    stats: [1272, 693, 782, 516, 793],
    aptitudes: null,
    factors: [402, 2302, 10010201],
    candidate_factors: [],
    reroll_count: 0,
    max_reroll_count: 1,
    skill_ids: [110011, 200132],
    win_saddle_ids: [10, 11],
    stage: 'finish'
  };

  it('treats a new first roll as the next run, even with the same card', () => {
    const nextRun = { ...firstRoll, factors: [103, 1102, 10010202] };

    expect(isSameSparkRun(firstRoll, nextRun)).toBe(false);
  });

  it('treats another card as the next run', () => {
    expect(isSameSparkRun(firstRoll, { ...firstRoll, card_id: 100601, stage: 'reroll' })).toBe(
      false
    );
  });

  it('keeps repeated frames and sparse rerolls in the same run', () => {
    const sparseReroll: LiveCareerFactorsPayload = {
      ...firstRoll,
      card_id: 0,
      factors: [],
      candidate_factors: [103, 3202],
      stage: 'reroll'
    };

    expect(isSameSparkRun(firstRoll, { ...firstRoll, capture_id: 'idle-2' })).toBe(true);
    expect(isSameSparkRun(firstRoll, sparseReroll)).toBe(true);
  });
});
