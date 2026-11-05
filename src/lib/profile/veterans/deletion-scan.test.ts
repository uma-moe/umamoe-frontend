import { setupResourceFixtures } from '../../../../tests/fixtures/resource-setup';

import { describe, expect, it } from 'vitest';
import type { ProfileVeteran } from '@/pages/profile/profile-repository';
import { scanForDeletion } from './deletion-scan';

setupResourceFixtures();

const SPEED = 10;
const STAMINA = 20;
const POWER = 30;

function veteran(cardId: number, sparks: number[], createdDaysAgo = 365): ProfileVeteran {
  return {
    id: `${cardId}-${sparks.join('_')}`,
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
    creation_time: new Date(Date.UTC(2024, 0, 1) - createdDaysAgo * 86_400_000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' '),
    factor_info_array: sparks.map((base) => ({ factor_id: base * 10 + 3, level: 0 }))
  };
}

const tiers = (report: ReturnType<typeof scanForDeletion>) =>
  report.entries.map((entry) => entry.tier);

describe('deletion scan', () => {
  it('puts a veteran with no 3★ spark first', () => {
    const bare = veteran(1, []);
    const report = scanForDeletion([veteran(2, [SPEED]), bare], { keepCarriers: 1 });

    expect(report.entries[0]?.veteran).toBe(bare);
    expect(report.entries[0]?.tier).toBe('free');
  });

  it('protects the only carrier of a spark by default', () => {
    const unique = veteran(1, [STAMINA]);
    const report = scanForDeletion([unique, veteran(2, [SPEED])]);

    expect(report.entries.find((entry) => entry.veteran === unique)?.tier).toBe('protected');
  });

  it('leaves sole carriers alone when protection is off', () => {
    const unique = veteran(1, [STAMINA]);
    const report = scanForDeletion([unique, veteran(2, [SPEED])], {
      protectSoleCarriers: false,
      keepCarriers: 1
    });

    expect(tiers(report)).not.toContain('protected');
  });

  it('keeps the pool above the carrier threshold', () => {
    // Five veterans share one spark; keeping three means only two can go safely.
    const pool = Array.from({ length: 5 }, (_, index) => veteran(10 + index, [SPEED]));
    const report = scanForDeletion(pool, { keepCarriers: 3, protectSoleCarriers: false });

    expect(report.counts.safe + report.counts.free).toBe(2);
    expect(report.counts.risky).toBe(3);
  });

  it('is order-aware: the same veterans stop being safe further down the list', () => {
    const pool = Array.from({ length: 4 }, (_, index) => veteran(10 + index, [SPEED]));
    const report = scanForDeletion(pool, { keepCarriers: 2, protectSoleCarriers: false });

    const order = report.entries.map((entry) => entry.order);
    expect(order).toEqual([1, 2, 3, 4]);
    expect(report.entries[0]?.tier).toBe('safe');
    expect(report.entries.at(-1)?.tier).toBe('risky');
    expect(report.entries.at(-1)?.atRisk).toContain('Speed');
  });

  it('ranks a veteran with fewer sparks ahead of one with more, at equal cost', () => {
    const pool = [
      veteran(30, [SPEED, STAMINA, POWER]),
      veteran(31, [SPEED]),
      veteran(32, [SPEED]),
      veteran(33, [SPEED])
    ];
    const report = scanForDeletion(pool, { keepCarriers: 5, protectSoleCarriers: false });

    // Cost is zero for all of them, so the one carrying least goes first.
    expect(report.entries[0]?.veteran).toBe(pool[1]);
  });

  it('never suggests a negative or zero order for protected entries', () => {
    const report = scanForDeletion([veteran(1, [SPEED]), veteran(2, [STAMINA])]);
    for (const entry of report.entries)
      if (entry.tier === 'protected') expect(entry.order).toBeNull();
  });

  it('respects the star floor', () => {
    const twoStarOnly: ProfileVeteran = {
      ...veteran(40, []),
      factor_info_array: [{ factor_id: SPEED * 10 + 2, level: 0 }]
    };
    const report = scanForDeletion([twoStarOnly, veteran(41, [STAMINA])]);
    // At 3★ minimum it passes nothing, so it is a free cut.
    expect(report.entries[0]?.veteran).toBe(twoStarOnly);
    expect(report.entries[0]?.tier).toBe('free');
  });
});
