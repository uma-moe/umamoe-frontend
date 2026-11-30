import { describe, expect, it } from 'vitest';
import type { RaceCourse } from '@/lib/game-data/racing/courses';
import type { SimulatorUma } from '../../simulator-uma';
import type { ComparedRaces } from '../../simulator-repository';
import type { ComparedMember } from '../../simulator-repository';
import {
  decodeHpCurves,
  spurtOutcome,
  teamHpChart,
  teamRunnerSheet,
  teamSkillRows
} from './team-runner-races';

const course = { course_id: 10504, race_track_id: 10005, distance: 2000, surface: 1 } as RaceCourse;

const uma: SimulatorUma = {
  id: 'oguri',
  name: 'Oguri Cap',
  cardId: 100601,
  trainee: {
    speed: '1552',
    stamina: '764',
    power: '1157',
    guts: '727',
    wisdom: '1229',
    runningStyle: 'Oikomi',
    motivation: '3',
    distanceAptitudes: ['A', 'A', 'S', 'A'],
    styleAptitudes: ['A', 'A', 'A', 'S'],
    groundAptitudes: ['A', 'G']
  },
  skills: []
} as SimulatorUma;

const encode = (bytes: number[]) => btoa(String.fromCharCode(...bytes));

// Two rooms on a three-point curve: she wins the first with HP to spare and runs dry 120 m out in the second.
const races: ComparedRaces = {
  place: [1, 4],
  finish_time: [121.32, 122.05],
  lengths_behind: [0, 3.2],
  max_hp: [2000, 2000],
  final_hp: [310, 0],
  exhausted_at: [null, 1880],
  spurt: [1, 2],
  spurt_start: [1333.3, 1402.5],
  check_distance: [1333.3, 1333.3],
  check_hp: [900, 640],
  need_hp: [700, 720],
  check_result: [1, 2],
  rushed_seconds: [0, 3.5],
  late_start: [false, true],
  start_delay: [0.05, 0.12],
  hp_events: [
    [{ skill_id: 200331, hp: 110, late: false }],
    [{ skill_id: 910041, hp: -60, late: true }]
  ],
  hp_curve: encode([250, 150, 39, 250, 100, 0])
};

const sheet = teamRunnerSheet({
  key: '0:0',
  uma,
  races,
  slot: 0,
  course,
  curvePoints: 3,
  skillName: (skillId) => 'Skill ' + skillId
});

describe('team runner races', () => {
  it('counts a spurt as full only when her first check allowed it', () => {
    expect(spurtOutcome(1, 1)).toBe('full');
    expect(spurtOutcome(1, 2)).toBe('short');
    expect(spurtOutcome(2, 2)).toBe('short');
    expect(spurtOutcome(8, null)).toBe('none');
  });

  it('decodes the base64 curves byte for byte', () => {
    expect([...decodeHpCurves(encode([0, 125, 250]))]).toEqual([0, 125, 250]);
  });

  it('reads every room as a session run', () => {
    const [won, dry] = sheet.record.runs;

    expect(sheet.record.runs).toHaveLength(2);
    expect(won).toMatchObject({ finishOrder: 1, finishHp: 310, spurt: 'full', spurtDelay: 0 });
    expect(won?.finishHpPercent).toBeCloseTo(15.5);
    expect(dry).toMatchObject({
      finishOrder: 4,
      exhaustedBeforeFinish: 120,
      spareHp: -80,
      spurt: 'short',
      rushed: true,
      rushedSeconds: 3.5
    });
    expect(dry?.spurtDelay).toBeCloseTo(69.2);
    expect(dry?.hpEvents).toEqual([
      { skillId: 910041, name: 'Skill 910041', timing: 'late', kind: 'drain', hpDelta: -60 }
    ]);
  });

  it('draws the HP band from the chosen rooms only', () => {
    const both = teamHpChart({ sheet, races, runs: sheet.record.runs, distance: 2000 });
    const firstOnly = teamHpChart({
      sheet,
      races,
      runs: sheet.record.runs.slice(0, 1),
      distance: 2000
    });

    expect(both?.band.distance_m).toEqual([0, 1000, 2000]);
    expect(both?.band.p50).toEqual([2000, 1000, 156]);
    expect(firstOnly?.band.p50).toEqual([2000, 1200, 312]);
    expect(firstOnly?.decision).toEqual({ at: 4000 / 3, check: 900, need: 700 });
  });

  it('marks where HP runs out only when her typical room runs dry', () => {
    const dryOnly = teamHpChart({
      sheet,
      races,
      runs: sheet.record.runs.slice(1),
      distance: 2000
    });
    const firstOnly = teamHpChart({
      sheet,
      races,
      runs: sheet.record.runs.slice(0, 1),
      distance: 2000
    });

    expect(dryOnly?.exhaustedAt).toBe(1880);
    expect(firstOnly?.exhaustedAt).toBeUndefined();
  });

  it('reads her skill activations over the rooms for the session skill card', () => {
    const estimate = { samples: 2, mean: 0, standard_error: 0 };
    const member: ComparedMember = {
      win_rate: { ...estimate, ci: [0, 0] },
      place: estimate,
      seconds_behind: estimate,
      finish_time: estimate,
      lengths_behind: estimate,
      skills: [
        { skill_id: 200331, proc_rate: 0.5, mean_distance: 1058 },
        { skill_id: 100601, proc_rate: 1, mean_distance: 0 }
      ],
      races
    };

    const rows = teamSkillRows({
      member,
      runner: sheet.record.representative,
      skillName: (skillId) => 'Skill ' + skillId
    });

    expect(rows.map((row) => row.skillId)).toEqual([100601, 200331]);
    expect(rows[0]).toMatchObject({ learnedRuns: 2, activatedRuns: 2, activationRate: 100 });
    expect(rows[0]?.witNormalizedRate).toBe(100);
    expect(rows[0]?.meanDistance).toBe(0);
    expect(rows[1]).toMatchObject({
      activatedRuns: 1,
      runsInactive: 1,
      activationRate: 50,
      meanDistance: 1058
    });
    expect(rows[1]?.witNormalizedRate).toBeGreaterThan(50);
  });
});
