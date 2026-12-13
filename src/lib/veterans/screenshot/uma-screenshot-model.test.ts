import { describe, expect, it, vi } from 'vitest';
import type { CharacterData } from '@/lib/game-data/characters';
import type { G1RaceBannerEntry } from '@/lib/game-data/racing/races';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { SupportCardData } from '@/lib/game-data/support-cards/support-cards';
import type { ProfileVeteran } from '@/pages/profile/profile-repository';
import { buildUmaScreenshotModel, screenshotFileName } from './uma-screenshot-model';

vi.mock('@/lib/game-data/factors/factors', () => {
  const entries = new Map([
    [30, { id: '30', text: 'Power', type: 0 }],
    [10, { id: '10', text: 'Speed', type: 0 }],
    [50, { id: '50', text: 'Wit', type: 0 }],
    [340, { id: '340', text: 'Long', type: 1 }],
    [220, { id: '220', text: 'Pace Chaser', type: 1 }],
    [101701, { id: '101701', text: "Behold Thine Emperor's Divine Might", type: 5 }],
    [201600, { id: '201600', text: 'Groundwork', type: 3 }],
    [200010, { id: '200010', text: 'Focus', type: 3 }]
  ]);
  return {
    factorMetadata: (id: number) => entries.get(id),
    factorCategory: (id: number) => {
      const type = entries.get(id)?.type;
      if (type === 0) return 'stats';
      if (type === 1) return 'aptitude';
      if (type === 5) return 'unique';
      return 'skills-races';
    },
    decodeFactor: (encodedId: number) => {
      const baseId = Math.floor(Math.abs(encodedId) / 10);
      const entry = entries.get(baseId);
      return {
        id: baseId,
        name: entry?.text ?? `Factor ${baseId}`,
        level: Math.abs(encodedId) % 10,
        type: entry?.type ?? 3,
        category: 'skills-races'
      };
    },
    decodeFactorEntry: (factorId: number, level?: number) => {
      const baseId =
        factorId % 10 === 0 && level !== undefined ? factorId : Math.floor(factorId / 10);
      const resolvedLevel = factorId % 10 === 0 && level !== undefined ? level : factorId % 10;
      const entry = entries.get(baseId);
      return {
        id: baseId,
        name: entry?.text ?? `Factor ${baseId}`,
        level: resolvedLevel,
        type: entry?.type ?? 3,
        category: 'skills-races'
      };
    }
  };
});

function makeVeteran(): ProfileVeteran {
  return {
    id: 'vet-1',
    member_id: null,
    trained_chara_id: 999,
    card_id: 101701,
    speed: 781,
    stamina: 523,
    power: 615,
    guts: 810,
    wiz: 486,
    rank_score: 12133,
    scenario_id: 1,
    distance_type: null,
    running_style: null,
    rarity: 3,
    proper_ground_turf: 7,
    proper_ground_dirt: 5,
    proper_distance_short: 3,
    proper_distance_mile: 6,
    proper_distance_middle: 7,
    proper_distance_long: 8,
    proper_running_style_nige: 6,
    proper_running_style_senko: 7,
    proper_running_style_sashi: 7,
    proper_running_style_oikomi: 5,
    skill_array: [
      { skill_id: 100171, level: 4 },
      { skill_id: 200331, level: 1 },
      { skill_id: 201601, level: 1 }
    ],
    support_card_list: [
      { support_card_id: 30028, limit_break_count: 4 },
      { support_card_id: 20023, limit_break_count: 2 }
    ],
    factor_info_array: [
      { factor_id: 30, level: 3 },
      { factor_id: 340, level: 2 },
      { factor_id: 101701, level: 2 },
      { factor_id: 201600, level: 2 },
      { factor_id: 200010, level: 3 }
    ],
    win_saddle_id_array: [1001, 1002],
    succession_chara_array: [
      {
        position_id: 10,
        card_id: 101301,
        rank: 10,
        rarity: 3,
        talent_level: 3,
        factor_id_array: [103, 3402, 2000102],
        win_saddle_id_array: [1001, 1002]
      },
      {
        position_id: 20,
        card_id: 103001,
        rank: 10,
        rarity: 3,
        talent_level: 3,
        factor_id_array: [503, 2203],
        win_saddle_id_array: [1001]
      }
    ]
  };
}

