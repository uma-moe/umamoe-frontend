import { describe, expect, it } from 'vitest';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { MonteCarloResult } from '@/pages/simulator/simulator-repository';
import { activeEnsembleSkillsAt, buildEnsembleSkillTrack } from './ensemble-skills';

function makeBaseResult(overrides: Partial<MonteCarloResult> = {}): MonteCarloResult {
  return {
    schema_version: 5,
    engine_build: 'test',
    runs: 4,
    seeds: [1, 2, 3, 4],
    finish_order: [
      [0, 1],
      [0, 1],
      [1, 0],
      [0, 1]
    ],
    finish_times: [
      [100, 101],
      [100, 101],
      [101, 100],
      [100, 101]
    ],
    ...overrides
  };
}

function makeCatalog(): Map<number, SkillData> {
  return new Map<number, SkillData>([
    [
      100201,
      {
        skill_id: 100201,
        name: 'Angling and Scheming',
        icon: 'utx_ico_skill_20043.png',
        rarity: 3,
        unique: true
      } as SkillData
    ],
    [
      200351,
      {
        skill_id: 200351,
        name: 'Swinging Maestro',
        icon: 'utx_ico_skill_20022.png',
        rarity: 2
      } as SkillData
    ],
    [
      100501,
      {
        skill_id: 100501,
        name: 'Nemesis',
        icon: 'utx_ico_skill_20013.png',
        rarity: 3,
        unique: true
      } as SkillData
    ]
  ]);
}

describe('buildEnsembleSkillTrack and activeEnsembleSkillsAt', () => {
  it('parses per-race skill_procs, skips passives, classifies effect kinds, and looks up active skills in O(1)', () => {
    const result = makeBaseResult({
      skill_procs: [
        {
          effects: [
            [1, 1, 1 << 0, 40],
            [1, 31, 1 << 0, 0.4],
            [1, 9, 1 << 0, 0.055],
            [1, 27, 1 << 1, 0.35],
            [1, 27, 1 << 1, -0.15]
          ],
          activations: [
            // Passive skill (negative duration) must be excluded.
            [0, 200011, 0, 0, 0, 0, -1, 0, 0, 1],
            // Acceleration skill (type 31) active from 70s to 74s.
            [0, 100201, 0, 1050, 70, 1600, 4, 0, 1, 1],
            // Instant recovery skill (type 9, duration 0) visible briefly around 45s.
            [0, 200351, 0, 675, 45, 1000, 0, 0, 2, 1],
            // Speed skill on runner 1 active from 71s to 76s.
            [1, 100501, 0, 1065, 71, 1620, 5, 0, 3, 1],
            // Rival debuff emitted by runner 0 targeting runner 1 (negative value).
            [0, 209999, 0, 900, 60, 1300, 3, 0, 4, 1]
          ]
        },
        {
          effects: [
            [1, 31, 1 << 0, 0.4],
            [1, 9, 1 << 0, 0.055],
            [1, 27, 1 << 1, 0.35]
          ],
          activations: [
            [0, 100201, 0, 1065, 71, 1620, 4, 0, 0, 1],
            [0, 200351, 0, 682, 45.5, 1015, 0, 0, 1, 1],
            [1, 100501, 0, 1080, 72, 1640, 5, 0, 2, 1]
          ]
        },
        {
          effects: [[1, 31, 1 << 0, 0.4]],
          activations: [[0, 100201, 0, 1080, 72, 1650, 4, 0, 0, 1]]
        },
        {
          effects: [],
          activations: []
        }
      ]
    });

    const track = buildEnsembleSkillTrack({
      result,
      skillCatalog: makeCatalog(),
      startTime: 0,
      endTime: 105
    });

    expect(track).toBeDefined();
    const runner0 = track!.byRunner.get(0) ?? [];
    const runner1 = track!.byRunner.get(1) ?? [];

    // Passive 200011 excluded; runner 0 retains Angling and Scheming (75%), Swinging Maestro (50%), debuff (25%).
    expect(runner0.map((entry) => entry.skillId)).toEqual([100201, 200351, 209999]);
    expect(runner0[0]!.name).toBe('Angling and Scheming');
    expect(runner0[0]!.rarity).toBe('unique-main');
    expect(runner0[0]!.debuff).toBe(false);
    expect(runner0[0]!.rate).toBeCloseTo(0.75);
    expect(runner0[0]!.distanceP25).toBeCloseTo(1610);
    expect(runner0[0]!.distanceMedian).toBeCloseTo(1620);
    expect(runner0[0]!.distanceP75).toBeCloseTo(1635);

    expect(runner0[1]!.rarity).toBe('gold');
    expect(runner0[1]!.duration).toBe(0);
    expect(runner0[2]!.debuff).toBe(true);
    expect(runner0[2]!.name).toBe('Skill 209999');

    expect(runner1).toHaveLength(1);
    expect(runner1[0]!.rarity).toBe('unique-main');
    expect(runner1[0]!.rate).toBeCloseTo(0.5);

    // O(1) lookup at 73s finds Angling and Scheming active across all 3 triggered races (0.75 share).
    const activeAt73 = activeEnsembleSkillsAt(track, 0, 73);
    expect(activeAt73).toHaveLength(1);
    expect(activeAt73[0]!.skill.skillId).toBe(100201);
    expect(activeAt73[0]!.share).toBeCloseTo(0.75);

    // Instant recovery stays briefly visible at 46s (2 of 4 races = 0.5 share).
    const activeAt46 = activeEnsembleSkillsAt(track, 0, 46);
    expect(activeAt46.map((entry) => entry.skill.skillId)).toEqual([200351]);
    expect(activeAt46[0]!.share).toBeCloseTo(0.5);

    // Quiet stretch at 20s reports no active skills.
    expect(activeEnsembleSkillsAt(track, 0, 20)).toEqual([]);
  });

  it('falls back to aggregate result.skills when per-race skill_procs are omitted', () => {
    const result = makeBaseResult({
      skills: [
        {
          source_input_index: 1,
          skill_id: 100501,
          runs_triggered: 3,
          trigger_probability: 0.75,
          total_activations: 3,
          mean_activation_distance_m: 1500
        },
        {
          source_input_index: 0,
          skill_id: 200351,
          runs_triggered: 0,
          trigger_probability: 0,
          total_activations: 0,
          mean_activation_distance_m: null
        }
      ]
    });

    const track = buildEnsembleSkillTrack({
      result,
      skillCatalog: makeCatalog(),
      endTime: 105,
      timeAtDistance: (distance) => distance / 20
    });

    expect(track).toBeDefined();
    expect(track!.byRunner.has(0)).toBe(false);
    const active = activeEnsembleSkillsAt(track, 1, 76);
    expect(active).toHaveLength(1);
    expect(active[0]!.skill.name).toBe('Nemesis');
    expect(active[0]!.share).toBeCloseTo(0.75);
  });

  it('returns undefined when neither skill_procs nor aggregate skills produce non-passive entries', () => {
    const empty = buildEnsembleSkillTrack({
      result: makeBaseResult({
        skill_procs: [
          { effects: [[1, 1, 1, 40]], activations: [[0, 200011, 0, 0, 0, 0, -1, 0, 0, 1]] }
        ]
      }),
      endTime: 100
    });

    expect(empty).toBeUndefined();
    expect(activeEnsembleSkillsAt(undefined, 0, 50)).toEqual([]);
  });
});
