import { setupResourceFixtures } from '../../../../tests/fixtures/resource-setup';

import { describe, expect, it } from 'vitest';
import type { ProfileVeteran } from '@/pages/profile/profile-repository';
import { detectLoopBranches, rosterVerdicts } from './roster-verdict';

setupResourceFixtures();

const NOW = Date.parse('2026-11-05T00:00:00Z');
const SPEED = 10;
const STAMINA = 20;
const POWER = 30;
const GUTS = 40;
const WIT = 50;
const MILE = 320;

function daysAgo(days: number): string {
  return new Date(NOW - days * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
}

/** A veteran carrying each given base spark at 3★, with optional parent spark sets. */
function veteran(
  cardId: number,
  sparks: number[],
  createdDaysAgo = 365,
  parents: number[][] = []
): ProfileVeteran {
  const encode = (base: number) => base * 10 + 3;
  return {
    id: `${cardId}-${createdDaysAgo}-${sparks.join('_')}`,
    member_id: cardId,
    card_id: cardId,
    distance_type: null,
    running_style: null,
    speed: null,
    stamina: null,
    power: null,
    guts: null,
    wiz: null,
    rank_score: null,
    creation_time: daysAgo(createdDaysAgo),
    factor_info_array: sparks.map((base) => ({ factor_id: encode(base), level: 0 })),
    succession_chara_array: parents.map((group, index) => ({
      position_id: index === 0 ? 10 : 20,
      card_id: 9000 + index,
      rank: 0,
      rarity: null,
      talent_level: null,
      factor_id_array: [],
      factor_info_array: group.map((base) => ({ factor_id: encode(base), level: 0 }))
    }))
  };
}

function tones(veterans: ProfileVeteran[], overrides = {}) {
  return new Map(
    [...rosterVerdicts(veterans, { now: NOW, overrides })].map(([v, verdict]) => [
      v.id,
      verdict.tone
    ])
  );
}

describe('roster verdicts', () => {
  it('flags a veteran with no 3★ spark anywhere', () => {
    const bare = veteran(1, []);
    const verdicts = rosterVerdicts([bare, veteran(2, [SPEED])], { now: NOW });
    expect(verdicts.get(bare)?.tone).toBe('free-cut');
  });

  it('reads parent sparks, not just the veteran’s own', () => {
    const throughParent = veteran(1, [], 365, [[STAMINA]]);
    const verdicts = rosterVerdicts([throughParent, veteran(2, [SPEED])], { now: NOW });
    expect(verdicts.get(throughParent)?.tone).toBe('scarce');
    expect(verdicts.get(throughParent)?.threeStars).toBe(1);
  });

  it('protects the only carrier of a spark', () => {
    const verdicts = rosterVerdicts([veteran(1, [SPEED]), veteran(2, [STAMINA])], { now: NOW });
    expect([...verdicts.values()].every((verdict) => verdict.tone === 'scarce')).toBe(true);
    expect([...verdicts.values()][0]?.exclusive.length).toBe(1);
  });

  it('cuts a veteran whose every spark is crowded', () => {
    const crowded = Array.from({ length: 11 }, (_, index) => veteran(100 + index, [SPEED]));
    expect(tones(crowded).size).toBe(11);
    expect([...rosterVerdicts(crowded, { now: NOW }).values()].every((v) => v.tone === 'cut')).toBe(
      true
    );
  });

  it('keeps a veteran whose spark is worth more copies than the pool has', () => {
    // A pink activates 5% of the time, so three copies are worth holding: two is not enough.
    const verdicts = rosterVerdicts([veteran(1, [MILE]), veteran(2, [MILE])], { now: NOW });
    expect([...verdicts.values()].every((verdict) => verdict.tone === 'keep')).toBe(true);
  });

  it('cuts a blue that only needs one copy, because it activates 9 times in 10', () => {
    const verdicts = rosterVerdicts([veteran(1, [SPEED]), veteran(2, [SPEED])], { now: NOW });
    expect([...verdicts.values()].every((verdict) => verdict.tone === 'cut')).toBe(true);
  });

  it('ignores 1★ and 2★ sparks when deciding', () => {
    const thin: ProfileVeteran = {
      ...veteran(1, []),
      factor_info_array: [
        { factor_id: SPEED * 10 + 1, level: 0 },
        { factor_id: STAMINA * 10 + 2, level: 0 }
      ]
    };
    expect(rosterVerdicts([thin, veteran(2, [SPEED])], { now: NOW }).get(thin)?.tone).toBe(
      'free-cut'
    );
  });
});

describe('player-rated skills', () => {
  // Nine carriers of a blue: far more copies than the one a 90% spark needs.
  const shared = Array.from({ length: 9 }, (_, index) => veteran(200 + index, [SPEED]));

  it('rates an unknown skill as unrated instead of worthless', () => {
    const verdicts = rosterVerdicts(shared, { now: NOW });
    expect([...verdicts.values()][0]?.unrated).toEqual(['Speed']);
    expect([...verdicts.values()][0]?.priority).toBe('none');
  });

  it('lets a rating raise how much a spark is worth without changing who is expendable', () => {
    // Copies decide expendability; the rating decides how worth farming the skill is.
    const plain = [...rosterVerdicts(shared, { now: NOW }).values()];
    const rated = [...rosterVerdicts(shared, { now: NOW, overrides: { speed: 'T0' } }).values()];
    expect(plain.every((verdict) => verdict.tone === 'cut')).toBe(true);
    expect(rated.every((verdict) => verdict.tone === 'cut')).toBe(true);
    expect(plain[0]?.priority).toBe('none');
    expect(rated[0]?.priority).toBe('core');
  });

  it('stops warning about a skill the player ignores', () => {
    const verdicts = rosterVerdicts(shared, { now: NOW, overrides: { speed: 'ignore' } });
    expect([...verdicts.values()][0]?.unrated).toEqual([]);
  });

  it('lets a player override demote a core skill back to filler', () => {
    const nine = Array.from({ length: 9 }, (_, index) => veteran(300 + index, [SPEED]));
    const vetoed = rosterVerdicts(nine, { now: NOW, overrides: { speed: 'T5' } });
    expect([...vetoed.values()].every((verdict) => verdict.priority === 'filler')).toBe(true);
  });
});

describe('pool shape', () => {
  it('counts copies of the same character', () => {
    const pool = [veteran(7, [SPEED]), veteran(7, [STAMINA]), veteran(8, [POWER])];
    const verdicts = rosterVerdicts(pool, { now: NOW });
    const seven = [...verdicts].filter(([vet]) => vet.card_id === 7);
    expect(seven.every(([, verdict]) => verdict.copies === 2)).toBe(true);
  });

  it('flags a lineage that repeats its own character', () => {
    const repeated: ProfileVeteran = {
      ...veteran(9, [SPEED]),
      succession_chara_array: [
        {
          position_id: 11,
          card_id: 9,
          rank: 0,
          rarity: null,
          talent_level: null,
          factor_id_array: []
        }
      ]
    };
    expect(rosterVerdicts([repeated], { now: NOW }).get(repeated)?.lineageRepeats).toBe(true);

    const clean = veteran(9, [SPEED]);
    expect(rosterVerdicts([clean], { now: NOW }).get(clean)?.lineageRepeats).toBe(false);
  });
});

describe('loop branches', () => {
  // Same character, six recent runs, quality climbing 1 → 5 while the core three hold.
  const loopRun = [
    veteran(500, [SPEED], 6),
    veteran(500, [SPEED], 5),
    veteran(500, [SPEED], 4),
    veteran(500, [SPEED, STAMINA, POWER], 3),
    veteran(500, [SPEED, STAMINA, POWER, GUTS], 2),
    veteran(500, [SPEED, STAMINA, POWER, GUTS, WIT], 1)
  ];

  it('finds a rising loop and its core sparks', () => {
    const [branch] = detectLoopBranches(loopRun, NOW);
    expect(branch?.cardId).toBe(500);
    expect(branch?.rising).toBe(true);
    expect(branch?.sparkIds.sort()).toEqual([SPEED, STAMINA, POWER].sort());
  });

  it('holds the veteran that carries the whole core', () => {
    const pool = [...loopRun, veteran(900, [WIT])];
    const verdicts = rosterVerdicts(pool, { now: NOW });
    expect(verdicts.get(loopRun[5]!)?.tone).toBe('loop');
    expect(verdicts.get(loopRun[0]!)?.tone).not.toBe('loop');
  });

  it('does not hold a branch that stopped improving', () => {
    const flat = [
      veteran(600, [SPEED, STAMINA, POWER], 6),
      veteran(600, [SPEED, STAMINA, POWER], 5),
      veteran(600, [SPEED, STAMINA, POWER], 4),
      veteran(600, [SPEED, STAMINA, POWER], 3),
      veteran(600, [SPEED, STAMINA, POWER], 2),
      veteran(600, [SPEED, STAMINA, POWER], 1)
    ];
    expect(detectLoopBranches(flat, NOW)[0]?.rising).toBe(false);
    expect(rosterVerdicts(flat, { now: NOW }).get(flat[0]!)?.tone).not.toBe('loop');
  });

  it('does not hold a different character that shares one core spark', () => {
    // SPEED is the loop's core, but this veteran is not that character.
    const pool = [...loopRun, veteran(901, [SPEED, WIT])];
    const verdicts = rosterVerdicts(pool, { now: NOW });
    expect(verdicts.get(pool.at(-1)!)?.tone).not.toBe('loop');
  });

  it('does not hold the loop character if it carries only part of the core', () => {
    const pool = [...loopRun, veteran(500, [SPEED], 1)];
    const verdicts = rosterVerdicts(pool, { now: NOW });
    // The original run's full-core veteran holds the loop; a partial one does not.
    const partial = pool.at(-1)!;
    expect(verdicts.get(partial)?.tone).not.toBe('loop');
  });
});
