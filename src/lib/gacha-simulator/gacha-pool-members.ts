import type { GachaKind, GachaRarity } from './gacha-draw';

/**
 * Every card a scout can draw, by rarity. The order of a rarity carries its odds: the cards
 * without a rate of their own split the rest of the rarity's rate evenly, and the first of them
 * take the millionths that leaves over.
 */
export type GachaPoolMembers = Readonly<Record<GachaRarity, readonly number[]>>;

/** The published pools of each card type, by gacha id. */
export type GachaPoolMemberIndex = Readonly<
  Record<GachaKind, ReadonlyMap<number, GachaPoolMembers>>
>;

export const NO_POOL_MEMBERS: GachaPoolMemberIndex = {
  character: new Map(),
  support: new Map()
};

const EMPTY_POOL: GachaPoolMembers = { 1: [], 2: [], 3: [] };

/**
 * Reads the planner's `planner_gacha_pools.json`. Each card type is a chain of scouts in banner
 * order: a scout gives a rarity's whole list as `members`, or what differs from the scout before
 * it as `removed` and `added`, where added cards join the end of the list.
 */
export function decodeGachaPoolMembers(resource: unknown): GachaPoolMemberIndex {
  const chains = isRecord(resource) ? resource : {};

  return {
    character: decodeChain(chains.character),
    support: decodeChain(chains.support)
  };
}

function decodeChain(chain: unknown): Map<number, GachaPoolMembers> {
  const pools = new Map<number, GachaPoolMembers>();
  if (!Array.isArray(chain)) return pools;

  let members = EMPTY_POOL;
  for (const scout of chain) {
    // Every later scout builds on this one, so the chain ends where it cannot be read.
    if (!isRecord(scout)) break;

    const gachaId = scout.gacha_id;
    const changed = applyChanges(members, scout.changes);
    if (!isId(gachaId) || !changed) break;

    members = changed;
    pools.set(gachaId, members);
  }

  return pools;
}

/** A scout without changes draws from the same cards as the scout before it. */
function applyChanges(before: GachaPoolMembers, changes: unknown): GachaPoolMembers | undefined {
  if (changes === undefined) return before;
  if (!Array.isArray(changes)) return undefined;

  let members = before;
  for (const change of changes) {
    const changed = applyChange(members, change);
    if (!changed) return undefined;

    members = changed;
  }

  return members;
}

function applyChange(before: GachaPoolMembers, change: unknown): GachaPoolMembers | undefined {
  if (!isRecord(change) || !isRarity(change.rarity)) return undefined;

  if (change.members !== undefined) {
    const members = cardIds(change.members);
    return members ? { ...before, [change.rarity]: members } : undefined;
  }

  const removed = cardIds(change.removed ?? []);
  const added = cardIds(change.added ?? []);
  if (!removed || !added) return undefined;

  const leaving = new Set(removed);
  const kept = before[change.rarity].filter((cardId) => !leaving.has(cardId));
  return { ...before, [change.rarity]: [...kept, ...added] };
}

function cardIds(value: unknown): number[] | undefined {
  return Array.isArray(value) && value.every(isId) ? value : undefined;
}

function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isRarity(value: unknown): value is GachaRarity {
  return value === 1 || value === 2 || value === 3;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
