import { setupResourceFixtures } from '../../../../tests/fixtures/resource-setup';

import { describe, expect, it } from 'vitest';
import type { ProfileVeteran } from '@/pages/profile/profile-repository';
import { scanForDeletion } from './deletion-scan';

setupResourceFixtures();

// Factor bases: blue Speed (type 0, 90% at 3★), pink Mile (type 1, 5%), white skill (type 3, 9%).
const SPEED = 10;
const MILE = 320;
const PLAYFULLY = 201_660;

function veteran(cardId: number, sparks: number[], level = 3): ProfileVeteran {
  return {
    id: `${cardId}-${sparks.join('_')}-${level}`,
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
    // Old enough that no run counts as an active loop.
    creation_time: '2024-01-01 00:00:00',
    factor_info_array: sparks.map((base) => ({ factor_id: base * 10 + level, level: 0 }))
  };
}

const tiers = (report: ReturnType<typeof scanForDeletion>) =>
  report.entries.map((entry) => entry.tier);

describe('deletion scan', () => {
  it('puts a veteran with no spark first', () => {
    const bare = veteran(1, []);
    const report = scanForDeletion([veteran(2, [MILE]), bare], { keepCarriers: 1 });

    expect(report.entries[0]?.veteran).toBe(bare);
    expect(report.entries[0]?.tier).toBe('free');
  });

  it('protects the only copy of a spark by default', () => {
    const unique = veteran(1, [MILE]);
    const report = scanForDeletion([unique, veteran(2, [SPEED])]);

    expect(report.entries.find((entry) => entry.veteran === unique)?.tier).toBe('protected');
  });

  it('leaves sole copies alone when protection is off', () => {
    const unique = veteran(1, [MILE]);
    const report = scanForDeletion([unique, veteran(2, [SPEED])], {
      protectSoleCarriers: false,
      keepCarriers: 1
    });

    expect(tiers(report)).not.toContain('protected');
  });

  it('wants one copy of a blue, because a blue passes 90% of the time', () => {
    // Five veterans share Speed 3★; only the last one is worth keeping.
    const pool = Array.from({ length: 5 }, (_, index) => veteran(20 + index, [SPEED]));
    const report = scanForDeletion(pool, { keepCarriers: 3, protectSoleCarriers: false });

    expect(report.counts.safe).toBe(4);
    expect(report.counts.risky).toBe(1);
  });

  it('wants keepCarriers copies of a pink, which passes 5%', () => {
    const pool = Array.from({ length: 5 }, (_, index) => veteran(30 + index, [MILE]));
    const report = scanForDeletion(pool, { keepCarriers: 3, protectSoleCarriers: false });

    expect(report.counts.safe).toBe(2);
    expect(report.counts.risky).toBe(3);
  });

  it('wants two copies of a white skill, which passes 9%', () => {
    const pool = Array.from({ length: 4 }, (_, index) => veteran(40 + index, [PLAYFULLY]));
    const report = scanForDeletion(pool, { keepCarriers: 3, protectSoleCarriers: false });

    expect(report.counts.safe).toBe(2);
    expect(report.counts.risky).toBe(2);
  });

  it('keeps extra copies of a spark the player nominated', () => {
    const pool = Array.from({ length: 4 }, (_, index) => veteran(50 + index, [MILE]));
    const plain = scanForDeletion(pool, { keepCarriers: 1, protectSoleCarriers: false });
    const nominated = scanForDeletion(pool, {
      keepCarriers: 1,
      protectSoleCarriers: false,
      prioritySparks: [MILE]
    });

    expect(plain.counts.safe).toBe(3);
    expect(nominated.counts.safe).toBe(2);
  });

  it('is order-aware: the same veterans stop being safe further down the list', () => {
    const pool = Array.from({ length: 4 }, (_, index) => veteran(60 + index, [MILE]));
    const report = scanForDeletion(pool, { keepCarriers: 2, protectSoleCarriers: false });

    expect(report.entries.map((entry) => entry.order)).toEqual([1, 2, 3, 4]);
    expect(report.entries[0]?.tier).toBe('safe');
    expect(report.entries.at(-1)?.tier).toBe('risky');
    expect(report.entries.at(-1)?.atRisk).toContain('Mile');
  });

  it('ranks a veteran with fewer sparks ahead of one with more, at equal cost', () => {
    const pool = [
      veteran(70, [MILE, SPEED, PLAYFULLY]),
      veteran(71, [MILE]),
      veteran(72, [MILE]),
      veteran(73, [MILE])
    ];
    const report = scanForDeletion(pool, { keepCarriers: 5, protectSoleCarriers: false });

    expect(report.entries[0]?.veteran).toBe(pool[1]);
  });

  it('leaves protected entries without an order', () => {
    const report = scanForDeletion([veteran(1, [SPEED]), veteran(2, [MILE])]);
    for (const entry of report.entries)
      if (entry.tier === 'protected') expect(entry.order).toBeNull();
  });

  it('respects the star floor', () => {
    const twoStarOnly = veteran(80, [MILE], 2);
    const report = scanForDeletion([twoStarOnly, veteran(81, [SPEED])]);
    expect(report.entries[0]?.veteran).toBe(twoStarOnly);
    expect(report.entries[0]?.tier).toBe('free');
  });
});
