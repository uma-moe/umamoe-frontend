import * as pako from 'pako';
import { describe, expect, it } from 'vitest';
import { applyResimulation, parseRaceCapture } from './race-capture-parser';

import {
  activeSpan,
  blockerAt,
  frontBlockingSpans,
  detailedSample,
  modeDuration,
  skillActiveDuration
} from './race-diagnostics';

function scenario(): string {
  const bytes = new Uint8Array(127);
  const view = new DataView(bytes.buffer);
  view.setInt32(0, 4, true);
  view.setInt32(4, 1, true);
  view.setFloat32(8, 20, true);
  view.setInt32(12, 1, true);
  view.setInt32(16, 12, true);
  view.setInt32(20, 31, true);
  view.setInt32(24, 0, true);
  view.setInt32(28, 2, true);
  view.setInt32(32, 16, true);
  view.setFloat32(36, 0, true);
  view.setFloat32(40, 0, true);
  view.setUint16(44, 5000, true);
  view.setUint16(46, 1400, true);
  view.setUint16(48, 1000, true);
  view.setFloat32(52, 1, true);
  view.setFloat32(56, 14, true);
  view.setUint16(60, 5000, true);
  view.setUint16(62, 1600, true);
  view.setUint16(64, 900, true);
  view.setInt32(68, 0, true);
  view.setInt32(72, 0, true);
  view.setFloat32(76, 118.42, true);
  view.setFloat32(80, 0, true);
  view.setFloat32(84, 0.12, true);
  view.setFloat32(90, 1780, true);
  view.setUint8(94, 2);
  view.setFloat32(99, 1, true);
  view.setInt32(103, 0, true);
  view.setInt32(107, 1, true);
  view.setInt16(111, 14, true);
  view.setFloat32(113, 0.5, true);
  view.setInt8(117, 3);
  view.setInt8(118, 2);
  view.setInt32(119, 0, true);
  view.setInt32(123, 200001, true);
  const compressed = pako.deflate(bytes);
  let binary = '';
  for (const byte of compressed) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function jpScenario(): string {
  const bytes = new Uint8Array(142);
  const view = new DataView(bytes.buffer);
  view.setInt32(0, 4, true);
  view.setInt32(4, 1, true);
  view.setFloat32(8, 20, true);
  view.setInt32(12, 1, true);
  view.setInt32(16, 12, true);
  view.setInt32(20, 39, true);
  view.setInt32(24, 4, true);
  view.setFloat32(32, 0, true);
  view.setFloat32(36, 0, true);
  view.setUint16(40, 5000, true);
  view.setUint16(42, 1400, true);
  view.setUint16(44, 1000, true);
  view.setFloat32(48, 1, true);
  view.setFloat32(52, 14, true);
  view.setUint16(56, 5000, true);
  view.setUint16(58, 1600, true);
  view.setUint16(60, 900, true);
  view.setInt32(76, 0, true);
  view.setFloat32(80, 118.42, true);
  view.setFloat32(84, 0, true);
  view.setFloat32(88, 0.12, true);
  view.setFloat32(94, 1780, true);
  view.setUint8(98, 2);
  view.setInt32(111, 0, true);
  view.setInt32(115, 0, true);
  view.setInt32(119, 1, true);
  view.setUint16(123, 1, true);
  view.setFloat32(125, 0.5, true);
  view.setUint8(129, 3);
  view.setUint8(130, 2);
  view.setInt32(131, 0, true);
  view.setInt32(135, 200001, true);
  const compressed = pako.deflate(bytes);
  let binary = '';
  for (const byte of compressed) binary += String.fromCharCode(byte);
  return btoa(binary);
}

describe('race capture parser', () => {
  it('normalizes packet wrappers and decodes the global timeline format', () => {
    const parsed = parseRaceCapture(
      {
        data: {
          race_horse_data_array: [
            {
              card_id: 101101,
              chara_name: 'Special Week',
              speed: 1200,
              skill_array: [{ skill_id: 200001 }]
            }
          ],
          race_scenario: scenario(),
          player_team_member_array: [{ horse_index: 0 }],
          race_course_set: { id: 10101, lane_distance_max: 15.1875 }
        }
      },
      'race.json'
    );

    expect(parsed.source).toBe('api');
    expect(parsed).toMatchObject({ courseId: 10101, laneDistanceMax: 15.1875 });
    expect(parsed.frames).toHaveLength(2);
    expect(parsed.frames[1]?.horses[0]?.speed).toBe(1600);
    expect(parsed.runners[0]?.result?.finishOrder).toBe(1);
    expect(parsed.runners[0]?.isPlayer).toBe(true);
    expect(parsed.events[0]).toMatchObject({ type: 3, params: [0, 200001] });
  });

  it('retains course IDs from top-level and room captures', () => {
    const payload = {
      race_horse_data_array: [{ chara_name: 'Special Week' }],
      race_scenario: scenario()
    };

    expect(parseRaceCapture({ ...payload, course_id: 10606 }).courseId).toBe(10606);
    expect(
      parseRaceCapture({
        data: {
          ...payload,
          room_info: { race_course_set: { id: 10606, lane_distance_max: 16.875 } }
        }
      })
    ).toMatchObject({ courseId: 10606, laneDistanceMax: 16.875 });
  });

  it('joins each runner with its trained character for the deck and parents', () => {
    const supportDeck = [{ position: 1, support_card_id: 30010, limit_break_count: 4 }];
    const parents = [{ position_id: 10, card_id: 100101 }];
    const payload = {
      race_horse_data_array: [
        { chara_name: 'Special Week', viewer_id: 7, trained_chara_id: 2, speed: 1200 },
        { chara_name: 'Silence Suzuka', viewer_id: 7, trained_chara_id: 3 }
      ],
      trained_chara_array: [
        {
          viewer_id: 7,
          trained_chara_id: 2,
          speed: 900,
          support_card_list: supportDeck,
          succession_chara_array: parents
        }
      ],
      race_scenario: scenario()
    };

    const [joined, unmatched] = parseRaceCapture(payload).runners;

    expect(joined?.raw).toMatchObject({
      support_card_list: supportDeck,
      succession_chara_array: parents,
      speed: 1200
    });
    expect(unmatched?.raw.support_card_list).toBeUndefined();
  });

  it('retains HorseACT training data alongside the race stats', () => {
    const parsed = parseRaceCapture({
      simDataBase64: scenario(),
      raceHorse: [
        {
          responseHorseData: { chara_name: 'Silence Suzuka', speed: 1600 },
          trainedCharaData: {
            speed: 1200,
            supportCardArray: [{ position: 1, supportCardId: 30066, limitBreakCount: 4 }],
            factorDataArray: [{ factorId: 102, level: 0 }],
            successionCharaList: [
              { positionId: 10, cardId: 102001, factorDataArray: [{ factorId: 303, level: 0 }] },
              { positionId: 11, cardId: 102601, factorDataArray: [{ factorId: 401, level: 0 }] }
            ]
          }
        },
        { _responseHorseData: { chara_name: 'Air Groove' } }
      ]
    });

    expect(parsed.runners[0]?.raw).toMatchObject({
      speed: 1600,
      support_card_list: [{ position: 1, support_card_id: 30066, limit_break_count: 4 }],
      factor_id_array: [102],
      succession_chara_array: [
        { position_id: 10, card_id: 102001, factor_id_array: [303] },
        { position_id: 11, card_id: 102601, factor_id_array: [401] }
      ]
    });
    expect(parsed.runners[1]?.raw.support_card_list).toBeUndefined();
  });

  it('names a runner after her owner, and after her trainer when no owner is recorded', () => {
    const parsed = parseRaceCapture({
      race_horse_data_array: [
        { chara_name: 'Special Week', trainer_name: 'Room host', owner_trainer_name: 'Owner' },
        { chara_name: 'Silence Suzuka', trainer_name: 'Trainer', owner_trainer_name: '' },
        { chara_name: 'Air Groove' }
      ],
      race_scenario: scenario()
    });

    expect(parsed.runners.map((runner) => runner.trainerName)).toEqual([
      'Owner',
      'Trainer',
      undefined
    ]);
  });

  it('retains race-instance IDs from room packets, filenames and archived replays', () => {
    const horses = [{ chara_name: 'Special Week' }],
      race_scenario = scenario();

    expect(
      parseRaceCapture({
        race_horse_data_array: horses,
        race_scenario,
        room_info: { race_instance_id: 800023 }
      }).raceInstanceId
    ).toBe(800023);

    expect(
      parseRaceCapture({
        data: {
          race_horse_data_array: horses,
          race_scenario,
          room_info: { raceInstanceId: 800023 }
        }
      }).raceInstanceId
    ).toBe(800023);

    expect(
      parseRaceCapture(
        { race_horse_data_array: horses, race_scenario },
        '800023_2026-09-26.json.gz'
      ).raceInstanceId
    ).toBe(800023);

    expect(
      parseRaceCapture(
        { race_horse_data_array: horses, race_scenario, race_instance_id: 800024 },
        '800023_2026.json'
      ).raceInstanceId
    ).toBe(800024);

    expect(
      parseRaceCapture({
        race: { courseId: 10606 },
        replay: { raceHorseDataArray: horses, raceScenario: race_scenario }
      }).courseId
    ).toBe(10606);
  });

  it('rejects unrelated JSON', () => {
    expect(() => parseRaceCapture({ hello: 'world' })).toThrow(/supported/);
  });

  it('falls back to the JP timeline layout', () => {
    const parsed = parseRaceCapture({
      race_horse_data_array: [{ chara_name: 'Special Week' }],
      race_scenario: jpScenario()
    });

    expect(parsed.frames).toHaveLength(2);
    expect(parsed.runners[0]?.result?.finishOrder).toBe(1);
    expect(parsed.events[0]).toMatchObject({ type: 3, params: [0, 200001] });
  });

  it('hydrates compact archived replay fields without a second parser', () => {
    const parsed = parseRaceCapture(
      {
        race_horse_data_array: [
          {
            card_id: 101101,
            speed: 1200,
            stamina: 900,
            pow: 1100,
            guts: 800,
            wiz: 1000,
            apt_ground: 7,
            apt_distance: 8,
            apt_style: 6,
            skill_array: [200001]
          }
        ],
        race_scenario: scenario(),
        race_course_set: { id: 10101, lane_distance_max: 15.1875 }
      },
      'Replay abc'
    );

    expect(parsed.runners[0]?.stats).toMatchObject({ power: 1100, wit: 1000 });
    expect(parsed.runners[0]?.aptitudes).toEqual({ surface: 7, distance: 8, style: 6 });
    expect(parsed.runners[0]?.skillIds).toEqual([200001]);
  });
});

it('preserves detailed resimulation output and samples discrete decisions without looking ahead', () => {
  const original = {
    race_horse_data_array: [{ card_id: 101101, chara_name: 'Special Week' }],
    race_scenario: scenario()
  };

  const captured = parseRaceCapture(original);
  const horse = {
    horseIndex: 0,
    spans: [
      { startTime: 0, endTime: 0.5, mask: 64, phase: 0 },
      { startTime: 0.5, endTime: 1, mask: 0, phase: 0 }
    ],
    frontBlockSpans: [],
    targetSpeeds: [20, 21],
    accelerationRates: [2, null],
    finalHp: -10,
    hpDeficit: 10,
    unrecognizedFutureField: { useful: 'preserved' }
  };

  const response = {
    engineBuild: 'test',
    seed: 42,
    replay: {
      encoding: 'base64',
      compression: 'gzip',
      format: 'uma-race-binary',
      data: scenario()
    },
    annotations: {
      schemaVersion: 7,
      flags: { spotStruggle: 64 },
      sampleTimes: [0, 1],
      horses: [horse]
    },
    diagnostics: { simulationMilliseconds: 3 }
  };

  const result = applyResimulation(captured, response);
  expect(result.detailed).toEqual(response);
  expect(result.original).toBe(original);
  expect(result.runners[0]?.result).toMatchObject({
    finishOrder: 1,
    finishTimeRaw: 1,
    gutsOrder: 1,
    wizOrder: 1,
    defeatReason: 0
  });

  expect(captured.detailed).toBeUndefined();
  expect(result.runners[0]?.name).toBe('Special Week');
  expect(
    parseRaceCapture({ capture: original, resimulation: response, courseId: 10606 })
  ).toMatchObject({ detailed: response, courseId: 10606 });

  expect(activeSpan(horse.spans, 0.49)?.mask).toBe(64);
  expect(activeSpan(horse.spans, 0.5)?.mask).toBe(0);
  expect(blockerAt(result, 0, 0.5, 0)).toBe(-1);
  expect(frontBlockingSpans(result)).toEqual([]);
  expect(detailedSample(result.detailed, horse, 0.999, 'targetSpeeds')).toBe(20);
  expect(detailedSample(result.detailed, horse, 1, 'accelerationRates')).toBeUndefined();
  expect(modeDuration(horse, response.annotations.flags, ['spotStruggle'])).toBe(0.5);
  expect(modeDuration(horse, {}, ['spotStruggle'])).toBeUndefined();
  expect(modeDuration({ ...horse, spans: [] }, response.annotations.flags, ['spotStruggle'])).toBe(
    0
  );

  for (const patch of [
    { spans: [null] },
    { frontBlockSpans: [{ startTime: 0, endTime: 1, blockerHorseIndex: 2 }] },
    { targetSpeeds: [20] },
    { startHp: 'broken' },
    { spans: [{ startTime: 1, endTime: 0, mask: 1, phase: 0 }] }
  ]) {
    expect(() =>
      applyResimulation(captured, {
        ...response,
        annotations: { ...response.annotations, horses: [{ ...horse, ...patch }] }
      })
    ).toThrow();
  }

  expect(() =>
    applyResimulation(captured, {
      ...response,
      annotations: { ...response.annotations, sampleTimes: [1, 0] }
    })
  ).toThrow(/sample/);

  expect(captured.frames[1]?.horses[0]?.hp).toBe(900);
  expect(
    skillActiveDuration(
      {
        ...horse,
        activeSkillSpans: [
          { skillId: 1, detailIndex: 0, startTime: 0, endTime: 2 },
          { skillId: 1, detailIndex: 1, startTime: 1, endTime: 3 }
        ]
      },
      1
    )
  ).toBe(3);
});
