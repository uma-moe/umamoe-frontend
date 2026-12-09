import { setupResourceFixtures } from '../../../../tests/fixtures/resource-setup';

import { expect, it } from 'vitest';
import { raceBanner, skillIcon } from '@/lib/game-assets/art-links';
import { factorImage, factorOptions, factorSkills, loadFactorArtwork } from './factors';
import { loadRaceFactorImages, normalizeRaceName } from '../racing/races';
import { scenarios } from '../scenarios';

setupResourceFixtures();

it('uses race-title and scenario artwork before generic skill icons, sharing the lazy race catalog', async () => {
  const loading = loadFactorArtwork();
  expect(loadFactorArtwork()).toBe(loading);
  await loading;
  for (const factor of factorOptions().filter((entry) => entry.type === 2)) {
    expect(factorImage(Number(factor.id)), factor.text).toMatch(
      /\/art\/races\/banners\/\d{4}\.webp$/
    );
  }

  const images = await loadRaceFactorImages();
  expect(images.get('jdderby')).toBe(images.get('japandirtderby'));
  expect(images.get('jbclclassic')).toBe(images.get('jbcladiesclassic'));
  expect(images.get('kawasakikinen')).toBe(raceBanner(1107));
  expect(normalizeRaceName('M.C. Nambu Hai')).toBe('mcnambuhai');
  for (const [factorId, scenarioId] of [
    [300010, 1],
    [300020, 2],
    [300030, 4]
  ]) {
    expect(factorImage(factorId!)).toBe(
      scenarios.find((scenario) => scenario.id === scenarioId)!.image
    );
  }

  expect(factorImage(200010)).toBe(skillIcon('utx_ico_skill_10011'));
  expect(factorImage(-1)).toBeUndefined();

  // Only type 3 skill sparks resolve skills; races, scenarios, stats, and aptitudes stay empty.
  for (const factor of factorOptions().filter((entry) => entry.type !== 3)) {
    expect(factorSkills(Number(factor.id)), factor.text).toEqual([]);
  }
});
