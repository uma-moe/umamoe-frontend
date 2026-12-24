import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import {
  ALL_UPLOADED_TEAMS,
  buildSessionTeamContext,
  inferDominantViewerId,
  scopeToTeamFocus
} from './session-team-focus';

interface TeamSpec {
  teamId: number;
  viewerId: number;
  trainer: string;
  isPlayer?: boolean;
  winner?: boolean;
  cardOffset?: number;
  stamina?: number;
}

function makeRunner(
  index: number,
  team: TeamSpec,
  memberSlot: number,
  finishOrder: number
): RaceRunner {
  const cardBase = team.cardOffset ?? team.teamId * 10;
  return {
    index,
    cardId: 100001 + cardBase + memberSlot,
    charaId: 1000 + cardBase + memberSlot,
    name: `${team.trainer} Uma ${memberSlot + 1}`,
    trainerName: team.trainer,
    isPlayer: Boolean(team.isPlayer),
    stats: { speed: 1600, stamina: team.stamina ?? 1000, power: 1200, guts: 900, wit: 1100 },
    aptitudes: { surface: 7, distance: 7, style: 7 },
    skillIds: [200001, 200002],
    result: {
      finishOrder,
      finishTime: 120 + finishOrder * 0.2,
      finishDiffTime: finishOrder === 1 ? 0 : finishOrder * 0.2,
      runningStyle: (memberSlot % 4) + 1
    },
    raw: {
      team_id: team.teamId,
      viewer_id: team.viewerId,
      motivation: 5,
      rank_score: 25000
    }
  };
}

function makeRace(fileName: string, teams: TeamSpec[]): ParsedRaceCapture {
  const runners: RaceRunner[] = [];
  let finish = 2;

  for (const team of teams) {
    for (let slot = 0; slot < 3; slot++) {
      const isWinner = Boolean(team.winner && slot === 0);
      const order = isWinner ? 1 : finish++;
      runners.push(makeRunner(runners.length, team, slot, order));
    }
  }

  return {
    source: 'api',
    fileName,
    courseId: 10606,
    raceDistance: 2000,
    track: { condition: '1', weather: '1', season: '3' },
    runners,
    frames: [
      {
        time: 0,
        horses: runners.map(() => ({
          distance: 0,
          lanePosition: 0,
          speed: 0,
          hp: 2000,
          temptationMode: 0,
          blockFrontHorseIndex: -1
        }))
      },
      {
        time: 120,
        horses: runners.map(() => ({
          distance: 2000,
          lanePosition: 0,
          speed: 20,
          hp: 250,
          temptationMode: 0,
          blockFrontHorseIndex: -1
        }))
      }
    ],
    events: []
  };
}

