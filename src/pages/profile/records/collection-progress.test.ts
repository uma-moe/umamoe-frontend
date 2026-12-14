import { expect, it } from 'vitest';
import { collectionProgress, ownerRate, readPopulation } from './collection-progress';

it('keeps new synced IDs, counts each ID once and separates missing items', () => {
  const result = collectionProgress([{ id: 1 }, { id: 1 }, { id: 4 }], [1, 2, 2, 3], (id) => ({
    id
  }));
  expect(result.owned).toBe(2);
  expect(result.total).toBe(4);
  expect(result.items('missing')).toEqual([{ id: 2 }, { id: 3 }]);
  expect(result.items('all')).toHaveLength(4);
});

it('distinguishes hidden rates, zero ownership and rare items', () => {
  const empty = readPopulation({ trainers: null, owners: {} });
  const ready = readPopulation({ trainers: 12542, owners: { '1': 1 } });
  expect(ownerRate(empty, 1)).toBeNull();
  expect(ownerRate(ready, 2)?.rate).toEqual('0%');
  expect(ownerRate(ready, 1)?.rate).toEqual('<0.1%');
  expect(() => readPopulation({ trainers: 20, owners: { '1': 21 } })).toThrow();
});
