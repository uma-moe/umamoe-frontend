import type { RaceScheduleYear } from '@/components/game/race-types';
import { factorMetadata } from '@/lib/game-data/factors/factors';
import { resolveFactorLabel } from '../career-plan-factors';
import type { RaceScheduleEntry } from '@/lib/game-data/racing/race-schedule-import';
import {
  normalizeRaceName,
  type OptimalRaceRecommendation,
  type RaceProgramEntry
} from '@/lib/game-data/racing/races';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { resolvePresetSkillMeta } from '../spark-presets';
import { deckSkillCarriers, skillChipRarity, type DraftDeckSlot } from './career-setup-state';
import type {
  PreCareerPinSlot,
  PreCareerPinState,
  SetupSkillListData,
  SetupParentData,
  SetupDeckData
} from './setup-library';
import type { LineageBranchSummary } from './setup-parent-lineage';
import { normalizeSkillSparkName } from './skill-sparks';

export interface SetupTargetCoverageItem {
  key: string;
  skillId: number | null;
  label: string;
  tier: 'core' | 'bonus' | 'spark';
  isGold: boolean;
  parentSlots: ('P1' | 'P2')[];
  deckCardIds: number[];
  /** The part of `deckCardIds` that gives the skill through card events, not training hints. */
  eventCardIds: number[];
}

export interface SetupTargetCoverageSummary {
  items: SetupTargetCoverageItem[];
  totalCount: number;
  coveredCount: number;
  deckCoveredCount: number;
  legacyCoveredCount: number;
  parentDataMissing: boolean;
  deckDataMissing: boolean;
  /** At least one deck card has no event data, so an unmatched target may still have a source. */
  eventDataMissing: boolean;
  uncoveredItems: SetupTargetCoverageItem[];
}

export interface ParentG1ScheduleSummary {
  annotatedYears: RaceScheduleYear[];
  totalCount: number;
  coveredCount: number;
  coveredAffinity: number;
  maxAffinity: number;
  missingRecommendations: OptimalRaceRecommendation[];
}

function parentSparks(slot: PreCareerPinSlot | null) {
  const ids = new Set(slot?.ancestorWhiteFactorIds);
  const names = new Set<string>();
  let incomplete = slot !== null && slot.ancestorWhiteFactorIds === undefined;

  for (const id of ids) {
    const factor = factorMetadata(id);
    if (!factor) incomplete = true;
    if (factor?.type === 3) names.add(normalizeSkillSparkName(factor.text));
  }

  return { ids, names, incomplete };
}

export function collectBranchWhiteFactorIds(branch: LineageBranchSummary | null): number[] {
  if (!branch) return [];
  return [...branch.whiteByFactor.keys()];
}

function deckCarriersByName(
  carriers: ReadonlyMap<number, number[]>,
  skillCatalog: ReadonlyMap<number, SkillData> | null
) {
  const byName = new Map<string, number[]>();
  for (const [skillId, cardIds] of carriers) {
    const skillName = skillCatalog?.get(skillId)?.name;
    if (!skillName) continue;

    const key = normalizeSkillSparkName(skillName);
    byName.set(key, [...new Set([...(byName.get(key) ?? []), ...cardIds])]);
  }

  return byName;
}

export function planSkillSources(plan: {
  skills?: SetupSkillListData | null;
  parents?: SetupParentData | null;
  deck?: SetupDeckData | null;
  pins: PreCareerPinState;
  hints: ReadonlyMap<number, number[]> | null;
  events: ReadonlyMap<number, number[]> | null;
  catalog: ReadonlyMap<number, SkillData> | null;
}) {
  return computeSetupTargetCoverage({
    coreSkillIds: plan.skills?.core ?? [],
    bonusSkillIds: plan.skills?.bonus ?? [],
    whiteFactorIds: plan.parents?.white ?? [],
    deckSlots: plan.deck?.slots ?? [],
    slot1: plan.pins.slot1,
    slot2: plan.pins.slot2,
    skillCatalog: plan.catalog,
    supportCardHintSkills: plan.hints,
    supportCardEventSkills: plan.events
  });
}

