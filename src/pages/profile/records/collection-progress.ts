import { fields, percent } from './records-data';

export type OwnershipFilter = 'owned' | 'missing' | 'all';
export type PopulationKind = 'mission' | 'title' | 'trophy' | 'trainee' | 'support';
export type Population =
  | { status: 'loading' | 'unavailable' | 'small' }
  | { status: 'ready'; trainers: number; owners: Map<number, number> };

export function readPopulation(value: unknown): Population {
  if (!fields(value) || !fields(value.owners)) throw new Error('Invalid population.');
  const trainers = value.trainers;
  if (trainers === null) return { status: 'small' };
  if (typeof trainers !== 'number' || !Number.isSafeInteger(trainers) || trainers <= 0)
    throw new Error('Invalid trainer count.');

  const owners = new Map<number, number>();
  for (const [key, count] of Object.entries(value.owners)) {
    const id = Number(key);
    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      typeof count !== 'number' ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      count > trainers
    )
      throw new Error('Invalid ownership count.');
    owners.set(id, count);
  }

  return { status: 'ready', trainers, owners };
}

export function ownerRate(population: Population, id: number) {
  if (population.status !== 'ready') return null;
  const count = population.owners.get(id) ?? 0;
  const rate = percent(count, population.trainers);
  return {
    count: count.toLocaleString('en-US'),
    rate: count > 0 && rate === '0%' ? '<0.1%' : rate,
    label:
      count.toLocaleString('en-US') +
      ' of ' +
      population.trainers.toLocaleString('en-US') +
      ' trainers'
  };
}

export function collectionProgress<T extends { id: number }>(
  owned: T[],
  catalog: Iterable<number>,
  createMissing: (id: number) => T
) {
  const ownedById = new Map(owned.map((item) => [item.id, item]));
  const missing = new Set(catalog);
  for (const id of ownedById.keys()) missing.delete(id);

  return {
    owned: ownedById.size,
    total: ownedById.size + missing.size,
    items(filter: OwnershipFilter) {
      if (filter === 'owned') return [...ownedById.values()];
      const gaps = Array.from(missing, createMissing);
      return filter === 'missing' ? gaps : [...ownedById.values(), ...gaps];
    },
    has: (id: number) => ownedById.has(id)
  };
}
