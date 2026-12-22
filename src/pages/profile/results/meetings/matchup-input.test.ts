// @vitest-environment node
import { gzip } from 'pako';
import { expect, it, vi } from 'vitest';
import { parseMatchup, matchupUpload, readMatchupFile } from './matchup-input';

const cup = { meeting: 5 };
const slot = { round: 2, race: 1, team: 1 };
const conditions = { courseId: 10606, season: 1, weather: 2, ground_condition: 1 };
const runners = Array.from({ length: 9 }, (_, index) => ({
  team_id: (index % 3) + 1,
  frame_order: index + 1,
  card_id: 100101 + index * 100,
  speed: 1200,
  stamina: 900,
  pow: 910,
  guts: 700,
  wiz: 1010,
  running_style: 2,
  motivation: 3,
  proper_distance_short: 1,
  proper_distance_mile: 6,
  proper_distance_middle: 8,
  proper_distance_long: 7,
  proper_running_style_nige: 1,
  proper_running_style_senko: 7,
  proper_running_style_sashi: 1,
  proper_running_style_oikomi: 1,
  proper_ground_turf: 7,
  proper_ground_dirt: 1,
  skill_array: [{ skill_id: 200011, level: 1 }]
}));
const lineup = { cm_id: 5, ...conditions, runners };

it('sorts the gates, detects the local trainer and sends only anonymous simulation inputs', () => {
  const roster = runners
    .map((runner) => ({
      ...runner,
      trainer_name: 'Test',
      viewer_id: 700 + runner.team_id,
      trained_chara_id: 45,
      skill_array: [{ skillId: 200011, level: 1, owner: 101 }]
    }))
    .reverse();

  const input = parseMatchup({ ...lineup, runners: roster }, { ...cup, account: '702' });
  expect(input.ownTeam).toBe(2);
  expect(input.teams.map((team) => team.runners.map((runner) => runner.frame_order))).toEqual([
    [1, 4, 7],
    [2, 5, 8],
    [3, 6, 9]
  ]);

  const upload = matchupUpload(input, slot);
  expect(upload).toEqual({ ...lineup, round_no: 2, race_num: 1, own_gates: [1, 4, 7] });
});

it('leaves the team selectable when ownership is unknown and uses only the chosen group', () => {
  const input = parseMatchup(lineup, cup);

  expect(input.ownTeam).toBeUndefined();
  expect(() => matchupUpload(input, { ...slot, team: 0 })).toThrow(/team/);
  expect(matchupUpload(input, { ...slot, team: 3 }).own_gates).toEqual([3, 6, 9]);
});

it('maps nonstandard team IDs and respects an explicit gate list in plain JSON', async () => {
  const roster = runners.map((runner) => ({ ...runner, team_id: runner.team_id + 10 }));
  const plain = new File(
    [JSON.stringify({ ...lineup, runners: roster, own_gates: [2, 5, 8] })],
    'lineup.json'
  );

  const input = await readMatchupFile(plain, cup);

  expect(input.ownTeam).toBe(2);
  expect(input.runners).toEqual(runners);
});

it('resolves a game start packet by race instance and discards the embedded scenario and seed', async () => {
  const room = {
    race_instance_id: 800023,
    season: 1,
    weather: 2,
    ground_condition: 1,
    random_seed: 536,
    race_scenario: 'not decoded'
  };
  const data = {
    room_info: room,
    room_user_array: [1, 2, 3].map((team_id) => ({ team_id, viewer_id: 200 + team_id })),
    race_horse_data_array: runners.map((runner) => ({
      ...runner,
      race_result_array: [{ turn: 50, program_id: 32, result_rank: 1 }]
    }))
  };
  const file = new File([new Uint8Array(gzip(JSON.stringify({ data })))], 'start.json.gz');
  const resolveRaceCourseIds = vi.fn(async () => new Map([[800023, 10606]]));

  const input = await readMatchupFile(file, { ...cup, account: '203', resolveRaceCourseIds });

  expect(resolveRaceCourseIds).toHaveBeenCalledWith([800023]);
  expect(input.ownTeam).toBe(3);
  expect(matchupUpload(input, { ...slot, team: 3 })).toEqual({
    ...lineup,
    raceInstanceId: 800023,
    round_no: 2,
    race_num: 1,
    own_gates: [3, 6, 9]
  });
});

it('reads HorseACT wrappers, named conditions and explicit player gates', () => {
  const input = parseMatchup(
    {
      '<RaceCourseSet>k__BackingField': { id: 10606 },
      season: 'Spring',
      weather: 'Cloudy',
      groundCondition: 'Good',
      playerTeamMemberArray: [{ horseIndex: 1 }, { horseIndex: 4 }, { horseIndex: 7 }],
      raceHorse: runners.map(({ card_id, ...runner }) => ({
        _responseHorseData: { ...runner, cardId: card_id }
      }))
    },
    cup
  );

  expect(input.ownTeam).toBe(2);
  expect(input).toMatchObject({ ...conditions, runners });
});

it('rejects conflicting event metadata and out-of-range slots', () => {
  const input = parseMatchup({ ...lineup, round_no: 2, race_num: 1 }, cup);
  expect(() => parseMatchup({ cmId: 4, data: lineup }, cup)).toThrow(/different cup/);
  expect(() => parseMatchup(lineup, { ...cup, courseId: 10302 })).toThrow(/course/);
  expect(() => matchupUpload(input, { ...slot, race: 2 })).toThrow(/recorded/);
  expect(() => matchupUpload(input, { ...slot, round: 3, race: 2 })).toThrow(/race/);
  expect(() => matchupUpload(input, { ...slot, race: 41 })).toThrow(/race/);
});

it.each([
  { winner_gate: 3 },
  { won: false },
  { recorded_seed: 0 },
  { raceScenario: 'encoded' },
  {
    data: {
      race_horse_data_array: runners,
      room_user_array: [{}, {}, {}],
      room_info: { race_scenario: 'game start', winner_gate: 3 }
    }
  },
  { data: { room_info: { race_scenario: 'encoded' } } },
  { replay: { results: [{ finishOrder: 1 }] } },
  { ranks: [1, 2, 3] },
  { runners: runners.map((runner) => ({ ...runner, rank: runner.frame_order })) }
])('rejects a completed race or replay before simulation %#', (fields) => {
  expect(() => parseMatchup({ ...lineup, ...fields }, cup)).toThrow(/pre-race/);
});

it.each([
  { runners: runners.slice(1) },
  { race_type: 6 },
  { weather: 5 },
  { courseId: 0 },
  { runners: runners.map((runner) => ({ ...runner, frame_order: 1 })) },
  { runners: runners.map((runner) => ({ ...runner, team_id: 1 })) },
  { runners: runners.map((runner) => ({ ...runner, speed: true })) },
  { runners: runners.map((runner) => ({ ...runner, proper_ground_turf: 9 })) },
  { runners: runners.map((runner) => ({ ...runner, skill_array: [{ skill_id: 123, level: 0 }] })) }
])('rejects incomplete or invalid race fields %#', (fields) => {
  expect(() => parseMatchup({ ...lineup, ...fields }, cup)).toThrow();
});
