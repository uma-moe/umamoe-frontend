import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import type { TeamTrialScore } from '@/lib/race/capture/team-trial-capture';
import type { SkillData } from '@/lib/game-data/skills/skills';
import {
  capture,
  runner
} from '@/pages/competitive/race-analysis/simulation/race-simulation-fixtures';
import {
  buildTeamTrialLeaderboard,
  effectiveTeamTrialStats,
  filterAndSortTeamTrialUmas,
  scoreSlicesForRace,
  strongStartAssessment
} from './team-trial-leaderboard';

const skillsCatalog = new Map<number, SkillData>([
  [200001, { skill_id: 200001, name: 'Corner Recovery ○', rarity: 1, icon: '' }],
  [200002, { skill_id: 200002, name: 'Swinging Maestro', rarity: 2, icon: '' }],
  [100101, { skill_id: 100101, name: 'Shooting Star', rarity: 4, icon: '' }],
  [200099, { skill_id: 200099, name: 'Tokyo Racecourse ○', rarity: 1, icon: '' }]
]);

const skillNames = new Map([...skillsCatalog].map(([id, s]) => [id, s.name]));

function ttRunner(overrides: Partial<RaceRunner> & { scores: TeamTrialScore[] }): RaceRunner {
  const { scores, ...rest } = overrides;
  const base = runner(overrides.index ?? 0);
  return {
    ...base,
    cardId: 100101,
    trainedCharaId: 7,
    name: 'Special Week',
    isPlayer: true,
    skillIds: [200001, 200002, 100101, 200099],
    teamTrialScores: scores,
    ...rest
  };
}

function makeTtCapture(options: {
  matchKey: string;
  matchDate: string;
  dateSource?: 'capture' | 'assumed';
  round: number;
  distanceType: number;
  distance?: number;
  winType?: number;
  teamTotalScore?: number;
  opponent?: string;
  scenarioDecoded?: boolean;
  runners: RaceRunner[];
  events?: ParsedRaceCapture['events'];
}): ParsedRaceCapture {
  const base = capture([...options.runners, runner(5)]);
  return {
    ...base,
    fileName: `${options.matchKey} · Race ${options.round}`,
    raceDistance: options.distance ?? 2000,
    frames: options.scenarioDecoded === false ? [] : base.frames,
    events: options.events ?? [],
    teamTrial: {
      round: options.round,
      distanceType: options.distanceType,
      surface: options.distanceType === 5 ? 'Dirt' : 'Turf',
      teamTotalScore: options.teamTotalScore ?? 90000,
      winType: options.winType ?? 1,
      teamScores: [],
      matchKey: options.matchKey,
      matchDate: options.matchDate,
      dateSource: options.dateSource ?? 'capture',
      opponent: options.opponent ?? 'Rival',
      scenarioDecoded: options.scenarioDecoded ?? true
    }
  };
}

describe('scoreSlicesForRace', () => {
  it('groups raw_score_ids into the six Tachyon score slices', () => {
    const slices = scoreSlicesForRace([
      { rawScoreId: 60, count: 1, score: 10000, bonuses: [] },
      { rawScoreId: 5, count: 1, score: 2000, bonuses: [] },
      { rawScoreId: 57, count: 3, score: 1500, bonuses: [] },
      { rawScoreId: 56, count: 2, score: 2400, bonuses: [] },
      { rawScoreId: 40, count: 1, score: 3000, bonuses: [] },
      { rawScoreId: 93, count: 1, score: 1200, bonuses: [] },
      { rawScoreId: 25, count: 1, score: 1000, bonuses: [] },
      { rawScoreId: 58, count: 1, score: 500, bonuses: [] },
      { rawScoreId: 23, count: 1, score: -500, bonuses: [] }
    ]);

    expect(slices).toEqual({
      position: 12000,
      white_skills: 1500,
      gold_skills: 2400,
      unique_skills: 4200,
      strong_start: 1000,
      bonuses: 0
    });
  });
});

