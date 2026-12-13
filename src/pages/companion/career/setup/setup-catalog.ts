import { fetchJsonResource } from '@/services/resources/json-response';
import type { GameRegion } from '../../companion-live-state';
import {
  loadLocalMasterCatalog,
  type LocalMasterCatalogData,
  type MasterSupportEffectRow,
  type MasterSupportUniqueEffect
} from '../local-master';

type SupportCatalog = Pick<
  LocalMasterCatalogData,
  'supportCardHintSkills' | 'supportCardEffects' | 'supportCardLevels'
>;

export interface SetupCatalog {
  local: LocalMasterCatalogData | null;
  supports: SupportCatalog | null;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function integers(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(integer);
}

function validHints(value: unknown): value is number[] {
  return integers(value) && value.every((id) => id > 0);
}

function effect(value: unknown): value is MasterSupportEffectRow {
  return (
    record(value) &&
    integer(value.effectType) &&
    integers(value.values) &&
    value.values.length === 11
  );
}

function uniqueEffect(value: unknown): value is MasterSupportUniqueEffect | null {
  if (value === null) return true;
  if (!record(value)) return false;

  return [value.lv, value.type0, value.value0, value.type1, value.value1].every(integer);
}

export function parseSupportCatalog(data: unknown): SupportCatalog {
  if (!record(data) || !Array.isArray(data.cards) || !Array.isArray(data.levels)) {
    throw new Error('Invalid career support catalog.');
  }

  if (!data.cards.length || data.levels.length !== 3) {
    throw new Error('Incomplete career support catalog.');
  }

  const supportCardEffects: SupportCatalog['supportCardEffects'] = new Map();
  const supportCardHintSkills = new Map<number, number[]>();
  const supportCardLevels = new Map<number, number[]>();
  for (const card of data.cards) {
    if (!record(card) || !integer(card.id) || !integer(card.rarity) || !validHints(card.hints)) {
      throw new Error('Invalid support card or hints.');
    }

    if (
      !Array.isArray(card.effects) ||
      !card.effects.every(effect) ||
      !uniqueEffect(card.uniqueEffect)
    ) {
      throw new Error('Invalid support card bonuses.');
    }

    if (card.hints.length) supportCardHintSkills.set(card.id, card.hints);
    supportCardEffects.set(card.id, {
      supportCardId: card.id,
      rarity: card.rarity,
      effects: card.effects,
      uniqueEffect: card.uniqueEffect
    });
  }

  for (const [index, levels] of data.levels.entries()) {
    if (!integers(levels) || !levels.length) throw new Error('Invalid support card levels.');
    supportCardLevels.set(index + 1, levels);
  }

  return { supportCardHintSkills, supportCardEffects, supportCardLevels };
}

const bundledCatalogs = new Map<GameRegion, Promise<SupportCatalog>>();

function loadBundledSupports(region: GameRegion) {
  const cached = bundledCatalogs.get(region);
  if (cached) return cached;

  const request = fetchJsonResource<unknown>(`/game-data/career-supports-${region}.json.gz`)
    .then(parseSupportCatalog)
    .catch((error: unknown) => {
      bundledCatalogs.delete(region);
      throw error;
    });
  bundledCatalogs.set(region, request);
  return request;
}

export async function loadSetupCatalog(origin: string, region: GameRegion): Promise<SetupCatalog> {
  const local = origin ? await loadLocalMasterCatalog(origin, region) : null;
  if (
    local?.supportCardHintSkills.size &&
    local.supportCardEffects.size &&
    local.supportCardLevels.size
  ) {
    return { local, supports: local };
  }

  // The web card index supplies names and artwork, but no training effects or hint lists.
  try {
    const bundled = await loadBundledSupports(region);
    return {
      local,
      supports: {
        supportCardHintSkills: local?.supportCardHintSkills.size
          ? local.supportCardHintSkills
          : bundled.supportCardHintSkills,
        supportCardEffects: local?.supportCardEffects.size
          ? local.supportCardEffects
          : bundled.supportCardEffects,
        supportCardLevels: local?.supportCardLevels.size
          ? local.supportCardLevels
          : bundled.supportCardLevels
      }
    };
  } catch {
    // The setup can still be edited with unknown coverage when both sources are unavailable.
    return { local, supports: local };
  }
}
