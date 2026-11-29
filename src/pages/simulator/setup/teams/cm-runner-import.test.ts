import { describe, expect, it, vi } from 'vitest';
import type { RaceCourse } from '@/lib/game-data/racing/courses';
import type { Build, Performer, Runner, Summary } from '@/pages/competitive/hakuraku-types';
import {
  buildCmSearchSlots,
  extractMatchingRunners,
  materializeCmRunners
} from './cm-runner-import';

const loadTeamDetail = vi.hoisted(() => vi.fn());
const cmGet = vi.hoisted(() => vi.fn());

vi.mock('@/pages/competitive/champions-meeting/cm-data', () => ({
  cmGet,
  loadTeamDetail,
  snapshotPath: (id: string, path: string) => '/snapshots/' + id + '/' + path
}));

const course: RaceCourse = {
  course_id: 10611,
  race_track_id: 10006,
  distance: 2000,
  distance_type: 3,
  surface: 1,
  turn: 2,
  course: 1
};

const summary = {
  snapshotId: 'cm21',
  meta: { courseDistance: 'Medium', courseSurface: 'Turf' },
  cards: {
    106001: { chara: 1060, name: 'Nice Nature', outfit: 'Original' },
    101101: { chara: 1011, name: 'Grass Wonder', outfit: 'Original' },
    100601: { chara: 1006, name: 'Oguri Cap', outfit: 'Original' }
  }
} as unknown as Summary;

function runner(card: number, style: Runner['style'], full = false): Runner | Build {
  const base: Runner = {
    id: String(card),
    card,
    chara: Math.floor(card / 100),
    style,
    racingStyle: style === 6 ? 3 : style,
    score: 18000,
    stats: [1100, 900, 900, 600, 1200],
    skills: [[200531, 1]]
  };

  if (!full) return base;
  return {
    ...base,
    stats: [1100, 900, 900, 600, 1200],
    aptitudes: ['S', 'A', 'A'],
    skills: [[200531, 1]],
    trainedIds: []
  };
}

describe('CM Data runner import', () => {
  it('builds 3-slot search filters for roles and characters', () => {
    expect(buildCmSearchSlots({ style: 6 })).toEqual([{ style: 6 }, {}, {}]);
    expect(buildCmSearchSlots({ style: 6, chara: 1060 })).toEqual([
      { style: 6, chara: 1060 },
      {},
      {}
    ]);
    expect(buildCmSearchSlots({ card: 106001 })).toEqual([{ card: 106001 }, {}, {}]);
  });

  it('extracts only runners matching the requested role from captured teams', () => {
    const teams: Performer[] = [
      {
        id: 't1',
        owner: { id: 'p1', names: [] },
        members: [runner(100601, 2), runner(106001, 6), runner(101101, 6)],
        wins: 45,
        n: 100,
        ci: [0.35, 0.55],
        memberWins: [45, 0, 0]
      }
    ];

    const debuffers = extractMatchingRunners(teams, { style: 6 });

    expect(debuffers.map((match) => match.runner.card)).toEqual([106001, 101101]);
    expect(debuffers[0]!.teamWinRate).toBeCloseTo(0.45);
  });

  it('fetches team detail once when multiple runners from the same team lack aptitudes', async () => {
    loadTeamDetail.mockReset();
    const members = [runner(100601, 2, true), runner(106001, 6, true), runner(101101, 6, true)];
    loadTeamDetail.mockResolvedValue({ team: { members } });

    const umas = await materializeCmRunners({
      snapshotId: 'cm21',
      picks: [
        { teamId: 't1', memberIndex: 1, runner: runner(106001, 6, false) },
        { teamId: 't1', memberIndex: 2, runner: runner(101101, 6, false) }
      ],
      summary,
      course,
      signal: new AbortController().signal,
      random: () => 0.5
    });

    expect(loadTeamDetail).toHaveBeenCalledTimes(1);
    expect(umas.map((uma) => uma.name)).toEqual(['Nice Nature', 'Grass Wonder']);
    expect(umas[0]!.trainee.distanceAptitudes[2]).toBe('S');
    expect(umas[0]!.teamId).toBeUndefined();
    expect(umas[0]!.fanCount).toBeGreaterThan(200_000);
  });
});
