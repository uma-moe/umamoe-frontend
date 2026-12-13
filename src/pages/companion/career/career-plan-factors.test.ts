import { describe, expect, it } from 'vitest';
import factorsFixture from '../../../../tests/fixtures/resources/factors.json';
import type { FactorMetadata } from '@/lib/game-data/factors/factors';
import {
  BLUE_FACTOR_TEXT,
  PINK_FACTOR_TEXT,
  resolveFactorChoices,
  searchWhiteFactors,
  whiteFactorOptions,
  type FactorChoice
} from './career-plan-factors';

const catalog: FactorMetadata[] = factorsFixture;

function idsByKey<Key extends string>(
  choices: FactorChoice<Key>[]
): Record<string, number | undefined> {
  return Object.fromEntries(choices.map((choice) => [choice.key, choice.id]));
}

describe('resolveFactorChoices', () => {
  it('resolves every blue and pink editor key to its catalog factor id', () => {
    const blue = resolveFactorChoices(BLUE_FACTOR_TEXT, catalog);
    const pink = resolveFactorChoices(PINK_FACTOR_TEXT, catalog);

    expect(idsByKey(blue)).toEqual({
      speed: 10,
      stamina: 20,
      power: 30,
      guts: 40,
      wiz: 50
    });
    expect(idsByKey(pink)).toEqual({
      turf: 110,
      dirt: 120,
      nige: 210,
      senko: 220,
      sashi: 230,
      oikomi: 240,
      short: 310,
      mile: 320,
      middle: 330,
      long: 340
    });
  });

  it('leaves the id empty for a key the catalog has no factor for', () => {
    const partialCatalog = catalog.filter((factor) => factor.text !== 'Wit');

    const blue = idsByKey(resolveFactorChoices(BLUE_FACTOR_TEXT, partialCatalog));

    expect(blue.wiz).toBeUndefined();
    expect(blue.speed).toBe(10);
  });
});

describe('whiteFactorOptions', () => {
  it('keeps the race, skill and scenario sparks and drops the unique ones', () => {
    const options = whiteFactorOptions(catalog);
    const types = new Set(options.map((factor) => factor.type));

    expect(types).toEqual(new Set([2, 3, 4]));
    expect(options).toHaveLength(30 + 185 + 3);
  });
});

describe('searchWhiteFactors', () => {
  it('waits for two characters before it searches', () => {
    expect(searchWhiteFactors(catalog, 'a', [])).toEqual([]);
    expect(searchWhiteFactors(catalog, '  ', [])).toEqual([]);
  });

  it('matches names case-insensitively and ignores leading whitespace', () => {
    const matches = searchWhiteFactors(catalog, '  tenno sho', []);

    expect(matches.map((factor) => factor.text)).toContain('Tenno Sho (Spring)');
  });

  it('leaves out factors the plan already picked', () => {
    const picked = [100060];

    const matches = searchWhiteFactors(catalog, 'tenno sho', picked);

    expect(matches.map((factor) => factor.text)).not.toContain('Tenno Sho (Spring)');
  });

  it('never offers a unique spark', () => {
    const unique = catalog.find((factor) => factor.type === 5);
    expect(unique).toBeDefined();

    const matches = searchWhiteFactors(catalog, unique?.text.slice(0, 6) ?? '', [], 50);

    expect(matches.some((factor) => factor.type === 5)).toBe(false);
  });

  it('caps the result list', () => {
    const matches = searchWhiteFactors(catalog, 'sho', [], 3);

    expect(matches).toHaveLength(3);
  });
});
