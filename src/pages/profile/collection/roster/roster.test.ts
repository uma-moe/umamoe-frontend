import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
import { afterEach, expect, it, vi } from 'vitest';
import type { CharacterData } from '@/lib/game-data/characters';
import { readPopulation } from '../../records/collection-progress';
import { recordsRepository } from '../../records/records-repository';
import { filterRoster, loadRoster, traineeProgress, type RosterEntry } from './roster';

afterEach(() => vi.restoreAllMocks());

const filters = {
  search: '',
  specialty: '',
  rarity: '',
  upgrade: '',
  stars: '',
  hints: '',
  order: 'name',
  population: { status: 'loading' }
} satisfies Parameters<typeof filterRoster>[1];

const original = {
  kind: 'trainee',
  id: 100101,
  name: 'Special Week',
  subtitle: 'Original',
  baseRarity: 1,
  potentialLevel: 5,
  stars: 4,
  hints: [{ skillId: 200512, level: 2 }],
  hintTotal: 2
} satisfies RosterEntry;

const summer = {
  ...original,
  id: 100102,
  subtitle: 'Summer',
  baseRarity: 3,
  potentialLevel: 1,
  stars: 5,
  hints: [],
  hintTotal: 0
};
const grass = {
  ...original,
  id: 101101,
  name: 'Grass Wonder',
  baseRarity: 2,
  potentialLevel: null,
  stars: null,
  hints: null,
  hintTotal: null
};
const trainees = Object.freeze([grass, summer, original]);

const support = {
  kind: 'support',
  id: 30028,
  name: 'Kitasan Black',
  subtitle: '',
  type: 'Speed',
  grade: 3,
  rarity: 'SSR',
  level: 30,
  currentCap: 30,
  nextCap: 35,
  xpToCap: 0,
  effects: null,
  hintIds: [],
  limitBreak: 0
} satisfies RosterEntry;

it.each(['global', 'jp'] as const)(
  'skips missing placeholders and keeps synced trainees in %s',
  async (region) => {
    const outfit = { name: 'Special Week', image: '', isReleased_en: true };
    const characters = new Map<number, CharacterData>([
      [100101, { ...outfit, id: '100101', rarity: 1 }],
      [100102, { ...outfit, id: '100102' }],
      [100103, { ...outfit, id: '100103', rarity: 3, isReleased_en: false }],
      [9101101, { ...outfit, id: '9101101', rarity: 0 }],
      [9100101, { ...outfit, id: '9100101', rarity: 0 }]
    ]);
    const request = vi.spyOn(recordsRepository, 'trainees').mockResolvedValue([
      {
        id: 100101,
        potentialLevel: 5,
        stars: 4,
        hints: [
          { skillId: 200512, level: 2 },
          { skillId: 200511, level: 1 }
        ]
      },
      { id: 9100101, potentialLevel: null, stars: null, hints: null },
      { id: 101101, potentialLevel: 2, stars: 2, hints: [] }
    ]);

    const roster = await loadRoster({ accountId: '123', region, characters, supports: false });
    const missing = roster.items('missing');

    const unknownRarity = { id: 100102, baseRarity: null };
    const japanOnly = { id: 100103, baseRarity: 3 };
    expect(missing).toMatchObject(region === 'jp' ? [unknownRarity, japanOnly] : [unknownRarity]);
    expect(roster.items('owned')).toMatchObject([
      { id: 100101, baseRarity: 1, stars: 4, hintTotal: 3 },
      { id: 9100101, baseRarity: 0, stars: null, hintTotal: null },
      { id: 101101, baseRarity: null, stars: 2, hintTotal: 0 }
    ]);
    expect(request).toHaveBeenCalledTimes(1);
  }
);

it.each([original, grass, summer])(
  'filters each outfit by its base rarity of $baseRarity',
  (outfit) => {
    const matches = filterRoster(trainees, { ...filters, rarity: String(outfit.baseRarity) });

    expect(matches).toEqual([outfit]);
  }
);

it('uses the gold frame from Potential Lv 3 and a normal frame for missing levels', () => {
  expect(outfitFrame(null)).toBe('normal');
  expect(outfitFrame(1)).toBe('normal');
  expect(outfitFrame(2)).toBe('normal');
  expect(outfitFrame(3)).toBe('gold');
  expect(outfitFrame(4)).toBe('gold');
  expect(outfitFrame(5)).toBe('gold');
});

it('matches individual potential levels independently of an outfit’s base rarity', () => {
  const match = filterRoster(trainees, { ...filters, upgrade: '1' });

  expect(match).toEqual([summer]);
});

it('sorts and filters on current stars independently of base rarity and potential', () => {
  const byStars = filterRoster(trainees, { ...filters, order: 'stars' });
  const fourStars = filterRoster(trainees, { ...filters, stars: '4' });

  expect(byStars).toEqual([summer, original, grass]);
  expect(fourStars).toEqual([original]);
});

