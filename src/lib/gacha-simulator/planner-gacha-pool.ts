import type { PlannerGachaEntry, PlannerPickupRate } from '@/lib/carat-planner/carat-planner';
import type { CharacterData } from '@/lib/game-data/characters';
import type { SupportCardData } from '@/lib/game-data/support-cards/support-cards';
import type {
  GachaKind,
  GachaPool,
  GachaPoolEntry,
  GachaPoolSource,
  GachaRarity
} from './gacha-draw';
import type { GachaPoolMembers } from './gacha-pool-members';

export interface GachaPoolCatalog {
  characters: readonly CharacterData[];
  supports: readonly SupportCardData[];
}

/** A card a pool can draw. */
export interface PoolCard {
  id: number;
  rarity: GachaRarity;
}

interface PlannerPoolInput {
  gacha: PlannerGachaEntry;
  kind: GachaKind;
  /** Every card of the pool. Where a rarity's rest does not split evenly, the first of its cards
   * take the millionths left over. */
  cards: readonly PoolCard[];
  source: GachaPoolSource;
}

interface ReleasedCardsInput {
  kind: GachaKind;
  /** The banner's date in JP, which the catalog's release dates are measured against. */
  jpReleaseDate: Date;
  catalog: GachaPoolCatalog;
  /** Top-rarity cards some scout has featured. A card handed out as a reward never is, and never
   * joins a pool; lower rarities carry no such record, so they count from their release. */
  scoutedTopRarity: ReadonlySet<number>;
}

const RARITIES = [1, 2, 3] as const;
const TOP_RARITY = 3;
const TOTAL_ODDS = 1_000_000;

/** The game's own card list for a scout, in the order that carries its odds. */
export function publishedPoolCards(members: GachaPoolMembers): PoolCard[] {
  return RARITIES.flatMap((rarity) => members[rarity].map((id): PoolCard => ({ id, rarity })));
}

/**
 * A guess for a scout without a published card list: every card JP had released by the banner's
 * date. It is close to the game's list but not it, since the catalog dates many early cards to
 * launch day and cannot tell an event reward from a scout card below the top rarity.
 */
export function releasedPoolCards({
  kind,
  jpReleaseDate,
  catalog,
  scoutedTopRarity
}: ReleasedCardsInput): PoolCard[] {
  if (Number.isNaN(jpReleaseDate.getTime())) throw new Error('The JP banner date is invalid.');

  return (kind === 'character' ? catalog.characters : catalog.supports)
    .flatMap((card): PoolCard[] => {
      const id = Number(card.id);
      const release = Date.parse(card.release_date ?? '');
      if (
        !Number.isSafeInteger(id) ||
        !Number.isFinite(release) ||
        release > jpReleaseDate.getTime() ||
        (card.rarity !== 1 && card.rarity !== 2 && card.rarity !== 3)
      )
        return [];

      const neverScouted = card.rarity === TOP_RARITY && !scoutedTopRarity.has(id);
      return neverScouted ? [] : [{ id, rarity: card.rarity }];
    })
    .sort((left, right) => left.id - right.id);
}

/** Builds a banner's pool from the planner's published rates and the pool's cards. The cards
 * without a rate of their own split the rest of their rarity evenly, as they do in the master data. */
export function createPlannerGachaPool({
  gacha,
  kind,
  cards,
  source
}: PlannerPoolInput): GachaPool {
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const featured = featuredRates(gacha).map((pickup) => ({
    cardId: pickup.pickup_id,
    rarity: cardById.get(pickup.pickup_id)?.rarity ?? pickupRarity(kind, pickup.pickup_id),
    odds: Math.round(pickup.rate * TOTAL_ODDS),
    featured: true
  }));
  const featuredIds = new Set(featured.map((entry) => entry.cardId));
  const entries: GachaPoolEntry[] = [];

  for (const rarity of RARITIES) {
    const rate = gacha.rarity_rates?.find((item) => item.rarity === rarity)?.rate;
    if (rate === undefined || !Number.isFinite(rate) || rate < 0 || rate > 1)
      throw new Error(`Gacha ${gacha.gacha_id} has no valid rarity-${rarity} rate.`);

    const rarityFeatured = featured.filter((entry) => entry.rarity === rarity);
    const featuredOdds = rarityFeatured.reduce((sum, entry) => sum + entry.odds, 0);
    const remaining = Math.round(rate * TOTAL_ODDS) - featuredOdds;
    if (remaining < 0) throw new Error(`Gacha ${gacha.gacha_id} has oversized pickup rates.`);

    const remainderPool = cards.filter(
      (card) => card.rarity === rarity && !featuredIds.has(card.id)
    );
    if (remaining > 0 && !remainderPool.length)
      throw new Error(`Gacha ${gacha.gacha_id} has no rarity-${rarity} remainder pool.`);

    entries.push(...distributeOdds(remainderPool, remaining), ...rarityFeatured);
  }

  return {
    id: gacha.gacha_id,
    kind,
    cost: gacha.jewel_cost_per_pull ?? 150,
    guaranteedRarity: 2,
    source,
    entries
  };
}

function featuredRates(gacha: PlannerGachaEntry): PlannerPickupRate[] {
  const pickups = new Map<number, PlannerPickupRate>();
  for (const pickup of [...(gacha.featured_pickups ?? []), ...(gacha.pickups ?? [])]) {
    if (
      Number.isSafeInteger(pickup.pickup_id) &&
      pickup.pickup_id > 0 &&
      Number.isFinite(pickup.rate) &&
      pickup.rate > 0 &&
      pickup.rate <= 1 &&
      !pickups.has(pickup.pickup_id)
    )
      pickups.set(pickup.pickup_id, pickup);
  }

  return [...pickups.values()];
}

function pickupRarity(kind: GachaKind, cardId: number): GachaRarity {
  if (kind === 'character') return 3;
  const rarity = Math.trunc(cardId / 10_000);
  return rarity === 1 || rarity === 2 || rarity === 3 ? rarity : 3;
}

function distributeOdds(cards: readonly PoolCard[], total: number): GachaPoolEntry[] {
  if (!cards.length || total <= 0) return [];

  const base = Math.floor(total / cards.length);
  const extra = total - base * cards.length;
  return cards.map((card, index) => ({
    cardId: card.id,
    rarity: card.rarity,
    odds: base + (index < extra ? 1 : 0),
    featured: false
  }));
}