export function computeSetupTargetCoverage(params: {
  coreSkillIds: readonly number[];
  bonusSkillIds: readonly number[];
  whiteFactorIds: readonly number[];
  slot1: PreCareerPinSlot | null;
  slot2: PreCareerPinSlot | null;
  deckSlots: readonly DraftDeckSlot[];
  supportCardHintSkills: ReadonlyMap<number, number[]> | null;
  supportCardEventSkills?: ReadonlyMap<number, number[]> | null;
  skillCatalog: ReadonlyMap<number, SkillData> | null;
}): SetupTargetCoverageSummary {
  const {
    coreSkillIds,
    bonusSkillIds,
    whiteFactorIds,
    slot1,
    slot2,
    deckSlots,
    supportCardHintSkills,
    supportCardEventSkills = null,
    skillCatalog
  } = params;

  const hintCarriers = deckSkillCarriers(deckSlots, supportCardHintSkills);
  const hintCarriersByName = deckCarriersByName(hintCarriers, skillCatalog);
  const eventCarriers = deckSkillCarriers(deckSlots, supportCardEventSkills);
  const eventCarriersByName = deckCarriersByName(eventCarriers, skillCatalog);

  const first = parentSparks(slot1);
  const second = parentSparks(slot2);
  const parentDataMissing = first.incomplete || second.incomplete;
  const deckDataMissing =
    !supportCardHintSkills?.size && deckSlots.some((slot) => slot.supportCardId !== null);
  const eventDataMissing = deckSlots.some(
    ({ supportCardId }) => supportCardId !== null && !supportCardEventSkills?.has(supportCardId)
  );
  const items: SetupTargetCoverageItem[] = [];
  const seenKeys = new Set<string>();

  function addTarget(id: number, tier: SetupTargetCoverageItem['tier']) {
    const spark = tier === 'spark';
    const label = spark
      ? resolveFactorLabel(id, skillCatalog)
      : resolvePresetSkillMeta(id, skillCatalog ?? undefined).name;
    const norm = normalizeSkillSparkName(label);
    if (seenKeys.has(norm)) return;

    seenKeys.add(norm);
    const parentSlots: SetupTargetCoverageItem['parentSlots'] = [];
    if (first.names.has(norm) || (spark && first.ids.has(id))) parentSlots.push('P1');
    if (second.names.has(norm) || (spark && second.ids.has(id))) parentSlots.push('P2');

    const directHints = spark ? undefined : hintCarriers.get(id);
    const hintCardIds = hintCarriersByName.get(norm) ?? directHints ?? [];
    const directEvents = spark ? undefined : eventCarriers.get(id);
    const eventCardIds = (eventCarriersByName.get(norm) ?? directEvents ?? []).filter(
      (cardId) => !hintCardIds.includes(cardId)
    );
    items.push({
      key: spark ? `factor:${id}` : `skill:${id}`,
      skillId: spark ? null : id,
      label,
      tier,
      isGold: !spark && skillChipRarity(skillCatalog?.get(id)) === 'gold',
      parentSlots,
      deckCardIds: [...hintCardIds, ...eventCardIds],
      eventCardIds
    });
  }

  for (const id of coreSkillIds) addTarget(id, 'core');
  for (const id of bonusSkillIds) addTarget(id, 'bonus');
  // Race and scenario whites are spark targets, but they cannot give skill hints.
  for (const id of whiteFactorIds) {
    if (factorMetadata(id)?.type === 3) addTarget(id, 'spark');
  }

  const deckCoveredCount = items.filter((item) => item.deckCardIds.length > 0).length;
  const legacyCoveredCount = items.filter((item) => item.parentSlots.length > 0).length;
  const unmatched = items.filter((item) => !item.deckCardIds.length && !item.parentSlots.length);
  const uncoveredItems = parentDataMissing || deckDataMissing ? [] : unmatched;

  return {
    items,
    totalCount: items.length,
    coveredCount: items.length - unmatched.length,
    deckCoveredCount,
    legacyCoveredCount,
    parentDataMissing,
    deckDataMissing,
    eventDataMissing,
    uncoveredItems
  };
}

export function annotateScheduleWithParentG1s(params: {
  scheduleYears: RaceScheduleYear[];
  recommendations: readonly OptimalRaceRecommendation[];
  entries: readonly RaceScheduleEntry[];
  goalRaces: readonly { name: string }[];
  programs: ReadonlyMap<number, RaceProgramEntry> | null;
}): ParentG1ScheduleSummary {
  const { scheduleYears, recommendations, entries, goalRaces, programs } = params;
  if (recommendations.length === 0) {
    return {
      annotatedYears: scheduleYears,
      totalCount: 0,
      coveredCount: 0,
      coveredAffinity: 0,
      maxAffinity: 0,
      missingRecommendations: []
    };
  }

  const gainByInstanceId = new Map<string, 3 | 6>();
  const gainByNormName = new Map<string, 3 | 6>();
  for (const rec of recommendations) {
    gainByInstanceId.set(String(rec.raceInstanceId), rec.affinityGain);
    gainByNormName.set(normalizeRaceName(rec.name), rec.affinityGain);
    if (rec.shortName) gainByNormName.set(normalizeRaceName(rec.shortName), rec.affinityGain);
  }

  const annotatedYears: RaceScheduleYear[] = scheduleYears.map((year) => ({
    ...year,
    slots: year.slots.map((slot) => ({
      ...slot,
      races: slot.races.map((race) => {
        const gain =
          gainByInstanceId.get(race.id) ??
          gainByNormName.get(normalizeRaceName(race.name)) ??
          (race.shortName ? gainByNormName.get(normalizeRaceName(race.shortName)) : undefined);
        return gain ? { ...race, affinityGain: gain } : race;
      })
    }))
  }));

  const coveredNames = new Set<string>();
  const coveredInstanceIds = new Set<number>();
  for (const goal of goalRaces) {
    coveredNames.add(normalizeRaceName(goal.name));
  }
  for (const entry of entries) {
    coveredNames.add(normalizeRaceName(entry.name));
    const prog = programs?.get(entry.program_id);
    if (prog) {
      coveredNames.add(normalizeRaceName(prog.name));
      if (prog.shortName) coveredNames.add(normalizeRaceName(prog.shortName));
      const parsedId = Number(prog.id);
      if (Number.isFinite(parsedId) && parsedId > 0) coveredInstanceIds.add(parsedId);
    }
  }

  let coveredCount = 0;
  let coveredAffinity = 0;
  let maxAffinity = 0;
  const missingRecommendations: OptimalRaceRecommendation[] = [];

  for (const rec of recommendations) {
    maxAffinity += rec.affinityGain;
    const isCovered =
      coveredInstanceIds.has(rec.raceInstanceId) ||
      coveredNames.has(normalizeRaceName(rec.name)) ||
      (rec.shortName ? coveredNames.has(normalizeRaceName(rec.shortName)) : false);
    if (isCovered) {
      coveredCount += 1;
      coveredAffinity += rec.affinityGain;
    } else {
      missingRecommendations.push(rec);
    }
  }

  return {
    annotatedYears,
    totalCount: recommendations.length,
    coveredCount,
    coveredAffinity,
    maxAffinity,
    missingRecommendations
  };
}
