import { describe, expect, it } from 'vitest';
import factorsFixture from '../../../../tests/fixtures/resources/factors.json';
import type { FactorMetadata } from '@/lib/game-data/factors/factors';
import {
  BLUE_FACTOR_TEXT,
  PINK_FACTOR_TEXT,
  resolveFactorChoices,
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
