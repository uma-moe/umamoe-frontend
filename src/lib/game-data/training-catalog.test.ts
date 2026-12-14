import { expect, it } from 'vitest';
import fixture from '../../../tests/fixtures/resources/training_catalog.json';
import { readTrainingCatalog } from './training-catalog';

it('loads named career goals and conditions independently of the JP master', () => {
  const data = readTrainingCatalog({ ...fixture, jp: null });

  expect(data.jp).toBeUndefined();
  expect(data.global.cards.get(30028)?.facility).toBe(0);
  expect(data.goals.get(1001)?.get(34)).toBe('Tokyo Yushun (Japanese Derby)');
  expect(data.conditions.get(102)).toContain('Pure Passion');
});

it('rejects invalid specialty anchors before using them for placement odds', () => {
  const card = { ...fixture.global.cards['30028'], anchors: [[40]] };
  const global = { ...fixture.global, cards: { 30028: card } };

  expect(() => readTrainingCatalog({ ...fixture, global })).toThrow('specialty');
});