it('distinguishes known zero from unsynced hints when filtering and sorting', () => {
  const byHints = filterRoster(trainees, { ...filters, order: 'hints' });
  const upgraded = filterRoster(trainees, { ...filters, hints: 'upgraded' });
  const untouched = filterRoster(trainees, { ...filters, hints: 'none' });

  expect(byHints).toEqual([original, summer, grass]);
  expect(upgraded).toEqual([original]);
  expect(untouched).toEqual([summer]);
});

it('excludes missing values from each upgrade count independently', () => {
  const totals = traineeProgress([original, summer, { ...grass, stars: 2 }]);

  expect(totals.stars).toEqual({ synced: 3, max: 1 });
  expect(totals.hints).toEqual({ synced: 2, upgraded: 1 });
});

it('sorts by descending base rarity independently of potential', () => {
  const unknown = { ...grass, id: 101102, baseRarity: null };
  const byRarity = filterRoster([unknown, ...trainees], { ...filters, order: 'rarity' });

  expect(byRarity).toEqual([summer, grass, original, unknown]);
});

it('keeps unknown potential levels last in both directions', () => {
  const highest = filterRoster(trainees, { ...filters, order: 'rank' });
  const lowest = filterRoster(trainees, { ...filters, order: 'rank-asc' });

  expect(highest).toEqual([original, summer, grass]);
  expect(lowest).toEqual([summer, original, grass]);
});

it('reverses names while keeping same-name outfits in ascending ID order', () => {
  const reverseNames = filterRoster(trainees, { ...filters, order: 'name-desc' });

  expect(reverseNames).toEqual([original, summer, grass]);
});

it('orders ownership counts in either direction and breaks ties by name and ID', () => {
  const unowned = { ...grass, id: 100701, name: 'Gold Ship' };
  const entries = [summer, original, grass, unowned];
  const population = readPopulation({
    trainers: 20,
    owners: { 100101: 12, 100102: 12, 101101: 12 }
  });

  const mostOwned = filterRoster(entries, { ...filters, population, order: 'popular' });
  const leastOwned = filterRoster(entries, { ...filters, population, order: 'community' });

  expect(mostOwned).toEqual([grass, original, summer, unowned]);
  expect(leastOwned).toEqual([unowned, grass, original, summer]);
});

it('preserves support rarity filters and sorts support cards by ownership', () => {
  const rare = { ...support, id: 10028, grade: 1, rarity: 'R' };
  const cards = [rare, support];
  const population = readPopulation({ trainers: 20, owners: { 10028: 19, 30028: 4 } });

  const matches = filterRoster(cards, { ...filters, rarity: 'SSR', specialty: 'Speed' });
  const byRarity = filterRoster(cards, { ...filters, order: 'rarity' });
  const mostOwned = filterRoster(cards, { ...filters, population, order: 'popular' });

  expect(matches).toEqual([support]);
  expect(byRarity).toEqual([support, rare]);
  expect(mostOwned).toEqual([rare, support]);
});

it('includes owned zero-LB cards and skips unowned cards for exact and grouped limits', () => {
  const missing = { ...support, id: 30001, limitBreak: null, level: null };
  const second = { ...support, id: 30003, limitBreak: 2, level: 40 };
  const cards = [missing, support, second];

  expect(filterRoster(cards, { ...filters, upgrade: '0' })).toEqual([support]);
  expect(filterRoster(cards, { ...filters, upgrade: '2' })).toEqual([second]);
  expect(filterRoster(cards, { ...filters, upgrade: 'lower' })).toEqual([second, support]);
});

it('matches search terms across support name, title, type and rarity', () => {
  const kitasan = { ...support, subtitle: '[Fire at My Heels]' };
  const rare = { ...kitasan, id: 10028, rarity: 'R', grade: 1 };

  const matches = filterRoster([kitasan, rare], { ...filters, search: 'speed heels ssr kitasan' });

  expect(matches).toEqual([kitasan]);
});

it('groups variants by support type and then by rarity', () => {
  const wit = { ...support, id: 30001, type: 'Wit' as const };
  const speed = { ...support, id: 10028, grade: 1, rarity: 'R' };
  const cards = filterRoster([wit, speed, support], { ...filters, order: 'type' });

  expect(cards).toEqual([support, speed, wit]);
});

it('treats zero limit breaks as a recorded rank ahead of missing support levels', () => {
  const missing = { ...support, id: 30001, limitBreak: null, level: null };
  const maxed = { ...support, id: 30003, limitBreak: 4, level: 50 };
  const cards = [missing, support, maxed];

  const highest = filterRoster(cards, { ...filters, order: 'rank' });
  const lowest = filterRoster(cards, { ...filters, order: 'rank-asc' });

  expect(highest).toEqual([maxed, support, missing]);
  expect(lowest).toEqual([support, maxed, missing]);
});