describe('buildTeamTrialLeaderboard', () => {
  it('computes per-distance stats, skill procs, spurts, stamina collapses, and daily trends', () => {
    const day1Round1 = makeTtCapture({
      matchKey: 'TT-20261001_120000_000.json',
      matchDate: '2026-10-01',
      round: 1,
      distanceType: 3,
      distance: 2000,
      teamTotalScore: 95000,
      runners: [
        ttRunner({
          index: 0,
          trainedCharaId: 7,
          cardId: 100101,
          name: 'Special Week',
          result: {
            finishOrder: 1,
            finishTime: 120,
            finishDiffTime: 0,
            runningStyle: 2,
            startDelayTime: 0.015,
            lastSpurtStartDistance: 1333,
            defeatReason: 1
          },
          scores: [
            { rawScoreId: 60, count: 1, score: 20000, bonuses: [] },
            { rawScoreId: 57, count: 1, score: 1500, bonuses: [] },
            { rawScoreId: 56, count: 1, score: 2500, bonuses: [] },
            { rawScoreId: 25, count: 1, score: 1000, bonuses: [] }
          ]
        }),
        ttRunner({
          index: 1,
          trainedCharaId: 8,
          cardId: 100201,
          name: 'Silence Suzuka',
          result: {
            finishOrder: 6,
            finishTime: 122,
            finishDiffTime: 2,
            runningStyle: 1,
            startDelayTime: 0.08,
            lastSpurtStartDistance: 1333,
            defeatReason: 6
          },
          scores: [{ rawScoreId: 65, count: 1, score: 8000, bonuses: [] }]
        })
      ],
      events: [
        { frameTime: 0, type: 3, params: [0, 200099, -1] },
        { frameTime: 30, type: 3, params: [0, 200001, 15000] },
        { frameTime: 55, type: 3, params: [0, 200002, 55000] }
      ]
    });

    const day2Round1 = makeTtCapture({
      matchKey: 'TT-20261002_120000_000.json',
      matchDate: '2026-10-02',
      dateSource: 'assumed',
      round: 1,
      distanceType: 4,
      distance: 3000,
      winType: 2,
      teamTotalScore: 82000,
      runners: [
        ttRunner({
          index: 0,
          trainedCharaId: 7,
          cardId: 100101,
          name: 'Special Week',
          result: {
            finishOrder: 3,
            finishTime: 185,
            finishDiffTime: 0.4,
            runningStyle: 2,
            startDelayTime: 0.05,
            lastSpurtStartDistance: 2000,
            defeatReason: 8
          },
          scores: [
            { rawScoreId: 62, count: 1, score: 12000, bonuses: [] },
            { rawScoreId: 40, count: 1, score: 3000, bonuses: [] }
          ]
        })
      ],
      events: [{ frameTime: 90, type: 3, params: [0, 100101, 35000] }]
    });

    const board = buildTeamTrialLeaderboard([day1Round1, day2Round1], {
      skillNames,
      skillCatalog: skillsCatalog
    });
    expect(board).toBeDefined();
    expect(board!.matchCount).toBe(2);
    expect(board!.raceCount).toBe(3);
    expect(board!.currentTeamDate).toBe('2026-10-02');
    expect(board!.currentTeamSize).toBe(1);

    expect(board!.dailyTrend).toHaveLength(2);
    expect(board!.dailyTrend[0]).toMatchObject({
      date: '2026-10-01',
      rounds: 1,
      avgRoundScore: 95000,
      races: 2,
      hasAssumed: false
    });
    expect(board!.dailyTrend[1]).toMatchObject({
      date: '2026-10-02',
      rounds: 1,
      avgRoundScore: 82000,
      hasAssumed: true,
      assumedCount: 1
    });

    const spe = board!.umas.find((u) => u.name === 'Special Week')!;
    expect(spe.inCurrentTeam).toBe(true);
    expect(spe.switchesDistance).toBe(true);
    expect(spe.overall.avgScore).toBe(20000);
    expect(spe.overall.fullSpurtRate).toBe(0.5);
    expect(spe.currentTeamDistanceCategory).toBe('Long');
    expect(effectiveTeamTrialStats(spe).stats.avgScore).toBe(15000);
    expect(effectiveTeamTrialStats(spe, 'Medium').stats.avgScore).toBe(25000);

    expect(spe.skillProc?.all).toEqual({ carried: 3, rate: 0.5 });
    expect(spe.skills.find((s) => s.skillId === 200099)?.isGreen).toBe(true);

    const suzuka = board!.umas.find((u) => u.name === 'Silence Suzuka')!;
    expect(suzuka.inCurrentTeam).toBe(false);
    expect(suzuka.staminaCollapses).toBe(1);
    expect(suzuka.defeatBreakdown[0]).toEqual({ code: 6, name: 'Stamina', count: 1 });

    const currentOnly = filterAndSortTeamTrialUmas(board!.umas, {
      roster: 'current',
      distance: '',
      scenario: '',
      sort: 'avg_score',
      query: ''
    });
    expect(currentOnly.map((u) => u.name)).toEqual(['Special Week']);

    const bySkillName = filterAndSortTeamTrialUmas(board!.umas, {
      roster: 'all',
      distance: '',
      scenario: '',
      sort: 'avg_score',
      query: 'maestro'
    });
    expect(bySkillName.map((u) => u.name)).toEqual(['Special Week']);
  });

  it('flags strong-start statistical outliers using the binomial z-test', () => {
    const high = strongStartAssessment(
      { races: 20, fast: 18, bonus: 18 },
      { races: 200, fast: 100, bonus: 100 }
    );
    expect(high?.tone).toBe('over');

    const low = strongStartAssessment(
      { races: 20, fast: 2, bonus: 2 },
      { races: 200, fast: 100, bonus: 100 }
    );
    expect(low?.tone).toBe('under');
  });
});
