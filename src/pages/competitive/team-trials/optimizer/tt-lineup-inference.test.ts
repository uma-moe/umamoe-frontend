import { describe, expect, it } from 'vitest';
import { parseRaceCaptures } from '@/lib/race/capture/race-capture-parser';
import type { ProfileResponse } from '@/pages/profile/profile-repository';
import {
  assignSlot,
  clearSlot,
  inferActiveLineup,
  inferLineupFromCaptures,
  inferLineupFromProfile,
  setCategoryAce,
  setSlotRunningStyle,
  toggleSlotLock
} from './tt-lineup-inference';
import { candidateFromRawRecord } from './tt-veterans';

function makeHorse(params: {
  trainedCharaId: number;
  cardId: number;
  teamId: number;
  teamMemberId?: number;
  frameOrder: number;
  speed?: number;
  stamina?: number;
  pow?: number;
  guts?: number;
  wiz?: number;
  style?: number;
  extra?: Record<string, unknown>;
}) {
  return {
    trained_chara_id: params.trainedCharaId,
    card_id: params.cardId,
    chara_id: Math.floor(params.cardId / 100),
    team_id: params.teamId,
    ...(params.teamMemberId !== undefined ? { team_member_id: params.teamMemberId } : {}),
    frame_order: params.frameOrder,
    speed: params.speed ?? 1200,
    stamina: params.stamina ?? 850,
    pow: params.pow ?? 1050,
    guts: params.guts ?? 650,
    wiz: params.wiz ?? 950,
    running_style: params.style ?? 2,
    skill_array: [{ skill_id: 200361, level: 1 }],
    ...(params.extra ?? {})
  };
}

