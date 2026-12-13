import { describe, expect, it, vi } from 'vitest';
import type { RaceScheduleYear } from '@/components/game/race-types';
import type { OptimalRaceRecommendation } from '@/lib/game-data/racing/races';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { annotateScheduleWithParentG1s, computeSetupTargetCoverage } from './setup-coverage';
import type { PreCareerPinSlot } from './setup-library';

vi.mock('@/lib/game-data/factors/factors', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/game-data/factors/factors')>();
  const factors = [
    { id: '201600', text: 'Groundwork', type: 3 },
    { id: '200010', text: '右回り○', type: 3 },
    { id: '100100', text: 'Japan Cup', type: 2 },
    { id: '300020', text: 'Unity Cup', type: 4 }
  ];

  return {
    ...actual,
    factorMetadata: (id: number) => factors.find((factor) => Number(factor.id) === id)
  };
});

function makeSkill(id: number, name: string): SkillData {
  return { skill_id: id, name, rarity: 1, icon: 'utx_ico_skill_20011' };
}

function parent(ancestorWhiteFactorIds?: number[]): PreCareerPinSlot {
  return {
    pickerId: 'veteran',
    trainedCharaId: null,
    viewerId: null,
    cardId: null,
    label: 'Parent',
    isFriend: false,
    isFollowed: false,
    ancestorWhiteFactorIds
  };
}

const deckSlots = [
  { role: 'train', kind: 'speed', supportCardId: 30028, substitutes: [], why: null }
];

describe('setup-coverage', () => {
  it('counts shared targets once and lists both parent branches and every matching card', () => {
    const skillCatalog = new Map([
      [10, makeSkill(10, '右回り◎')],
      [20, makeSkill(20, '左回り○')],
      [30, makeSkill(30, '右回り○')]
    ]);

    const summary = computeSetupTargetCoverage({
      coreSkillIds: [10],
      bonusSkillIds: [20, 201601],
      whiteFactorIds: [200010, 201600],
      slot1: parent([200010]),
      slot2: parent([200010, 201600]),
      deckSlots: [
        ...deckSlots,
        { role: 'train', kind: 'power', supportCardId: 30040, substitutes: [], why: null }
      ],
      supportCardHintSkills: new Map([
        [30028, [10]],
        [30040, [30]]
      ]),
      skillCatalog
    });

    expect(summary.totalCount).toBe(3);
    expect(summary.coveredCount).toBe(2);
    expect(summary.legacyCoveredCount).toBe(2);
    expect(summary.deckCoveredCount).toBe(1);
    expect(summary.items[0]?.parentSlots).toEqual(['P1', 'P2']);
    expect(summary.items[0]?.deckCardIds).toEqual([30028, 30040]);
    expect(summary.items[2]?.parentSlots).toEqual(['P2']);
    expect(summary.uncoveredItems).toMatchObject([{ label: '左回り○' }]);
  });

  it('separates unavailable hints and old pins from an empty deck and empty parent slots', () => {
    const targets = {
      coreSkillIds: [201601],
      bonusSkillIds: [],
      whiteFactorIds: [],
      supportCardHintSkills: null,
      skillCatalog: null,
      slot2: null
    };

    const noPicks = computeSetupTargetCoverage({ ...targets, slot1: null, deckSlots: [] });
    const offline = computeSetupTargetCoverage({ ...targets, slot1: null, deckSlots });
    const olderPin = computeSetupTargetCoverage({ ...targets, slot1: parent(), deckSlots: [] });

    expect(noPicks.uncoveredItems).toMatchObject([{ label: 'Groundwork' }]);
    expect(offline.deckDataMissing).toBe(true);
    expect(offline.uncoveredItems).toHaveLength(0);
    expect(offline.coveredCount).toBe(0);
    expect(olderPin.parentDataMissing).toBe(true);
    expect(olderPin.uncoveredItems).toHaveLength(0);
    expect(olderPin.coveredCount).toBe(0);
  });

  it('only includes skill sparks when checking hints', () => {
    const coverage = computeSetupTargetCoverage({
      coreSkillIds: [2001],
      bonusSkillIds: [],
      whiteFactorIds: [100100, 300020, 201600],
      slot1: parent([100100]),
      slot2: null,
      deckSlots,
      supportCardHintSkills: new Map([[30028, [2002]]]),
      skillCatalog: new Map([
        [2001, makeSkill(2001, 'Japan Cup')],
        [2002, makeSkill(2002, 'Groundwork')]
      ])
    });

    expect(coverage.totalCount).toBe(2);
    expect(coverage.coveredCount).toBe(1);
    expect(coverage.items).toMatchObject([
      { label: 'Japan Cup', tier: 'core', parentSlots: [] },
      { label: 'Groundwork', tier: 'spark', deckCardIds: [30028] }
    ]);
  });

  it('annotates race schedule with parent G1 affinity gains and tracks covered vs missing races', () => {
    const years: RaceScheduleYear[] = [
      {
        id: 'classic',
        label: 'Classic Year',
        slots: [
          {
            id: 'classic-5-2',
            label: 'May Late',
            races: [
              { id: '1001', name: 'Tokyo Yushun (Japanese Derby)', shortName: 'Derby', grade: 'G1' }
            ]
          },
          {
            id: 'classic-10-2',
            label: 'Oct Late',
            races: [{ id: '1002', name: 'Kikuka Sho', shortName: 'Kikuka Sho', grade: 'G1' }]
          }
        ]
      }
    ];
    const recs: OptimalRaceRecommendation[] = [
      {
        groupId: 1,
        saddleId: 10,
        raceInstanceId: 1001,
        name: 'Tokyo Yushun (Japanese Derby)',
        shortName: 'Derby',
        scheduleLabel: 'May Late',
        year: 'classic',
        month: 5,
        half: 2,
        grade: 'G1',
        overlapsP1: true,
        overlapsP2: true,
        overlapCount: 2,
        affinityGain: 6
      },
      {
        groupId: 2,
        saddleId: 11,
        raceInstanceId: 1002,
        name: 'Kikuka Sho',
        shortName: 'Kikuka Sho',
        scheduleLabel: 'Oct Late',
        year: 'classic',
        month: 10,
        half: 2,
        grade: 'G1',
        overlapsP1: true,
        overlapsP2: false,
        overlapCount: 1,
        affinityGain: 3
      }
    ];

    const res = annotateScheduleWithParentG1s({
      scheduleYears: years,
      recommendations: recs,
      entries: [
        {
          year: 2,
          program_id: 2001,
          turn: '05_02',
          name: 'Tokyo Yushun (Japanese Derby)',
          grade: 'G1'
        }
      ],
      goalRaces: [],
      programs: null
    });

    expect(res.annotatedYears[0]?.slots[0]?.races[0]?.affinityGain).toBe(6);
    expect(res.annotatedYears[0]?.slots[1]?.races[0]?.affinityGain).toBe(3);
    expect(res.totalCount).toBe(2);
    expect(res.coveredCount).toBe(1);
    expect(res.coveredAffinity).toBe(6);
    expect(res.maxAffinity).toBe(9);
    expect(res.missingRecommendations.map((r) => r.raceInstanceId)).toEqual([1002]);
  });
});