describe('buildUmaScreenshotModel', () => {
  it('builds complete stats, aptitudes, support levels, sparks, affinity, and shared race stars', () => {
    const characters = new Map<number, CharacterData>([
      [101701, { id: '101701', name: 'Symboli Rudolf', subtitle: "Emperor's Path", image: '' }],
      [101301, { id: '101301', name: 'Mejiro McQueen', image: '' }],
      [103001, { id: '103001', name: 'Rice Shower', image: '' }]
    ]);
    const skills = new Map<number, SkillData>([
      [
        100171,
        {
          skill_id: 100171,
          name: "Behold Thine Emperor's Divine Might",
          rarity: 4,
          icon: 'utx_ico_skill_20012',
          unique: true
        }
      ],
      [
        200331,
        {
          skill_id: 200331,
          name: 'Professor of Curvature',
          rarity: 2,
          icon: 'utx_ico_skill_20012',
          baseCost: 180
        }
      ],
      [
        201601,
        {
          skill_id: 201601,
          name: 'Groundwork',
          rarity: 1,
          icon: 'utx_ico_skill_20041',
          baseCost: 100
        }
      ]
    ]);
    const supportCards = new Map<number, SupportCardData>([
      [30028, { id: '30028', name: 'Kitasan Black', rarity: 3, type: 'speed', release_date: '' }],
      [20023, { id: '20023', name: 'Sweep Tosho', rarity: 2, type: 'speed', release_date: '' }]
    ]);
    const g1GroupBySaddle = new Map<number, number>([
      [1001, 10],
      [1002, 20]
    ]);
    const g1BannerByGroup = new Map<number, G1RaceBannerEntry>([
      [
        10,
        {
          groupId: 10,
          saddleId: 1001,
          raceInstanceId: 1,
          name: 'Tokyo Yushun',
          shortName: 'Derby',
          image: '/derby.webp',
          grade: 'G1',
          order: 34
        }
      ],
      [
        20,
        {
          groupId: 20,
          saddleId: 1002,
          raceInstanceId: 2,
          name: 'Arima Kinen',
          shortName: 'Arima Kinen',
          image: '/arima.webp',
          grade: 'G1',
          order: 48
        }
      ]
    ]);

    const model = buildUmaScreenshotModel(makeVeteran(), {
      characters,
      skills,
      supportCards,
      g1GroupBySaddle,
      g1BannerByGroup,
      trainerName: 'Hinane'
    });

    expect(model.name).toBe('Symboli Rudolf');
    expect(model.subtitle).toBe("[Emperor's Path]");
    expect(model.rankInfo.label).toBe('A+');
    expect(model.stats.map((s) => s.value)).toEqual([781, 523, 615, 810, 486]);
    expect(model.aptitudes.distance.find((a) => a.label === 'Long')?.grade).toBe('S');
    expect(model.supportCards[0]?.level).toBe(50);
    expect(model.supportCards[1]?.level).toBe(35);
    expect(model.skills[0]?.showLevel).toBe(true);
    expect(model.skills[0]?.level).toBe(4);
    expect(model.effectiveSkillPoints).toBe(280);
    expect(model.sparks.main.blue?.name).toBe('Power');
    expect(model.sparks.main.whites.find((w) => w.name === 'Focus')?.looped).toBe(true);
    expect(model.sparks.main.whites.find((w) => w.name === 'Groundwork')?.looped).toBe(false);
    expect(model.sparks.parents).toHaveLength(2);
    expect(model.affinity).toMatchObject({
      p1Bonus: 6,
      p2Bonus: 3,
      selfMaxBonus: 6,
      totalMin: 9,
      totalMax: 15
    });
    expect(model.sharedRaces).toEqual([
      expect.objectContaining({ name: 'Tokyo Yushun', stars: 3 }),
      expect.objectContaining({ name: 'Arima Kinen', stars: 2 })
    ]);
    expect(screenshotFileName(model)).toBe('symboli-rudolf-12133.png');
  });
});
