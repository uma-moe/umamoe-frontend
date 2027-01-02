import { skillIcon } from '@/lib/game-assets/art-links';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { generationChancePct } from '@/lib/lineage/loop/loop-guide-data';
import { normalizeLoopSkillName } from '@/lib/lineage/loop/loop-skills-data';
import type { LoopSkillRarity } from '@/lib/lineage/loop/loop-types';
import { offerPurchases } from '@/pages/simulator/setup/build/skill-offers';
import { careerPacketLineage, type LiveCareerPacketPayload } from '../companion-live-state';
import type { CareerSkillBadgeData, CareerSkillHintData } from './career-helper';
import { discountedSkillCost } from './career-planner';
import { sparkLineage, sparkSourceSkill, stripPlusSuffix } from './career-sparks';
import type { MasterFactorEntry } from './local-master';
import {
  PRESET_SKILL_META_BY_ID,
  PRESET_SKILL_META_BY_NAME,
  resolvePresetSkillMeta,
  type SparkSkillPreset
} from './spark-presets';

export type ParentBuyBucket = 'needed' | 'nice' | 'avoid' | 'other';
export type ParentBuyTier = LoopSkillRarity;

export interface ParentSkillBuyCandidate {
  skillId: number;
  sparkKey: string;
  name: string;
  icon?: string;
  tier: ParentBuyTier;
  tierLabel: '○' | '◎' | 'Gold';
  isPlusVariant: boolean;
  hintLevel: number;
  baseCost: number;
  spCost: number;
  totalCostWithPrereq: number;
  upgradesOwnedTier: ParentBuyTier | null;
  bucket: ParentBuyBucket;
  tierTag?: string;
  isKey?: boolean;
  lineageCount: number;
  baseChancePct: number;
  finalChancePct: number;
  ownedChancePct: number;
  marginalChancePct: number;
  gainPer100Sp: number;
  recommended: boolean;
  locked: boolean;
  skipped: boolean;
}

export interface ParentPresetTargetStatus {
  id: string;
  skillId: number;
  sparkKey: string;
  name: string;
  icon?: string;
  bucket: 'needed' | 'nice';
  tierTag?: string;
  isKey?: boolean;
  status: 'owned' | 'planned' | 'hinted' | 'missing';
  lineageCount: number;
  ownedTier: ParentBuyTier | null;
  plannedTier: ParentBuyTier | null;
  currentChancePct: number;
  plannedChancePct: number;
  bestHintSkillId: number | null;
  bestHintCost: number | null;
}

export interface ParentBuyPlanResult {
  budget: number;
  spentSp: number;
  remainingSp: number;
  pickedCount: number;
  candidates: ParentSkillBuyCandidate[];
  neededTargets: ParentPresetTargetStatus[];
  niceTargets: ParentPresetTargetStatus[];
  beforeExpectedNeeded: number;
  afterExpectedNeeded: number;
  beforeAnyNeededPct: number;
  afterAnyNeededPct: number;
  beforeExpectedWhites: number;
  afterExpectedWhites: number;
  ownedPresetNeededCount: number;
  plannedPresetNeededCount: number;
  totalPresetNeededCount: number;
}

export function normalizeSparkFamilyName(name: string): string {
  return normalizeLoopSkillName(
    stripPlusSuffix(name)
      .replace(/[○◎×]+$/u, '')
      .trim()
  );
}

export function classifySkillSparkTier(params: {
  skillId: number;
  name: string;
  rarity?: string | number;
  skillData?: SkillData;
}): { tier: ParentBuyTier; tierLabel: '○' | '◎' | 'Gold'; isPlusVariant: boolean } {
  const { skillId, name, rarity, skillData } = params;
  const trimmed = name.trim();
  const isPlusVariant = trimmed.endsWith('+');
  const isGold =
    rarity === 'gold' ||
    rarity === 'evolved' ||
    rarity === 2 ||
    rarity === 6 ||
    skillData?.rarity === 2 ||
    skillData?.rarity === 6 ||
    // Some plain white skills have IDs ending in 1 too, so guess only without catalog data.
    (!skillData &&
      skillId >= 200000 &&
      skillId < 300000 &&
      skillId % 10 === 1 &&
      !trimmed.endsWith('○') &&
      !trimmed.endsWith('◎') &&
      !PRESET_SKILL_META_BY_ID.has(skillId));
  if (isGold) {
    return { tier: 'gold', tierLabel: 'Gold', isPlusVariant };
  }
  if (trimmed.endsWith('◎')) {
    return { tier: 'double-circle', tierLabel: '◎', isPlusVariant };
  }
  return { tier: 'white', tierLabel: '○', isPlusVariant };
}

