import type { PlannerGachaEntry } from '@/lib/carat-planner/carat-planner';
import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
import {
  loadSupportCards,
  type SupportCardData
} from '@/lib/game-data/support-cards/support-cards';
import type { GachaKind, GachaPool, GachaPoolSource } from '@/lib/gacha-simulator/gacha-draw';
import {
  decodeGachaPoolMembers,
  NO_POOL_MEMBERS,
  type GachaPoolMemberIndex
} from '@/lib/gacha-simulator/gacha-pool-members';
import {
  createPlannerGachaPool,
  publishedPoolCards,
  releasedPoolCards,
  type GachaPoolCatalog,
  type PoolCard
} from '@/lib/gacha-simulator/planner-gacha-pool';
import { plannerResourceRepository } from '@/pages/carat-planner/planner-resource-repository';
import { timelineRepository, type TimelineRecord } from '@/pages/timeline/timeline-repository';
import { loadJpGachaCatalog } from './jp-gacha-catalog';

const STANDARD_SCOUT = 3;

export interface GachaBanner {
  event: TimelineRecord;
  pool: GachaPool;
  /** Whether the pool's cards are the game's own list or a guess from JP's release dates. */
  cardList: 'game' | 'release-dates';
}

export interface GachaSimulatorData {
  banners: GachaBanner[];
  characters: ReadonlyMap<number, CharacterData>;
  supports: ReadonlyMap<number, SupportCardData>;
  warning?: string;
}

interface ScoutBanner {
  event: TimelineRecord;
  kind: GachaKind;
}

/** What the release-date guess reads, for a scout without a published card list. */
interface ReleasedCardSources {
  catalog: GachaPoolCatalog;
  scoutedTopRarity: ReadonlySet<number>;
}

let pendingData: Promise<GachaSimulatorData> | undefined;

/** One read shared by the hover preload and the page. A failed read is dropped, so a retry reads again. */
export function loadGachaSimulatorData(): Promise<GachaSimulatorData> {
  pendingData ??= readGachaSimulatorData().catch((error: unknown) => {
    pendingData = undefined;
    throw error;
  });

  return pendingData;
}

/**
 * Reads the banners the way the Carat Planner does: the timeline names them, and the planner's
 * files carry each one's rates and every card of its pool, taken from the Global, preliminary and
 * JP game data when those files are built. A scout the files list no cards for gets every card JP
 * had released by its date instead, and says so in `cardList`.
 */
async function readGachaSimulatorData(): Promise<GachaSimulatorData> {
  const [timeline, globalCharacters, globalSupportCards, core] = await Promise.all([
    timelineRepository.load(),
    loadCharacters(),
    loadSupportCards(),
    plannerResourceRepository.core()
  ]);
  const scouts = timeline.events.flatMap(scoutBanner);
  const [gachas, jpCatalog, poolMembers] = await Promise.all([
    plannerResourceRepository.gachasFor(
      scouts.map(({ event }) => event),
      core
    ),
    loadJpGachaCatalog(timeline.catalog.characters, globalSupportCards),
    loadPoolMembers()
  ]);

  const gachaByEvent = new Map(gachas.map((gacha) => [gacha.event_id, gacha]));
  const releasedCardSources: ReleasedCardSources = {
    catalog: {
      characters: [...jpCatalog.characters.values()],
      supports: [...jpCatalog.supports.values()]
    },
    scoutedTopRarity: topRarityPickups(gachas)
  };

  const banners = scouts
    .flatMap(({ event, kind }): GachaBanner[] => {
      const gacha = gachaByEvent.get(event.id);
      if (!gacha) return [];

      const members = poolMembers[kind].get(gacha.gacha_id);
      try {
        const cards = members
          ? publishedPoolCards(members)
          : releasedCards(event, kind, releasedCardSources);
        const pool = createPlannerGachaPool({ gacha, kind, cards, source: poolSource(gacha) });
        return [{ event, pool, cardList: members ? 'game' : 'release-dates' }];
      } catch {
        // Select scouts and incomplete rates stay out rather than drawing from wrong odds.
        return [];
      }
    })
    .sort((left, right) => right.event.date.getTime() - left.event.date.getTime());

  if (!banners.length) throw new Error('No character or support banners are available.');

  const leftOut = scouts.length - banners.length;
  const globalSupports = globalSupportCards.map((card): [number, SupportCardData] => [
    Number(card.id),
    card
  ]);

  return {
    banners,
    // JP's catalog reads in English and also names the cards Global has not released yet.
    characters: new Map([...globalCharacters, ...jpCatalog.characters]),
    supports: new Map([...globalSupports, ...jpCatalog.supports]),
    warning: leftOut ? `${leftOut} banners without reliable rates are left out.` : undefined
  };
}

/** A standard character or support scout. */
function scoutBanner(event: TimelineRecord): ScoutBanner[] {
  const kind = bannerKind(event);
  const isStandardScout = event.gachaType === STANDARD_SCOUT && event.gachaId !== undefined;
  if (!kind || !isStandardScout) return [];

  return [{ event, kind }];
}

/**
 * The card lists arrived in a later resource set than the rates. Without them, or when they
 * cannot be read, every pool falls back to the release-date guess.
 */
async function loadPoolMembers(): Promise<GachaPoolMemberIndex> {
  try {
    return decodeGachaPoolMembers(await plannerResourceRepository.gachaPools());
  } catch {
    return NO_POOL_MEMBERS;
  }
}

/** The guess needs the banner's place in JP's release history, which a Global-only scout lacks. */
function releasedCards(
  event: TimelineRecord,
  kind: GachaKind,
  { catalog, scoutedTopRarity }: ReleasedCardSources
): PoolCard[] {
  if (!event.jpReleaseDate) throw new Error('The banner has no JP release date.');

  return releasedPoolCards({
    kind,
    jpReleaseDate: event.jpReleaseDate,
    catalog,
    scoutedTopRarity
  });
}

function bannerKind(event: TimelineRecord): GachaKind | undefined {
  if (event.eventType === 'character_banner') return 'character';
  if (event.eventType === 'support_card_banner') return 'support';
  return undefined;
}

/** Every top-rarity card a scout has featured, which is every top-rarity card a pool can hold.
 * A planner entry's `pickups` are its top-rarity rate-ups only. */
function topRarityPickups(gachas: readonly PlannerGachaEntry[]): Set<number> {
  const pickupIds = new Set<number>();
  for (const gacha of gachas) {
    for (const pickup of gacha.pickups ?? []) pickupIds.add(pickup.pickup_id);
  }

  return pickupIds;
}

function poolSource(gacha: PlannerGachaEntry): GachaPoolSource {
  if (gacha.provenance === 'global_master') return 'live';
  if (gacha.provenance === 'global_early_master') return 'preliminary';
  return 'estimated';
}
