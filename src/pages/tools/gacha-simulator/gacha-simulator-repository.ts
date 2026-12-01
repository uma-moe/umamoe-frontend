import type { PlannerGachaEntry } from '@/lib/carat-planner/carat-planner';
import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
import {
  loadSupportCards,
  type SupportCardData
} from '@/lib/game-data/support-cards/support-cards';
import type { GachaKind, GachaPool, GachaPoolSource } from '@/lib/gacha-simulator/gacha-draw';
import { createPlannerGachaPool } from '@/lib/gacha-simulator/planner-gacha-pool';
import { plannerResourceRepository } from '@/pages/carat-planner/planner-resource-repository';
import { timelineRepository, type TimelineRecord } from '@/pages/timeline/timeline-repository';
import { MasterDataSession } from '@/pages/tools/master-data/master-data-session.svelte';
import type { ExactGachaPools } from './exact-gacha-pools';
import { parseGachaPools } from './gacha-pool-parser';
import { loadJpGachaCatalog } from './jp-gacha-catalog';

const STANDARD_SCOUT = 3;
const POOL_QUERY = `
  SELECT data.id, data.card_type, data.cost_single, data.draw_guarantee_rarity,
         available.card_id, available.rarity, available.odds, available.is_pickup
  FROM gacha_data AS data
  JOIN gacha_available AS available ON available.gacha_id = data.id
  WHERE data.type = 3 AND data.card_type IN (1, 2)
  ORDER BY data.id, available.card_id
`;

export interface GachaBanner {
  event: TimelineRecord;
  pool: GachaPool;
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
  jpReleaseDate: Date;
}

let pendingData: Promise<GachaSimulatorData> | undefined;
let pendingExactPools: Promise<ExactGachaPools> | undefined;

/** One read shared by the hover preload and the page. A failed read is dropped, so a retry reads again. */
export function loadGachaSimulatorData(): Promise<GachaSimulatorData> {
  pendingData ??= readGachaSimulatorData().catch((error: unknown) => {
    pendingData = undefined;
    throw error;
  });

  return pendingData;
}

/**
 * The game's own card list for every Global pool, read from the game database. The planner pools
 * already carry the same rates, so the page shows those first and reads this once it is usable.
 */
export function loadExactGachaPools(): Promise<ExactGachaPools> {
  pendingExactPools ??= readExactGachaPools().catch((error: unknown) => {
    pendingExactPools = undefined;
    throw error;
  });

  return pendingExactPools;
}

/**
 * Reads the banners the way the Carat Planner does: the timeline names them and the planner's gacha
 * files carry each one's rates, taken from the Global, preliminary and JP game data when those files
 * are built. The rest of a pool is every card JP had released by the banner's date, which is close
 * to the game's list but not it: the catalog dates many early cards to launch day and cannot tell an
 * event reward from a scout card below the top rarity. `loadExactGachaPools` settles that.
 */
async function readGachaSimulatorData(): Promise<GachaSimulatorData> {
  const [timeline, globalCharacters, globalSupportCards, core] = await Promise.all([
    timelineRepository.load(),
    loadCharacters(),
    loadSupportCards(),
    plannerResourceRepository.core()
  ]);
  const scouts = timeline.events.flatMap(scoutBanner);
  const [gachas, jpCatalog] = await Promise.all([
    plannerResourceRepository.gachasFor(
      scouts.map(({ event }) => event),
      core
    ),
    loadJpGachaCatalog(timeline.catalog.characters, globalSupportCards)
  ]);

  const gachaByEvent = new Map(gachas.map((gacha) => [gacha.event_id, gacha]));
  const scoutedTopRarity = topRarityPickups(gachas);
  const poolCatalog = {
    characters: [...jpCatalog.characters.values()],
    supports: [...jpCatalog.supports.values()]
  };

  const banners = scouts
    .flatMap(({ event, kind, jpReleaseDate }): GachaBanner[] => {
      const gacha = gachaByEvent.get(event.id);
      if (!gacha) return [];

      try {
        const pool = createPlannerGachaPool({
          gacha,
          kind,
          jpReleaseDate,
          catalog: poolCatalog,
          scoutedTopRarity,
          source: poolSource(gacha)
        });
        return [{ event, pool }];
      } catch {
        // Collection banners and incomplete rates stay out rather than drawing from wrong odds.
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

/** A standard character or support scout the timeline can place in JP's release history. */
function scoutBanner(event: TimelineRecord): ScoutBanner[] {
  const kind = bannerKind(event);
  const isStandardScout = event.gachaType === STANDARD_SCOUT && event.gachaId !== undefined;
  if (!kind || !isStandardScout || !event.jpReleaseDate) return [];

  return [{ event, kind, jpReleaseDate: event.jpReleaseDate }];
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

async function readExactGachaPools(): Promise<ExactGachaPools> {
  const session = new MasterDataSession();
  try {
    if (!(await session.openPublished()))
      throw new Error(session.loadError || 'The game database could not be opened.');

    const live = await readPools(session, 'live');
    let preliminary = new Map<number, GachaPool>();
    try {
      if (await session.openPreliminary()) preliminary = await readPools(session, 'preliminary');
    } catch {
      // A preliminary banner keeps the planner's pool.
    }

    return { live, preliminary };
  } finally {
    session.destroy();
  }
}

async function readPools(
  session: MasterDataSession,
  source: GachaPoolSource
): Promise<Map<number, GachaPool>> {
  await session.run(POOL_QUERY);
  if (session.queryError) throw new Error(session.queryError);

  const result = session.result;
  if (!result) throw new Error('The game database returned no gacha pools.');
  if (result.truncated) throw new Error('The gacha pool response was too large to read safely.');

  return parseGachaPools(result.values, source);
}