export function computeParentSparkChancePct(
  tier: ParentBuyTier,
  lineageCount: number,
  isPlusVariant = false
): number {
  const full = generationChancePct(tier, lineageCount);
  if (!isPlusVariant) return full;
  return Math.round((full / 2) * 10) / 10;
}

export function sparkKeyForSkill(
  skillId: number,
  name: string,
  skillsCatalog?: ReadonlyMap<number, SkillData>
): string {
  if (Number.isFinite(skillId) && skillId >= 200000 && skillId < 300000) {
    return `group:${Math.floor(skillId / 10)}`;
  }
  const cat = skillsCatalog?.get(skillId);
  const resolvedName = cat?.name || name;
  const norm = normalizeSparkFamilyName(resolvedName);
  if (norm && !norm.startsWith('skill ')) {
    return `name:${norm}`;
  }
  return `base:${Math.floor(skillId / 10)}`;
}

export function extractParentLineageCountsFromPacket(
  packet: LiveCareerPacketPayload | null | undefined,
  factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>,
  skillsCatalog?: ReadonlyMap<number, SkillData>
): Map<string, number> {
  return sparkLineage({
    members: careerPacketLineage(packet),
    catalog: factorsCatalog,
    skills: skillsCatalog,
    keyForSkill: (spark) => sparkKeyForSkill(Math.floor(spark.id / 10), spark.name, skillsCatalog)
  }).counts;
}

function defaultBaseCostForTier(tier: ParentBuyTier, skillData?: SkillData): number {
  if (skillData?.baseCost && skillData.baseCost > 0) return skillData.baseCost;
  if (tier === 'gold') return 180;
  if (tier === 'double-circle') return 130;
  return 160;
}

function tierRank(tier: ParentBuyTier): number {
  if (tier === 'gold') return 3;
  if (tier === 'double-circle') return 2;
  return 1;
}

function resolveIconForSkill(
  skillId: number,
  name: string,
  explicitIcon: string | undefined,
  skillsCatalog?: ReadonlyMap<number, SkillData>
): string | undefined {
  if (explicitIcon) return explicitIcon;
  const cat = skillsCatalog?.get(skillId);
  if (cat?.icon) return skillIcon(cat.icon);
  const byId = PRESET_SKILL_META_BY_ID.get(skillId);
  if (byId) return skillIcon(`utx_ico_skill_${byId.iconId}`);
  const byName = PRESET_SKILL_META_BY_NAME.get(normalizeSparkFamilyName(name));
  if (byName) return skillIcon(`utx_ico_skill_${byName.iconId}`);
  return undefined;
}

