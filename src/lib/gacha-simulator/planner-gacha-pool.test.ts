import { describe, expect, it } from 'vitest';
import type { PlannerGachaEntry } from '@/lib/carat-planner/carat-planner';
import type { CharacterData } from '@/lib/game-data/characters';
import {
  createPlannerGachaPool,
  publishedPoolCards,
  releasedPoolCards
} from './planner-gacha-pool';
import { rarityRate } from './gacha-draw';

function character(id: number, rarity: 1 | 2 | 3, releaseDate: string): CharacterData {
  return {
    id: String(id),
    name: `Character ${id}`,
    image: '',
    rarity,
    release_date: releaseDate
  };
}

const gacha: PlannerGachaEntry = {
  gacha_id: 30430,
  gacha_type: 3,
  banner_kind: 'character',
  start_date: '2029-01-04',
  end_date: '2029-01-14',
  jewel_cost_per_pull: 150,
  pickups: [{ pickup_id: 111801, rate: 0.0075 }],
  featured_pickups: [{ pickup_id: 111801, rate: 0.0075 }],
  rarity_rates: [
    { rarity: 1, rate: 0.79 },
    { rarity: 2, rate: 0.18 },
    { rarity: 3, rate: 0.03 }
  ]
};

describe('planner gacha pools', () => {
  it('gives the first cards of a published list the millionths an even split leaves over', () => {
    const cards = publishedPoolCards({
      1: [100501],
      2: [100701],
      3: [100301, 100101, 100201, 111801, 100401, 100601, 101001, 101301]
    });

    const pool = createPlannerGachaPool({ gacha, kind: 'character', cards, source: 'live' });

    // The pickup keeps 7,500 and the other seven share 22,500, which leaves two over.
    const topRarity = pool.entries.filter((entry) => entry.rarity === 3);
    expect(topRarity).toEqual([
      { cardId: 100301, rarity: 3, odds: 3_215, featured: false },
      { cardId: 100101, rarity: 3, odds: 3_215, featured: false },
      { cardId: 100201, rarity: 3, odds: 3_214, featured: false },
      { cardId: 100401, rarity: 3, odds: 3_214, featured: false },
      { cardId: 100601, rarity: 3, odds: 3_214, featured: false },
      { cardId: 101001, rarity: 3, odds: 3_214, featured: false },
      { cardId: 101301, rarity: 3, odds: 3_214, featured: false },
      { cardId: 111801, rarity: 3, odds: 7_500, featured: true }
    ]);
    expect(pool.source).toBe('live');
    expect(rarityRate(pool, 1)).toBe(0.79);
    expect(rarityRate(pool, 2)).toBe(0.18);
    expect(rarityRate(pool, 3)).toBe(0.03);
  });

  it('keeps a featured card below the top rarity out of the split of its rarity', () => {
    const rateUp: PlannerGachaEntry = {
      ...gacha,
      featured_pickups: [
        { pickup_id: 111801, rate: 0.0075 },
        { pickup_id: 100701, rate: 0.0225 }
      ]
    };
    const cards = publishedPoolCards({
      1: [100501],
      2: [100701, 100801],
      3: [100101, 111801]
    });

    const pool = createPlannerGachaPool({
      gacha: rateUp,
      kind: 'character',
      cards,
      source: 'live'
    });

    const middleRarity = pool.entries.filter((entry) => entry.rarity === 2);
    expect(middleRarity).toEqual([
      { cardId: 100801, rarity: 2, odds: 157_500, featured: false },
      { cardId: 100701, rarity: 2, odds: 22_500, featured: true }
    ]);
  });

  it('splits the remainder across the cards JP had released by the banner date', () => {
    const cards = releasedPoolCards({
      kind: 'character',
      jpReleaseDate: new Date('2026-04-20T03:00:00Z'),
      catalog: {
        characters: [
          character(100101, 1, '2021-02-24'),
          character(100201, 1, '2021-02-24'),
          character(100301, 2, '2021-02-24'),
          character(100401, 3, '2021-02-24'),
          character(111801, 3, '2026-04-20'),
          character(111901, 3, '2026-04-21')
        ],
        supports: []
      },
      scoutedTopRarity: new Set([100401, 111801, 111901])
    });

    const pool = createPlannerGachaPool({ gacha, kind: 'character', cards, source: 'estimated' });

    expect(pool.source).toBe('estimated');
    expect(pool.entries).toEqual([
      { cardId: 100101, rarity: 1, odds: 395_000, featured: false },
      { cardId: 100201, rarity: 1, odds: 395_000, featured: false },
      { cardId: 100301, rarity: 2, odds: 180_000, featured: false },
      { cardId: 100401, rarity: 3, odds: 22_500, featured: false },
      { cardId: 111801, rarity: 3, odds: 7_500, featured: true }
    ]);
    expect(rarityRate(pool, 1)).toBe(0.79);
    expect(rarityRate(pool, 2)).toBe(0.18);
    expect(rarityRate(pool, 3)).toBe(0.03);
  });

  it('leaves out a released top-rarity card no scout has featured, such as an event reward', () => {
    const eventRewardId = 100501;

    const cards = releasedPoolCards({
      kind: 'character',
      jpReleaseDate: new Date('2026-04-20T03:00:00Z'),
      catalog: {
        characters: [
          character(100101, 1, '2021-02-24'),
          character(100301, 2, '2021-02-24'),
          character(100401, 3, '2021-02-24'),
          character(eventRewardId, 3, '2021-02-24'),
          character(111801, 3, '2026-04-20')
        ],
        supports: []
      },
      scoutedTopRarity: new Set([100401, 111801])
    });

    const releasedIds = cards.map((card) => card.id);
    expect(releasedIds).toEqual([100101, 100301, 100401, 111801]);
  });

  it('rejects a banner date that is not a date', () => {
    expect(() =>
      releasedPoolCards({
        kind: 'character',
        jpReleaseDate: new Date('not a date'),
        catalog: { characters: [], supports: [] },
        scoutedTopRarity: new Set()
      })
    ).toThrow('JP banner date');
  });

  it('rejects rates without a valid remainder pool', () => {
    const cards = publishedPoolCards({ 1: [], 2: [], 3: [111801] });

    expect(() =>
      createPlannerGachaPool({ gacha, kind: 'character', cards, source: 'estimated' })
    ).toThrow('remainder pool');
  });
});