describe('session team detection and scoping', () => {
  it('infers the dominant viewer_id when captures omit player_team_member_array', () => {
    const captures = [
      makeRace('r1.json', [
        { teamId: 1, viewerId: 1001, trainer: 'Alice', winner: true, cardOffset: 10 },
        { teamId: 2, viewerId: 2001, trainer: 'Bob', cardOffset: 20 },
        { teamId: 3, viewerId: 3001, trainer: 'Carol', cardOffset: 30 }
      ]),
      makeRace('r2.json', [
        { teamId: 2, viewerId: 1001, trainer: 'Alice', cardOffset: 10 },
        { teamId: 1, viewerId: 4001, trainer: 'Dave', winner: true, cardOffset: 40 },
        { teamId: 3, viewerId: 5001, trainer: 'Eve', cardOffset: 50 }
      ])
    ];

    const inferred = inferDominantViewerId(captures);
    expect(inferred).toEqual({ viewerId: 1001, trainerName: 'Alice', races: 2 });

    const context = buildSessionTeamContext(captures);
    expect(context.detection.kind).toBe('viewer');
    expect(context.defaultSelection).toBe(ALL_UPLOADED_TEAMS);
    expect(context.playerTeams).toHaveLength(1);
    expect(context.playerTeams[0]?.trainer).toBe('Alice');
    expect(context.playerTeams[0]?.wins).toBe(1);
    expect(context.playerTeams[0]?.races).toEqual([0, 1]);

    const scope = scopeToTeamFocus(context, context.defaultSelection);
    expect(scope.isAllTeams).toBe(true);
    expect(scope.races).toHaveLength(2);
    expect(scope.playerRaces).toHaveLength(2);
    expect(scope.wins).toBe(1);
    expect(scope.neutralTeamWinRate).toBeCloseTo(100 / 3);
  });

  it('falls back to team_id = 1 when mixed CM captures have no repeating viewer_id', () => {
    const captures = [
      makeRace('800017_1.json', [
        { teamId: 1, viewerId: 101, trainer: 'Exz', winner: true, cardOffset: 10 },
        { teamId: 2, viewerId: 102, trainer: 'Kantyash', cardOffset: 20 },
        { teamId: 3, viewerId: 103, trainer: 'Xite', cardOffset: 30 }
      ]),
      makeRace('800017_2.json', [
        { teamId: 1, viewerId: 201, trainer: 'Red', cardOffset: 40 },
        { teamId: 2, viewerId: 202, trainer: 'Atommy', winner: true, cardOffset: 50 },
        { teamId: 3, viewerId: 203, trainer: 'Ayabe', cardOffset: 60 }
      ])
    ];

    expect(inferDominantViewerId(captures)).toBeUndefined();

    const context = buildSessionTeamContext(captures);
    expect(context.detection.kind).toBe('team-slot');
    expect(context.defaultSelection).toBe(ALL_UPLOADED_TEAMS);
    expect(context.playerTeams.map((team) => team.trainer)).toEqual(['Exz', 'Red']);

    const allScope = scopeToTeamFocus(context, ALL_UPLOADED_TEAMS);
    expect(allScope.races).toHaveLength(2);
    expect(allScope.playerRaces).toHaveLength(2);
    expect(allScope.wins).toBe(1);

    const redTeam = context.playerTeams.find((team) => team.trainer === 'Red')!;
    const redScope = scopeToTeamFocus(context, redTeam.id);
    expect(redScope.isAllTeams).toBe(false);
    expect(redScope.races).toHaveLength(1);
    expect(redScope.races[0]?.raceIndex).toBe(1);
    expect(redScope.races[0]?.focusedRunners.every((runner) => runner.trainerName === 'Red')).toBe(
      true
    );
  });

  it('keeps explicit isPlayer flags and scopes to a specific lineup or opponent when picked', () => {
    const captures = [
      makeRace('r1.json', [
        { teamId: 1, viewerId: 1001, trainer: 'Me', isPlayer: true, winner: true, stamina: 1000 },
        { teamId: 2, viewerId: 2001, trainer: 'RivalA' },
        { teamId: 3, viewerId: 3001, trainer: 'RivalB' }
      ]),
      makeRace('r2.json', [
        { teamId: 1, viewerId: 1001, trainer: 'Me', isPlayer: true, stamina: 1200 },
        { teamId: 2, viewerId: 4001, trainer: 'RivalC', winner: true },
        { teamId: 3, viewerId: 5001, trainer: 'RivalD' }
      ])
    ];

    const context = buildSessionTeamContext(captures);
    expect(context.detection.kind).toBe('explicit');
    expect(context.playerTeams).toHaveLength(2);
    expect(context.defaultSelection).toBe(ALL_UPLOADED_TEAMS);

    const allScope = scopeToTeamFocus(context, ALL_UPLOADED_TEAMS);
    expect(allScope.races).toHaveLength(2);
    expect(allScope.wins).toBe(1);

    const rival = context.otherTeams.find((team) => team.trainer === 'RivalC')!;
    const rivalScope = scopeToTeamFocus(context, rival.id);
    expect(rivalScope.races).toHaveLength(1);
    expect(rivalScope.races[0]?.raceIndex).toBe(1);
    expect(rivalScope.wins).toBe(1);
    expect(
      rivalScope.captures[0]?.runners
        .filter((runner) => runner.isPlayer)
        .every((runner) => runner.trainerName === 'RivalC')
    ).toBe(true);
  });

  it('keeps viewer IDs for team matching without using them as names', () => {
    const race = makeRace('labels.json', [
      { teamId: 1, viewerId: 123456789012, trainer: 'Trainer', isPlayer: true },
      { teamId: 2, viewerId: 234567890123, trainer: '234567890123' },
      { teamId: 3, viewerId: 345678901234, trainer: 'Kaori' }
    ]);

    const context = buildSessionTeamContext([race]);
    const names = new Map(context.teams.map((team) => [team.viewerId, team.trainer]));

    expect(names.get(123456789012)).toBe('You');
    expect(names.get(234567890123)).toBe('Team 2');
    expect(names.get(345678901234)).toBe('Kaori');
  });

  it('treats solo captures without team metadata as the player side', () => {
    const solo = makeRace('solo.json', [{ teamId: 0, viewerId: 0, trainer: '', winner: true }]);
    solo.runners = [
      {
        ...solo.runners[0]!,
        raw: {}
      }
    ];

    const context = buildSessionTeamContext([solo, solo]);
    expect(context.detection.kind).toBe('single-team');
    expect(context.playerTeams).toHaveLength(1);
    expect(scopeToTeamFocus(context, context.defaultSelection).playerRaces).toHaveLength(2);
  });
});
