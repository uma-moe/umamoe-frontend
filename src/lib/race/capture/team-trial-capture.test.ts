import { describe, expect, it } from 'vitest';
import { parseRaceCaptures } from './race-capture-parser';
import {
  isTeamTrialCapture,
  resolveTeamTrialMatchDate,
  teamTrialRaceInputs,
  teamTrialScores
} from './team-trial-capture';

const skillItem = {
  raw_score_id: 57,
  num: 2,
  score: 3040,
  bonus_array: [
    { score_bonus_id: 2, bonus_score: 1895 },
    { score_bonus_id: 8, bonus_score: 145 }
  ]
};

function teamTrialFile() {
  const horse = (frame: number, team: number, viewer: number, trained: number) => ({
    frame_order: frame,
    team_id: team,
    viewer_id: viewer,
    trained_chara_id: trained
  });

  return {
    race_start_params_array: [
      {
        round: 1,
        race_instance_id: 610026,
        season: 1,
        weather: 1,
        ground_condition: 1,
        random_seed: 42,
        race_horse_data_array: [horse(1, 1, 7, 100), horse(2, 2, 9, 100), horse(3, 0, 0, 57)]
      }
    ],
    race_result_array: [
      {
        round: 1,
        distance_type: 2,
        team_total_score: 9000,
        win_type: 1,
        race_scenario: 'scenario',
        team_score_array: [{ raw_score_id: 95, num: 1, score: 4000, bonus_array: [] }],
        chara_result_array: [
          { viewer_id: 7, trained_chara_id: 100, frame_order: 1, score_array: [skillItem] },
          { viewer_id: 9, trained_chara_id: 100, frame_order: 2, score_array: [] },
          { viewer_id: 0, trained_chara_id: 57, frame_order: 3, score_array: [] }
        ]
      }
    ]
  };
}

