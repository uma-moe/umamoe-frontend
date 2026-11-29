import { describe, expect, it } from 'vitest';
import type { RangedRoomEstimate, TeamComparison } from '../../simulator-repository';
import {
  differenceAgainst,
  differenceRangeText,
  differenceText,
  differenceVerdict,
  leadingTeams,
  lengthsAgainst,
  signedLengthsText
} from './team-comparison';

const ranged = (mean: number, ci: [number, number]): RangedRoomEstimate => ({
  samples: 2_000,
  mean,
  standard_error: 0.01,
  ci
});

const team = (name: string, rate: number) => ({
  name,
  win_rate: ranged(rate, [0, 1]),
  members: []
});

// Team 1 with Early Lead in place of Taking the Lead, as the simulator lists the pair: later team minus earlier.
const comparison: TeamComparison = {
  schema_version: 1,
  engine_build: 'test',
  source: { course_id: 10611, distinct_rooms: 2_000 },
  seed: 42,
  rooms: 2_000,
  hp_curve_points: 41,
  teams: [team('Taking the Lead', 0.421), team('Early Lead', 0.393)],
  differences: [
    {
      team: 1,
      against: 0,
      win_rate: ranged(-0.027, [-0.047, -0.007]),
      members: [
        { lengths: ranged(-0.4, [-0.6, -0.2]) },
        { lengths: ranged(0, [-0.1, 0.1]) },
        { lengths: ranged(0.1, [0, 0.2]) }
      ]
    }
  ]
};

describe('team comparison', () => {
  it('reads a pair either way round', () => {
    const listed = differenceAgainst(comparison, 1, 0);
    const flipped = differenceAgainst(comparison, 0, 1);

    expect(listed?.mean).toBe(-0.027);
    expect(flipped?.mean).toBe(0.027);
    expect(flipped?.ci).toEqual([0.007, 0.047]);
  });

  it("reads a runner's lengths against her counterpart either way round", () => {
    const listed = lengthsAgainst(comparison, 1, 0, 0);
    const flipped = lengthsAgainst(comparison, 0, 1, 0);

    expect(listed?.mean).toBe(-0.4);
    expect(flipped?.mean).toBe(0.4);
    expect(flipped?.ci).toEqual([0.2, 0.6]);
  });

  it('signs lengths and keeps an even result unsigned', () => {
    expect(signedLengthsText(0.34)).toBe('+0.3 L');
    expect(signedLengthsText(-1.25)).toBe('-1.3 L');
    expect(signedLengthsText(0.04)).toBe('0.0 L');
  });

  it('calls a difference only when its whole range is on one side', () => {
    expect(differenceVerdict(ranged(0.027, [0.007, 0.047]))).toBe('better');
    expect(differenceVerdict(ranged(-0.027, [-0.047, -0.007]))).toBe('worse');
    expect(differenceVerdict(ranged(0.004, [-0.01, 0.018]))).toBe('unclear');
  });

  it('says a difference in wins per 100 rooms', () => {
    const worse = ranged(-0.027, [-0.047, 0.006]);

    expect(differenceText(worse)).toBe('2.7 fewer wins per 100 rooms');
    expect(differenceRangeText(worse)).toBe('likely 4.7 fewer to 0.6 more');
  });

  it('marks the team with the most wins, and none when all are even', () => {
    const even = { ...comparison, teams: [team('A', 0.3), team('B', 0.3)] };

    expect(leadingTeams(comparison)).toEqual([0]);
    expect(leadingTeams(even)).toEqual([]);
  });
});
