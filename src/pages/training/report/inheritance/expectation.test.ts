import { afterEach, expect, it, vi } from 'vitest';
import { setupResourceFixtures } from '../../../../../tests/fixtures/resource-setup';
import { veteranAffinityRepository } from '@/lib/veterans/affinity/affinity-repository';
import { loadInheritanceExpectation } from './expectation';

setupResourceFixtures();

const chars = [1001, 1002, 1003, 1004, 1005];
const data = {
  chars,
  aff2: Array.from({ length: chars.length ** 2 }, (_, index) => index),
  aff3: Array.from({ length: chars.length ** 3 }, (_, index) => index)
};

const parents = [
  {
    position_id: 10,
    card_id: 100201,
    talent_level: 3,
    factor_id_array: [103, 1103, 10020101, 2000102]
  },
  { position_id: 20, card_id: 100301, factor_id_array: [103, 2000101] },
  { position_id: 11, card_id: 100401, factor_id_array: [1000103] },
  { position_id: 12, card_id: 100501, factor_id_array: [3000101] },
  { position_id: 21, card_id: 100401, factor_id_array: [2000103] },
  { position_id: 22, card_id: 100501, factor_id_array: [1101] }
];

afterEach(() => {
  vi.restoreAllMocks();
});

it('applies each source’s base affinity once and counts duplicate sparks on distinct ancestors', async () => {
  const load = vi.spyOn(veteranAffinityRepository, 'load').mockResolvedValue(data);

  const report = await loadInheritanceExpectation(parents.toReversed(), 100101);

  expect(load).toHaveBeenCalledOnce();
  expect(report?.basis).toBe('base');
  expect(report?.affinity).toBe(54);
  expect(report?.expectedPerRoll).toBeCloseTo(2.419);
  expect(report?.expectedPerRun).toBeCloseTo(4.838);
  expect(report?.sources).toHaveLength(10);

  const white = report?.sources.filter((source) => source.factorId === 200010);
  expect(white).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        positionId: 10,
        cardId: 100201,
        potentialLevel: 3,
        encodedId: 2000102,
        type: 3,
        name: 'Right-Handed ○',
        level: 2,
        affinity: 25
      }),
      expect.objectContaining({ positionId: 20, cardId: 100301, level: 1, affinity: 36 }),
      expect.objectContaining({ positionId: 21, cardId: 100401, level: 3, affinity: 13 })
    ])
  );
  expect(white?.find((source) => source.positionId === 10)?.probability).toBeCloseTo(0.075);
  expect(white?.find((source) => source.positionId === 21)?.probability).toBeCloseTo(0.1017);
});

it('does not request affinity for incomplete, duplicated or incompatible lineage positions', async () => {
  const load = vi.spyOn(veteranAffinityRepository, 'load').mockResolvedValue(data);
  const others = parents.slice(1);
  const duplicate = { position_id: 20, card_id: 100201, factor_id_array: [103] };
  const missing = { position_id: 10, card_id: 100201 };

  expect(await loadInheritanceExpectation(parents, null)).toBeNull();
  expect(await loadInheritanceExpectation(others, 100101)).toBeNull();
  expect(await loadInheritanceExpectation([duplicate, ...others], 100101)).toBeNull();
  expect(await loadInheritanceExpectation([missing, ...others], 100101)).toBeNull();
  expect(await loadInheritanceExpectation(parents, 100202)).toBeNull();
  expect(load).not.toHaveBeenCalled();
});

it('does not replace missing affinity data with zero', async () => {
  vi.spyOn(veteranAffinityRepository, 'load').mockResolvedValue(data);
  const unknown = { position_id: 10, card_id: 999901, factor_id_array: [101] };

  expect(await loadInheritanceExpectation(parents, 999901)).toBeNull();
  expect(await loadInheritanceExpectation([unknown, ...parents.slice(1)], 100101)).toBeNull();
});

it('omits the estimate if a factor is unknown, unsupported, duplicated or has an invalid level', async () => {
  vi.spyOn(veteranAffinityRepository, 'load').mockResolvedValue(data);

  for (const factors of [[999999991], [4000101], [101, 102], [104], [100], [], ['103']]) {
    const invalid = { position_id: 10, card_id: 100201, factor_id_array: factors };

    const report = await loadInheritanceExpectation([invalid, ...parents.slice(1)], 100101);

    expect(report).toBeNull();
  }
});

it('reports a failed affinity request so a later attempt can retry', async () => {
  vi.spyOn(veteranAffinityRepository, 'load')
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce(data);

  await expect(loadInheritanceExpectation(parents, 100101)).rejects.toThrow('Unavailable');
  const retry = await loadInheritanceExpectation(parents, 100101);

  expect(retry?.affinity).toBe(54);
});