export function planParentSkillBuys(params: {
  spBudget: number;
  hasFastLearner: boolean;
  learnedSkills: readonly CareerSkillBadgeData[];
  skillHints: readonly CareerSkillHintData[];
  skillsCatalog?: ReadonlyMap<number, SkillData>;
  activePreset: SparkSkillPreset;
  lineageCounts?: ReadonlyMap<string, number>;
  lockedSkillIds?: ReadonlySet<number>;
  skippedSkillIds?: ReadonlySet<number>;
}): ParentBuyPlanResult {
  const {
    hasFastLearner,
    learnedSkills,
    skillHints,
    skillsCatalog,
    activePreset,
    lineageCounts,
    lockedSkillIds = new Set<number>(),
    skippedSkillIds = new Set<number>()
  } = params;
  const budget = Math.max(0, Math.trunc(params.spBudget));

  const ownedIds = new Set<number>();
  const ownedBestByKey = new Map<
    string,
    { skillId: number; tier: ParentBuyTier; isPlusVariant: boolean; name: string }
  >();

  for (const learned of learnedSkills) {
    const sk = sparkSourceSkill(learned, skillsCatalog);
    ownedIds.add(sk.skillId);
    if (sk.skillId < 200000 || sk.skillId >= 300000) continue;
    const cat = skillsCatalog?.get(sk.skillId);
    const { tier, isPlusVariant } = classifySkillSparkTier({
      skillId: sk.skillId,
      name: sk.name,
      rarity: sk.rarity,
      skillData: cat
    });
    const key = sparkKeyForSkill(sk.skillId, sk.name, skillsCatalog);
    const prev = ownedBestByKey.get(key);
    if (!prev || tierRank(tier) > tierRank(prev.tier)) {
      ownedBestByKey.set(key, { skillId: sk.skillId, tier, isPlusVariant, name: sk.name });
    }
  }

  const presetBucketByKey = new Map<
    string,
    { bucket: ParentBuyBucket; tierTag?: string; isKey?: boolean }
  >();
  const keySet = new Set(activePreset.key_skill_ids ?? []);

  if (activePreset.group !== 'general') {
    for (const sid of activePreset.skill_ids) {
      const meta = resolvePresetSkillMeta(sid, skillsCatalog);
      const key = sparkKeyForSkill(sid, meta.name, skillsCatalog);
      presetBucketByKey.set(key, {
        bucket: 'needed',
        tierTag: activePreset.tiers?.[sid],
        isKey: keySet.has(sid)
      });
    }
    for (const sid of activePreset.nice_skill_ids) {
      const meta = resolvePresetSkillMeta(sid, skillsCatalog);
      const key = sparkKeyForSkill(sid, meta.name, skillsCatalog);
      if (!presetBucketByKey.has(key)) {
        presetBucketByKey.set(key, {
          bucket: 'nice',
          tierTag: activePreset.tiers?.[sid],
          isKey: false
        });
      }
    }
    for (const sid of activePreset.avoid_skill_ids) {
      const meta = resolvePresetSkillMeta(sid, skillsCatalog);
      const key = sparkKeyForSkill(sid, meta.name, skillsCatalog);
      if (!presetBucketByKey.has(key)) {
        presetBucketByKey.set(key, { bucket: 'avoid' });
      }
    }
  }

  const hintById = new Map<number, CareerSkillHintData>();
  const hintGroupLower = new Map<string, CareerSkillHintData>();
  for (const hint of skillHints) {
    if (ownedIds.has(hint.skillId)) continue;
    if (hint.skillId < 200000 || hint.skillId >= 300000) continue;
    hintById.set(hint.skillId, hint);
    const key = sparkKeyForSkill(hint.skillId, hint.name, skillsCatalog);
    const cat = skillsCatalog?.get(hint.skillId);
    const { tier } = classifySkillSparkTier({
      skillId: hint.skillId,
      name: hint.name,
      rarity: hint.rarity,
      skillData: cat
    });
    if (tier === 'white') {
      hintGroupLower.set(key, hint);
    }
  }

  const pricedOffers = offerPurchases(
    [...hintById.values()].map((hint) => ({ skillId: hint.skillId, hint: hint.hintLevel })),
    [...ownedIds],
    new Map(skillsCatalog),
    hasFastLearner
  ).priced;
  const pricedById = new Map(pricedOffers.map((offer) => [offer.skillId, offer]));

  /** What one listed skill adds to the bill, and the listed skill it has to be bought with. */
  const purchaseStep = (hint: CareerSkillHintData): { cost: number; requires?: number } => {
    const priced = pricedById.get(hint.skillId);
    if (priced) {
      const { buildsOn } = priced;
      const requires = buildsOn && !buildsOn.owned ? buildsOn.skill.skill_id : undefined;
      return { cost: priced.cost, requires };
    }

    const cat = skillsCatalog?.get(hint.skillId);
    const { tier } = classifySkillSparkTier({
      skillId: hint.skillId,
      name: hint.name,
      rarity: hint.rarity,
      skillData: cat
    });
    const cost = discountedSkillCost(
      defaultBaseCostForTier(tier, cat),
      hint.hintLevel,
      hasFastLearner
    );
    const sparkKey = sparkKeyForSkill(hint.skillId, hint.name, skillsCatalog);
    if (tier === 'white' || ownedBestByKey.has(sparkKey)) return { cost };

    const lowerHint = hintGroupLower.get(sparkKey);
    if (lowerHint) return { cost, requires: lowerHint.skillId };
    return { cost: cost + discountedSkillCost(160, 0, hasFastLearner) };
  };

  const purchaseChain = (skillId: number): Array<{ skillId: number; cost: number }> => {
    const chain: Array<{ skillId: number; cost: number }> = [];
    let hint = hintById.get(skillId);
    while (hint) {
      const step = purchaseStep(hint);
      chain.push({ skillId: hint.skillId, cost: step.cost });
      hint = step.requires === undefined ? undefined : hintById.get(step.requires);
    }

    return chain;
  };

  const rawCandidates: ParentSkillBuyCandidate[] = [];
  for (const hint of hintById.values()) {
    const cat = skillsCatalog?.get(hint.skillId);
    const { tier, tierLabel, isPlusVariant } = classifySkillSparkTier({
      skillId: hint.skillId,
      name: hint.name,
      rarity: hint.rarity,
      skillData: cat
    });
    const sparkKey = sparkKeyForSkill(hint.skillId, hint.name, skillsCatalog);
    const owned = ownedBestByKey.get(sparkKey) ?? null;

    if (owned && tierRank(tier) <= tierRank(owned.tier)) {
      continue;
    }

    const baseCost = defaultBaseCostForTier(tier, cat);
    const spCost = discountedSkillCost(baseCost, hint.hintLevel, hasFastLearner);

    const totalCostWithPrereq = purchaseChain(hint.skillId).reduce(
      (sum, step) => sum + step.cost,
      0
    );

    const lineageCount = Math.max(0, Math.min(6, Math.trunc(lineageCounts?.get(sparkKey) ?? 0)));
    const baseChancePct = computeParentSparkChancePct(tier, 0, isPlusVariant);
    const finalChancePct = computeParentSparkChancePct(tier, lineageCount, isPlusVariant);
    const ownedChancePct = owned
      ? computeParentSparkChancePct(owned.tier, lineageCount, owned.isPlusVariant)
      : 0;
    const marginalChancePct = Math.max(0, Math.round((finalChancePct - ownedChancePct) * 10) / 10);
    const gainPer100Sp =
      totalCostWithPrereq > 0
        ? Math.round((marginalChancePct / totalCostWithPrereq) * 1000) / 10
        : 0;

    const bucketInfo = presetBucketByKey.get(sparkKey);
    const bucket: ParentBuyBucket = bucketInfo?.bucket ?? 'other';

    rawCandidates.push({
      skillId: hint.skillId,
      sparkKey,
      name: hint.name,
      icon: resolveIconForSkill(hint.skillId, hint.name, hint.icon, skillsCatalog),
      tier,
      tierLabel,
      isPlusVariant,
      hintLevel: hint.hintLevel,
      baseCost,
      spCost,
      totalCostWithPrereq,
      upgradesOwnedTier: owned?.tier ?? null,
      bucket,
      tierTag: bucketInfo?.tierTag,
      isKey: bucketInfo?.isKey,
      lineageCount,
      baseChancePct,
      finalChancePct,
      ownedChancePct,
      marginalChancePct,
      gainPer100Sp,
      recommended: false,
      locked: lockedSkillIds.has(hint.skillId),
      skipped: skippedSkillIds.has(hint.skillId)
    });
  }

  const byKey = new Map<string, ParentSkillBuyCandidate[]>();
  for (const cand of rawCandidates) {
    const list = byKey.get(cand.sparkKey) ?? [];
    list.push(cand);
    byKey.set(cand.sparkKey, list);
  }

  const bucketWeight: Record<ParentBuyBucket, number> = {
    needed: 12,
    nice: 4,
    other: 1,
    avoid: -10
  };

  interface FamilyOption {
    skillIds: number[];
    cost: number;
    value: number;
  }

  const selectedIds = new Set<number>();
  let spentSp = 0;

  for (const cand of rawCandidates) {
    if (!cand.locked) continue;
    for (const step of purchaseChain(cand.skillId)) {
      if (selectedIds.has(step.skillId)) continue;

      selectedIds.add(step.skillId);
      spentSp += step.cost;
    }
  }

  const remainingForDp = Math.max(0, budget - spentSp);
  const familyGroups: FamilyOption[][] = [];

  for (const [, group] of byKey) {
    const hasLocked = group.some((c) => selectedIds.has(c.skillId));
    if (hasLocked) continue;

    const options: FamilyOption[] = [];
    for (const cand of group) {
      if (cand.skipped || cand.bucket === 'avoid') continue;
      const weight = bucketWeight[cand.bucket] + (cand.isKey ? 3 : 0);
      const value = Math.max(0.1, cand.marginalChancePct * weight);
      const skillIds = purchaseChain(cand.skillId).map((step) => step.skillId);
      if (skillIds.some((skillId) => skippedSkillIds.has(skillId))) continue;

      options.push({ skillIds, cost: cand.totalCostWithPrereq, value });
    }
    if (options.length > 0) {
      familyGroups.push(options);
    }
  }

  const unit = 5;
  const maxUnits = Math.floor(remainingForDp / unit);
  if (maxUnits > 0 && familyGroups.length > 0) {
    const dp = new Float64Array(maxUnits + 1);
    const choice: Array<Array<{ groupIdx: number; optIdx: number } | null>> = [];

    for (let g = 0; g < familyGroups.length; g += 1) {
      const groupOpts = familyGroups[g]!;
      const nextDp = Float64Array.from(dp);
      const rowChoice: Array<{ groupIdx: number; optIdx: number } | null> = new Array(
        maxUnits + 1
      ).fill(null);

      for (let o = 0; o < groupOpts.length; o += 1) {
        const opt = groupOpts[o]!;
        const costUnits = Math.ceil(opt.cost / unit);
        if (costUnits <= 0 || costUnits > maxUnits) continue;
        for (let w = costUnits; w <= maxUnits; w += 1) {
          const candVal = dp[w - costUnits]! + opt.value;
          if (candVal > nextDp[w]! + 1e-6) {
            nextDp[w] = candVal;
            rowChoice[w] = { groupIdx: g, optIdx: o };
          }
        }
      }

      dp.set(nextDp);
      choice.push(rowChoice);
    }

    let bestW = 0;
    for (let w = 1; w <= maxUnits; w += 1) {
      if (dp[w]! > dp[bestW]!) bestW = w;
    }

    let curW = bestW;
    for (let g = familyGroups.length - 1; g >= 0; g -= 1) {
      const picked = choice[g]?.[curW];
      if (!picked) continue;
      const opt = familyGroups[g]![picked.optIdx]!;
      for (const sid of opt.skillIds) {
        selectedIds.add(sid);
      }
      spentSp += opt.cost;
      curW -= Math.ceil(opt.cost / unit);
    }
  }

  const bucketOrder: Record<ParentBuyBucket, number> = {
    needed: 0,
    nice: 1,
    other: 2,
    avoid: 3
  };

  const candidates = rawCandidates
    .map((cand) => ({
      ...cand,
      recommended: selectedIds.has(cand.skillId)
    }))
    .sort(
      (a, b) =>
        bucketOrder[a.bucket] - bucketOrder[b.bucket] ||
        Number(b.recommended) - Number(a.recommended) ||
        Number(Boolean(b.isKey)) - Number(Boolean(a.isKey)) ||
        b.marginalChancePct - a.marginalChancePct ||
        b.gainPer100Sp - a.gainPer100Sp ||
        a.name.localeCompare(b.name)
    );

  const plannedBestByKey = new Map<
    string,
    { tier: ParentBuyTier; chancePct: number; isPlusVariant: boolean }
  >();
  for (const [key, owned] of ownedBestByKey) {
    const lineageCount = Math.max(0, Math.min(6, Math.trunc(lineageCounts?.get(key) ?? 0)));
    plannedBestByKey.set(key, {
      tier: owned.tier,
      chancePct: computeParentSparkChancePct(owned.tier, lineageCount, owned.isPlusVariant),
      isPlusVariant: owned.isPlusVariant
    });
  }
  for (const cand of candidates) {
    if (!cand.recommended) continue;
    const prev = plannedBestByKey.get(cand.sparkKey);
    if (!prev || cand.finalChancePct > prev.chancePct) {
      plannedBestByKey.set(cand.sparkKey, {
        tier: cand.tier,
        chancePct: cand.finalChancePct,
        isPlusVariant: cand.isPlusVariant
      });
    }
  }

  const buildTargetList = (
    skillIds: readonly number[],
    bucket: 'needed' | 'nice'
  ): ParentPresetTargetStatus[] => {
    const out: ParentPresetTargetStatus[] = [];
    for (const sid of skillIds) {
      const meta = resolvePresetSkillMeta(sid, skillsCatalog);
      const sparkKey = sparkKeyForSkill(sid, meta.name, skillsCatalog);
      const lineageCount = Math.max(0, Math.min(6, Math.trunc(lineageCounts?.get(sparkKey) ?? 0)));
      const owned = ownedBestByKey.get(sparkKey) ?? null;
      const matchingHints = candidates.filter((c) => c.sparkKey === sparkKey);
      const plannedHints = matchingHints.filter((c) => c.recommended);
      const bestPlanned =
        plannedHints.sort((a, b) => b.finalChancePct - a.finalChancePct)[0] ?? null;
      const bestAvailable =
        matchingHints.sort((a, b) => b.finalChancePct - a.finalChancePct)[0] ?? null;

      const currentChancePct = owned
        ? computeParentSparkChancePct(owned.tier, lineageCount, owned.isPlusVariant)
        : 0;
      const plannedChancePct = bestPlanned
        ? Math.max(currentChancePct, bestPlanned.finalChancePct)
        : currentChancePct;

      const status: ParentPresetTargetStatus['status'] = bestPlanned
        ? 'planned'
        : owned
          ? 'owned'
          : bestAvailable
            ? 'hinted'
            : 'missing';

      out.push({
        id: `${bucket}-${sid}`,
        skillId: sid,
        sparkKey,
        name: bestAvailable?.name ?? owned?.name ?? meta.name,
        icon: bestAvailable?.icon ?? resolveIconForSkill(sid, meta.name, undefined, skillsCatalog),
        bucket,
        tierTag: activePreset.tiers?.[sid],
        isKey: keySet.has(sid),
        status,
        lineageCount,
        ownedTier: owned?.tier ?? null,
        plannedTier: bestPlanned?.tier ?? owned?.tier ?? null,
        currentChancePct,
        plannedChancePct,
        bestHintSkillId: bestAvailable?.skillId ?? null,
        bestHintCost: bestAvailable?.totalCostWithPrereq ?? null
      });
    }

    const statusOrder: Record<ParentPresetTargetStatus['status'], number> = {
      planned: 0,
      owned: 1,
      hinted: 2,
      missing: 3
    };
    return out.sort(
      (a, b) =>
        statusOrder[a.status] - statusOrder[b.status] ||
        b.plannedChancePct - a.plannedChancePct ||
        Number(Boolean(b.isKey)) - Number(Boolean(a.isKey)) ||
        a.name.localeCompare(b.name)
    );
  };

  const neededTargets =
    activePreset.group !== 'general' ? buildTargetList(activePreset.skill_ids, 'needed') : [];
  const niceTargets =
    activePreset.group !== 'general' ? buildTargetList(activePreset.nice_skill_ids, 'nice') : [];

  let beforeExpectedNeeded = 0;
  let afterExpectedNeeded = 0;
  let beforeMissAllNeeded = 1;
  let afterMissAllNeeded = 1;
  let ownedPresetNeededCount = 0;
  let plannedPresetNeededCount = 0;

  for (const row of neededTargets) {
    if (row.currentChancePct > 0) {
      ownedPresetNeededCount += 1;
      const p = Math.min(1, row.currentChancePct / 100);
      beforeExpectedNeeded += p;
      beforeMissAllNeeded *= 1 - p;
    }
    if (row.plannedChancePct > 0) {
      plannedPresetNeededCount += 1;
      const p = Math.min(1, row.plannedChancePct / 100);
      afterExpectedNeeded += p;
      afterMissAllNeeded *= 1 - p;
    }
  }

  let beforeExpectedWhites = 0;
  for (const [key, owned] of ownedBestByKey) {
    const n = Math.max(0, Math.min(6, Math.trunc(lineageCounts?.get(key) ?? 0)));
    beforeExpectedWhites +=
      Math.min(100, computeParentSparkChancePct(owned.tier, n, owned.isPlusVariant)) / 100;
  }
  let afterExpectedWhites = 0;
  for (const [, entry] of plannedBestByKey) {
    afterExpectedWhites += Math.min(100, entry.chancePct) / 100;
  }

  return {
    budget,
    spentSp,
    remainingSp: Math.max(0, budget - spentSp),
    pickedCount: selectedIds.size,
    candidates,
    neededTargets,
    niceTargets,
    beforeExpectedNeeded: Math.round(beforeExpectedNeeded * 100) / 100,
    afterExpectedNeeded: Math.round(afterExpectedNeeded * 100) / 100,
    beforeAnyNeededPct: Math.round((1 - beforeMissAllNeeded) * 1000) / 10,
    afterAnyNeededPct: Math.round((1 - afterMissAllNeeded) * 1000) / 10,
    beforeExpectedWhites: Math.round(beforeExpectedWhites * 10) / 10,
    afterExpectedWhites: Math.round(afterExpectedWhites * 10) / 10,
    ownedPresetNeededCount,
    plannedPresetNeededCount,
    totalPresetNeededCount: neededTargets.length
  };
}