describe('Team Trials files', () => {
  it('recognises a Team Trials file, also inside an API envelope', () => {
    expect(isTeamTrialCapture(teamTrialFile())).toBe(true);
    expect(isTeamTrialCapture({ data: teamTrialFile() })).toBe(true);
    expect(isTeamTrialCapture({ race_horse_data_array: [] })).toBe(false);
  });

  it('reads score items with their bonuses', () => {
    expect(teamTrialScores([skillItem, { raw_score_id: 'x' }])).toEqual([
      {
        rawScoreId: 57,
        count: 2,
        score: 3040,
        bonuses: [
          { bonusId: 2, score: 1895 },
          { bonusId: 8, score: 145 }
        ]
      }
    ]);
  });

  it('splits each race into a single-race capture with its runners and scores', () => {
    const [race] = teamTrialRaceInputs(teamTrialFile());

    expect(race?.input).toMatchObject({
      race_scenario: 'scenario',
      race_instance_id: 610026,
      random_seed: 42,
      race_type: 'TeamStadium'
    });
    expect(race?.race).toMatchObject({ round: 1, distanceType: 2, teamTotalScore: 9000 });
    expect(race?.race.teamScores).toHaveLength(1);
  });

  it('keys scores by trainer as well as trained character, which two trainers can share', () => {
    const [race] = teamTrialRaceInputs(teamTrialFile());

    expect([...race!.runnerScores.keys()]).toEqual(['7:100']);
  });

  it('resolves umadump capture timestamps and flags file mtime fallbacks as assumed', () => {
    expect(resolveTeamTrialMatchDate('TT-20261001_120000_000.json', 0)).toEqual({
      date: '2026-10-01',
      source: 'capture'
    });
    expect(resolveTeamTrialMatchDate('TT-20261001_120000_000.json.gz', 0)).toEqual({
      date: '2026-10-01',
      source: 'capture'
    });
    expect(resolveTeamTrialMatchDate('abc123.json', Date.UTC(2026, 7, 9))).toEqual({
      date: '2026-08-09',
      source: 'assumed'
    });
  });

  it('tolerates undecodable race_scenario blobs and matches umadump chara_result rows without viewer_id', () => {
    const umadumpFile = {
      race_start_params_array: [
        {
          round: 1,
          race_horse_data_array: [
            {
              team_id: 1,
              viewer_id: 101,
              trained_chara_id: 7,
              frame_order: 1,
              trainer_name: 'Me',
              card_id: 100101,
              speed: 1200,
              stamina: 900,
              pow: 1100,
              guts: 600,
              wiz: 900,
              running_style: 2,
              skill_array: []
            },
            {
              team_id: 2,
              viewer_id: 102,
              trained_chara_id: 99,
              frame_order: 2,
              trainer_name: 'Rival',
              card_id: 100201,
              speed: 1000,
              stamina: 800,
              pow: 900,
              guts: 500,
              wiz: 800,
              running_style: 1,
              skill_array: []
            }
          ]
        }
      ],
      race_result_array: [
        {
          round: 1,
          win_type: 1,
          team_total_score: 50000,
          distance_type: 5,
          race_scenario: 'bm90IGEgc2NlbmFyaW8=',
          chara_result_array: [
            {
              team_id: 1,
              trained_chara_id: 7,
              frame_order: 1,
              finish_order: 1,
              score_array: [{ raw_score_id: 60, num: 1, score: 15000, bonus_array: [] }]
            }
          ]
        }
      ]
    };

    const [capture] = parseRaceCaptures(umadumpFile, 'TT-20261001_120000_000.json', 0);
    expect(capture?.teamTrial).toMatchObject({
      round: 1,
      distanceType: 5,
      surface: 'Dirt',
      opponent: 'Rival',
      matchDate: '2026-10-01',
      dateSource: 'capture',
      scenarioDecoded: false,
      unmatchedTeam: false
    });
    const player = capture?.runners.find((r) => r.isPlayer);
    expect(player?.result?.finishOrder).toBe(1);
    expect(player?.teamTrialScores?.[0]?.score).toBe(15000);
  });

  it('accepts Global Steam captures where race_horse_data_array omits viewer_id and isolates team scores', () => {
    const companionFile = {
      race_start_params_array: [
        {
          round: 1,
          race_instance_id: 610191,
          race_horse_data_array: [
            {
              team_id: 1,
              trained_chara_id: 184,
              frame_order: 1,
              trainer_name: 'Tunnelblick',
              card_id: 103801,
              speed: 1200,
              stamina: 800,
              pow: 1100,
              guts: 600,
              wiz: 900,
              running_style: 2,
              skill_array: []
            },
            {
              team_id: 2,
              trained_chara_id: 184,
              frame_order: 2,
              trainer_name: 'Kino',
              card_id: 100201,
              speed: 1100,
              stamina: 750,
              pow: 1000,
              guts: 550,
              wiz: 850,
              running_style: 1,
              skill_array: []
            }
          ]
        }
      ],
      race_result_array: [
        {
          round: 1,
          win_type: 1,
          team_total_score: 80812,
          distance_type: 1,
          race_scenario: 'bm90IGEgc2NlbmFyaW8=',
          chara_result_array: [
            {
              team_id: 1,
              trained_chara_id: 184,
              frame_order: 1,
              finish_order: 1,
              score_array: [{ raw_score_id: 60, num: 1, score: 19099, bonus_array: [] }]
            },
            {
              team_id: 2,
              trained_chara_id: 184,
              frame_order: 2,
              finish_order: 4,
              score_array: [{ raw_score_id: 60, num: 1, score: 9999, bonus_array: [] }]
            }
          ]
        }
      ]
    };

    const [capture] = parseRaceCaptures(companionFile, 'TT-20261209_104334_531.json', 0);
    expect(capture?.teamTrial).toMatchObject({
      round: 1,
      distanceType: 1,
      surface: 'Turf',
      opponent: 'Kino',
      matchDate: '2026-12-09',
      dateSource: 'capture',
      unmatchedTeam: false
    });
    const player = capture?.runners.find((r) => r.isPlayer);
    const opponent = capture?.runners.find((r) => !r.isPlayer);
    expect(player?.teamTrialScores?.[0]?.score).toBe(19099);
    expect(player?.result?.finishOrder).toBe(1);
    expect(opponent?.teamTrialScores).toBeUndefined();
    expect(opponent?.result?.finishOrder).toBe(4);
  });
});
