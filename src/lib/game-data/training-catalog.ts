import { resourceCache } from '@/services/resources/resource-cache';
import type { RegionData, Specialty } from './support-cards/specialty';

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function list(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(integer);
}

function specialty(value: unknown): value is Specialty {
  if (!object(value) || !integer(value.facility) || !integer(value.rarity)) return false;
  if (value.facility < -1 || value.facility > 4 || value.rarity < 1 || value.rarity > 3)
    return false;
  if (typeof value.unsupported !== 'boolean' || !Array.isArray(value.anchors)) return false;
  if (!value.anchors.every((pair: unknown) => list(pair) && pair.length === 2)) return false;

  const unique = value.unique;
  if (unique === null) return true;

  return (
    object(unique) && integer(unique.level) && integer(unique.bond) && integer(unique.priority)
  );
}

function region(value: unknown): RegionData {
  if (!object(value) || !object(value.cards)) throw new Error('Missing support metadata');
  const thresholds = value.thresholds;
  if (!Array.isArray(thresholds) || thresholds.length !== 3 || !thresholds.every(list)) {
    throw new Error('Invalid support levels');
  }

  const cards = new Map<number, Specialty>();
  for (const [key, card] of Object.entries(value.cards)) {
    if (!integer(Number(key)) || !specialty(card)) throw new Error('Invalid support specialty');

    cards.set(Number(key), card);
  }

  return { cards, thresholds };
}

export function readTrainingCatalog(value: unknown) {
  if (!object(value) || !object(value.conditions) || !Array.isArray(value.goals)) {
    throw new Error('Missing training catalog');
  }

  const conditions = new Map<number, string>();
  for (const [id, name] of Object.entries(value.conditions)) {
    if (!integer(Number(id)) || typeof name !== 'string')
      throw new Error('Invalid training condition');

    conditions.set(Number(id), name);
  }

  const goals = new Map<number, Map<number, string>>();
  for (const item of value.goals) {
    if (
      !object(item) ||
      !integer(item.trainee) ||
      !integer(item.turn) ||
      typeof item.name !== 'string'
    ) {
      throw new Error('Invalid career goal');
    }

    const schedule = goals.get(item.trainee) ?? new Map<number, string>();
    if (!schedule.has(item.turn)) schedule.set(item.turn, item.name);
    goals.set(item.trainee, schedule);
  }

  return {
    global: region(value.global),
    jp: value.jp == null ? undefined : region(value.jp),
    goals,
    conditions
  };
}

export type TrainingCatalog = ReturnType<typeof readTrainingCatalog>;

export function loadTrainingCatalog() {
  return resourceCache.load('training_catalog', false, readTrainingCatalog);
}