describe('tt-lineup-inference', () => {
  it('infers 15-slot lineup from shuffled rounds, sorts by team_member_id, reconciles pow stats, and creates replay fallbacks', () => {
    const vet101 = candidateFromRawRecord(
      {
        trained_chara_id: 101,
        card_id: 100101,
        speed: 1300,
        stamina: 900,
        power: 1100,
        guts: 700,
        wiz: 1000,
        running_style: 1,
        proper_distance_long: 7,
        proper_ground_turf: 7,
        skill_array: [{ skill_id: 100011, level: 2 }]
      },
      'companion'
    )!;

    const vetNoIdMatch = candidateFromRawRecord(
      {
        trained_chara_id: 9999,
        card_id: 100201,
        speed: 1210,
        stamina: 810,
        power: 1010,
        guts: 610,
        wiz: 910,
        running_style: 2,
        proper_distance_short: 7,
        proper_ground_turf: 7
      },
      'profile'
    )!;

    const olderMatchPayload = {
      support_card_bonus: 150,
      race_start_params_array: [
        {
          round: 1,
          self_evaluate: 10000,
          opponent_evaluate: 10500,
          race_horse_data_array: [
            makeHorse({
              trainedCharaId: 5001,
              cardId: 105001,
              teamId: 1,
              teamMemberId: 1,
              frameOrder: 1
            }),
            makeHorse({ trainedCharaId: 9001, cardId: 109001, teamId: 2, frameOrder: 2 })
          ]
        }
      ],
      race_result_array: [
        {
          round: 1,
          distance_type: 1,
          win_type: 1,
          team_total_score: 50000,
          chara_result_array: []
        }
      ]
    };

    const newerMatchPayload = {
      support_card_bonus: 202,
      race_start_params_array: [
        {
          round: 1,
          self_evaluate: 15000,
          opponent_evaluate: 16200,
          race_horse_data_array: [
            makeHorse({
              trainedCharaId: 203,
              cardId: 100301,
              teamId: 1,
              teamMemberId: 3,
              frameOrder: 2,
              pow: 1080
            }),
            makeHorse({
              trainedCharaId: 201,
              cardId: 100401,
              teamId: 1,
              teamMemberId: 1,
              frameOrder: 5,
              pow: 1120
            }),
            makeHorse({
              trainedCharaId: 202,
              cardId: 100501,
              teamId: 1,
              teamMemberId: 2,
              frameOrder: 8,
              pow: 1040
            }),
            makeHorse({ trainedCharaId: 888, cardId: 108801, teamId: 2, frameOrder: 1 })
          ]
        },
        {
          round: 2,
          self_evaluate: 15000,
          opponent_evaluate: 16200,
          race_horse_data_array: [
            makeHorse({
              trainedCharaId: 101,
              cardId: 100101,
              teamId: 1,
              teamMemberId: 1,
              frameOrder: 3,
              speed: 1300,
              stamina: 900,
              pow: 1100,
              guts: 700,
              wiz: 1000,
              style: 5
            })
          ]
        },
        {
          round: 3,
          race_horse_data_array: [
            makeHorse({
              trainedCharaId: 7777,
              cardId: 100201,
              teamId: 1,
              frameOrder: 1,
              speed: 1210,
              stamina: 810,
              pow: 1010,
              guts: 610,
              wiz: 910
            }),
            makeHorse({
              trainedCharaId: 302,
              cardId: 100601,
              teamId: 1,
              frameOrder: 4,
              pow: 1155,
              extra: {
                proper_distance_short: 8,
                proper_ground_turf: 7
              }
            })
          ]
        }
      ],
      race_result_array: [
        {
          round: 1,
          distance_type: 5,
          win_type: 1,
          team_total_score: 80000,
          chara_result_array: []
        },
        {
          round: 2,
          distance_type: 4,
          win_type: 1,
          team_total_score: 79000,
          chara_result_array: []
        },
        { round: 3, distance_type: 1, win_type: 2, team_total_score: 65000, chara_result_array: [] }
      ]
    };

    const olderCaptures = parseRaceCaptures(olderMatchPayload, 'TT-20261208_100000_000.json', 1000);
    const newerCaptures = parseRaceCaptures(newerMatchPayload, 'TT-20261209_104334_531.json', 500);

    const { lineup, replayCandidates } = inferLineupFromCaptures(
      [...olderCaptures, ...newerCaptures],
      [vet101, vetNoIdMatch]
    );

    expect(lineup.inferenceSource).toBe('replay');
    expect(lineup.matchKey).toBe('TT-20261209_104334_531.json');
    expect(lineup.supportCardBonus).toBe(202);
    expect(lineup.selfEvaluate).toBe(15000);
    expect(lineup.opponentEvaluate).toBe(16200);

    expect(lineup.slots.dirt[0].candidate?.trainedCharaId).toBe(201);
    expect(lineup.slots.dirt[1].candidate?.trainedCharaId).toBe(202);
    expect(lineup.slots.dirt[2].candidate?.trainedCharaId).toBe(203);
    expect(lineup.slots.dirt[0].candidate?.stats.power).toBe(1120);
    expect(lineup.slots.dirt[0].candidate?.aptitudes.ground).toEqual([5, 7]);
    expect(lineup.slots.dirt[0].candidate?.aptitudes.distance).toEqual([5, 7, 5, 5]);

    expect(lineup.slots.long[0].candidate?.trainedCharaId).toBe(101);
    expect(lineup.slots.long[0].runningStyleOverride).toBe(5);

    expect(lineup.slots.sprint[0].candidate?.trainedCharaId).toBe(9999);
    expect(lineup.slots.sprint[1].candidate?.trainedCharaId).toBe(302);
    expect(lineup.slots.sprint[1].candidate?.aptitudes.distance[0]).toBe(8);
    expect(lineup.slots.sprint[1].candidate?.aptitudes.ground).toEqual([7, 1]);

    expect(replayCandidates.length).toBeGreaterThanOrEqual(4);
  });

  it('falls back to profile team_stadium ordered by member_id and handles empty/hidden profiles', async () => {
    const vet10 = candidateFromRawRecord(
      {
        trained_chara_id: 710,
        card_id: 101001,
        speed: 1180,
        stamina: 820,
        power: 990,
        guts: 620,
        wiz: 880,
        running_style: 3,
        proper_distance_mile: 7,
        proper_ground_turf: 7
      },
      'companion'
    )!;

    const profile: ProfileResponse = {
      trainer: {
        account_id: '123',
        name: 'Trainer',
        follower_num: null,
        own_follow_num: null,
        best_team_class: 6,
        team_class: 6,
        team_evaluation_point: 100000,
        rank_score: 50000,
        comment: null
      },
      circle: null,
      circle_history: [],
      fan_history: { monthly: [], rolling: null, alltime: null },
      inheritance: null,
      support_card: null,
      team_stadium: [
        {
          id: 20,
          distance_type: 2,
          member_id: 2,
          trained_chara_id: 710,
          card_id: 101001,
          running_style: 3,
          speed: 1180,
          stamina: 820,
          power: 990,
          guts: 620,
          wiz: 880,
          rank_score: 18000
        } as ProfileResponse['team_stadium'][number],
        {
          id: 10,
          distance_type: 2,
          member_id: 1,
          card_id: 101101,
          running_style: 1,
          speed: 1220,
          stamina: 790,
          power: 1030,
          guts: 610,
          wiz: 940,
          rank_score: 19200
        } as ProfileResponse['team_stadium'][number]
      ]
    };

    const { lineup } = inferLineupFromProfile(profile, [vet10]);
    expect(lineup.inferenceSource).toBe('profile');
    expect(lineup.slots.mile[0].candidate?.cardId).toBe(101101);
    expect(lineup.slots.mile[1].candidate?.trainedCharaId).toBe(710);

    const empty = await inferActiveLineup({
      captures: [],
      veterans: [],
      profile: null
    });
    expect(empty.lineup.inferenceSource).toBe('empty');
    expect(empty.lineup.slots.sprint[0].candidate).toBeNull();
  });

  it('supports manual slot assign/swap, clear, lock, set Ace, and running style override', () => {
    const a = candidateFromRawRecord(
      {
        trained_chara_id: 1,
        card_id: 100101,
        speed: 1200,
        stamina: 800,
        power: 1000,
        guts: 600,
        wiz: 900,
        running_style: 1
      },
      'companion'
    )!;
    const b = candidateFromRawRecord(
      {
        trained_chara_id: 2,
        card_id: 100201,
        speed: 1210,
        stamina: 810,
        power: 1010,
        guts: 610,
        wiz: 910,
        running_style: 2
      },
      'companion'
    )!;

    let lineup = inferLineupFromProfile(null, []).lineup;
    lineup = assignSlot(lineup, 'sprint', 0, a);
    lineup = assignSlot(lineup, 'mile', 1, b);
    lineup = assignSlot(lineup, 'sprint', 0, b, { swapWithConflict: true });

    expect(lineup.slots.sprint[0].candidate?.charaId).toBe(1002);
    expect(lineup.slots.mile[1].candidate?.charaId).toBe(1001);

    lineup = setSlotRunningStyle(lineup, 'sprint', 0, 5);
    expect(lineup.slots.sprint[0].runningStyleOverride).toBe(5);

    lineup = assignSlot(lineup, 'sprint', 2, a);
    lineup = setCategoryAce(lineup, 'sprint', 2);
    expect(lineup.slots.sprint[0].candidate?.charaId).toBe(1001);
    expect(lineup.slots.sprint[2].candidate?.charaId).toBe(1002);

    lineup = toggleSlotLock(lineup, 'sprint', 0);
    expect(lineup.slots.sprint[0].locked).toBe(true);

    lineup = clearSlot(lineup, 'sprint', 0);
    expect(lineup.slots.sprint[0].candidate).toBeNull();
    expect(lineup.slots.sprint[0].locked).toBe(false);
  });
});
