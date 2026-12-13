import { get } from 'svelte/store';
import type { FactorMetadata } from '@/lib/game-data/factors/factors';
import {
  BTREE_ORDER,
  type PlannerNode,
  type PlannerPosition,
  type PlannerSpark
} from '@/lib/lineage/planner';
import { resolveVeteranFactors } from '@/lib/profile/veterans/profile-veterans';
import { mergeVeterans } from '@/lib/veterans/records/veteran-profile';
import { activeWorkspace, workspaces } from '@/lib/workspaces/workspace-state';
import {
  companionRepository,
  type SupportRosterEntry
} from '@/pages/companion/companion-repository';
import { profileRepository, type ProfileVeteran } from '@/pages/profile/profile-repository';
import { deviceVeteranParents } from '@/pages/veterans/collection/veteran-library';
import { authRepository } from '@/services/auth/auth-repository';
import { authUser } from '@/services/auth/auth-state';
import { generationChancePct } from './loop-guide-data';
import { isCoreSkillForStyle, LOOP_SKILLS, normalizeLoopSkillName } from './loop-skills-data';
import {
  ANCESTOR_COVERAGE_POSITIONS,
  DIRT_PINK_FACTOR_ID,
  GRANDPARENT_POSITIONS,
  type InbreedingResult,
  type LoopPlanState,
  type LoopStageDepth,
  type LoopStageSummary,
  type LoopStyleGoal,
  type LoopTargetSkill,
  type SkillCoverageEntry,
  type SyncedCompanionSnapshot,
  type VeteranLoopFit
} from './loop-types';

function baseCharacterId(cardId: number | null): number | null {
  return cardId ? (cardId >= 10000 ? Math.floor(cardId / 100) : cardId) : null;
}

function isPlusSparkName(name: string): boolean {
  return /[+＋⁺]\s*$/.test(name.normalize('NFKC').trim());
}

function stripPlusSuffix(name: string): string {
  return normalizeLoopSkillName(name)
    .replace(/\s*[+＋⁺]$/, '')
    .trim();
}

function isWhiteOrScenarioSparkType(type: number): boolean {
  return type === 3 || type === 4 || type === -1;
}

function buildFactorLookup(
  factorCatalog?: ReadonlyMap<number, FactorMetadata> | readonly FactorMetadata[]
): Map<string, number> {
  const byName = new Map<string, number>();
  if (!factorCatalog) return byName;
  const entries = Array.isArray(factorCatalog) ? factorCatalog : [...factorCatalog.values()];
  for (const entry of entries) {
    const id = Number(entry.id);
    if (Number.isFinite(id)) byName.set(normalizeLoopSkillName(entry.text), id);
  }
  return byName;
}

function sparkMatchesSkill(
  spark: { factorId?: number; id?: number; name: string; type: number },
  canonicalName: string,
  targetFactorId: number | undefined
): 'none' | 'non-plus' | 'plus' {
  if (!isWhiteOrScenarioSparkType(spark.type)) return 'none';
  if (isPlusSparkName(spark.name)) {
    return stripPlusSuffix(spark.name) === canonicalName ? 'plus' : 'none';
  }
  const sparkFactorId = spark.factorId ?? spark.id;
  if (targetFactorId != null && sparkFactorId === targetFactorId) return 'non-plus';
  if (normalizeLoopSkillName(spark.name) === canonicalName) return 'non-plus';
  return 'none';
}

export function computeLineageSkillCoverage(
  nodes: Record<PlannerPosition, PlannerNode>,
  skills: readonly LoopTargetSkill[] = LOOP_SKILLS,
  factorCatalog?: ReadonlyMap<number, FactorMetadata> | readonly FactorMetadata[]
): SkillCoverageEntry[] {
  const factorsByName = buildFactorLookup(factorCatalog);

  return skills.map((skill) => {
    const canonicalName = normalizeLoopSkillName(skill.baseSparkName ?? skill.name);
    const targetFactorId = skill.factorId ?? factorsByName.get(canonicalName);

    let nonPlusCount = 0;
    let plusCount = 0;

    for (const position of ANCESTOR_COVERAGE_POSITIONS) {
      const sparks = nodes[position]?.sparks ?? [];
      let foundNonPlus = false;
      let foundPlus = false;

      for (const spark of sparks) {
        const match = sparkMatchesSkill(spark, canonicalName, targetFactorId);
        if (match === 'non-plus') foundNonPlus = true;
        else if (match === 'plus') foundPlus = true;
      }

      if (foundNonPlus) nonPlusCount += 1;
      if (foundPlus) plusCount += 1;
    }

    const lineageCount = Math.min(6, nonPlusCount) as LoopStageDepth;

    return {
      skillId: skill.id,
      lineageCount,
      plusCount,
      hasPlusWarning: plusCount > 0,
      generationChancePct: generationChancePct(skill.rarity, lineageCount)
    };
  });
}

export function computeAutoStage(
  coverage: readonly SkillCoverageEntry[],
  styleGoal: LoopStyleGoal,
  skills: readonly LoopTargetSkill[] = LOOP_SKILLS
): LoopStageDepth {
  const byId = new Map(coverage.map((entry) => [entry.skillId, entry]));
  const coreSkills = skills.filter((skill) => isCoreSkillForStyle(skill, styleGoal));
  if (!coreSkills.length) return 0;

  let minimum = 6;
  for (const skill of coreSkills) {
    const count = byId.get(skill.id)?.lineageCount ?? 0;
    if (count < minimum) minimum = count;
  }

  return Math.max(0, Math.min(6, minimum)) as LoopStageDepth;
}

export function summarizeLoopStage(
  nodes: Record<PlannerPosition, PlannerNode>,
  coverage: readonly SkillCoverageEntry[],
  state: Pick<LoopPlanState, 'styleGoal' | 'stageMode' | 'manualStage'>,
  skills: readonly LoopTargetSkill[] = LOOP_SKILLS
): LoopStageSummary {
  const byId = new Map(coverage.map((entry) => [entry.skillId, entry]));
  const coreSkills = skills.filter((skill) => isCoreSkillForStyle(skill, state.styleGoal));
  const coreCoverages: SkillCoverageEntry[] = coreSkills.map(
    (skill): SkillCoverageEntry =>
      byId.get(skill.id) ?? {
        skillId: skill.id,
        lineageCount: 0,
        plusCount: 0,
        hasPlusWarning: false,
        generationChancePct: generationChancePct(skill.rarity, 0)
      }
  );

  const autoStage = computeAutoStage(coverage, state.styleGoal, skills);
  let bottleneckSkillId: string | null = null;
  let bottleneckSkillName: string | null = null;
  let minCount = 7;

  for (const skill of coreSkills) {
    const count = byId.get(skill.id)?.lineageCount ?? 0;
    if (count < minCount) {
      minCount = count;
      bottleneckSkillId = skill.id;
      bottleneckSkillName = skill.name;
    }
  }

  const hasAnyAncestor = ANCESTOR_COVERAGE_POSITIONS.some(
    (position) => nodes[position].characterId != null || nodes[position].sparks.length > 0
  );

  const effectiveStage = state.stageMode === 'auto' ? autoStage : state.manualStage;

  return {
    effectiveStage,
    autoStage,
    bottleneckSkillId,
    bottleneckSkillName,
    coreCoverages,
    hasAnyAncestor
  };
}

export function computeInbreeding(nodes: Record<PlannerPosition, PlannerNode>): InbreedingResult {
  const targetBase = baseCharacterId(nodes.target.characterId);
  if (targetBase == null) return { count: 0, status: 'ideal' };

  let count = 0;
  for (const position of GRANDPARENT_POSITIONS) {
    if (baseCharacterId(nodes[position].characterId) === targetBase) count += 1;
  }

  const status = count === 0 ? 'ideal' : count === 1 ? 'acceptable' : 'warning';
  return { count, status };
}

export function isDirtPinkSpark(spark: Pick<PlannerSpark, 'factorId' | 'name' | 'type'>): boolean {
  return (
    spark.type === 1 &&
    (spark.factorId === DIRT_PINK_FACTOR_ID || normalizeLoopSkillName(spark.name) === 'dirt')
  );
}

export function detectLineageDirtPinks(nodes: Record<PlannerPosition, PlannerNode>): {
  hasAny: boolean;
  positions: PlannerPosition[];
  totalStars: number;
} {
  const positions: PlannerPosition[] = [];
  let totalStars = 0;

  for (const position of BTREE_ORDER) {
    if (position === 'target') continue;
    const dirtSparks = nodes[position].sparks.filter(isDirtPinkSpark);
    if (dirtSparks.length) {
      positions.push(position);
      totalStars += dirtSparks.reduce((sum, spark) => sum + spark.level, 0);
    }
  }

  return { hasAny: positions.length > 0, positions, totalStars };
}

export function evaluateVeteranLoopFit(
  veteran: ProfileVeteran,
  targetSkills: readonly LoopTargetSkill[] = LOOP_SKILLS,
  factorCatalog?: ReadonlyMap<number, FactorMetadata> | readonly FactorMetadata[]
): VeteranLoopFit {
  const factorsByName = buildFactorLookup(factorCatalog);
  const ownResolved = resolveVeteranFactors(veteran);
  const p1Node = veteran.succession_chara_array?.find((node) => node.position_id === 10);
  const p2Node = veteran.succession_chara_array?.find((node) => node.position_id === 20);
  const familyNodes = [
    ownResolved,
    p1Node ? resolveVeteranFactors(p1Node) : [],
    p2Node ? resolveVeteranFactors(p2Node) : []
  ];

  const uniqueSkillsByCanonical = new Map<string, LoopTargetSkill>();
  for (const skill of targetSkills) {
    const canonicalName = normalizeLoopSkillName(skill.baseSparkName ?? skill.name);
    const existing = uniqueSkillsByCanonical.get(canonicalName);
    const isAlias = skill.rarity === 'gold' || Boolean(skill.baseSparkName);
    const existingIsAlias = existing
      ? existing.rarity === 'gold' || Boolean(existing.baseSparkName)
      : false;
    if (!existing || (existingIsAlias && !isAlias)) {
      uniqueSkillsByCanonical.set(canonicalName, skill);
    }
  }

  const matchedSkillIds: string[] = [];
  const plusVariantSkillIds: string[] = [];
  let totalWhiteLineageCopies = 0;

  for (const [canonicalName, skill] of uniqueSkillsByCanonical) {
    const targetFactorId = skill.factorId ?? factorsByName.get(canonicalName);

    let skillCopies = 0;
    let hasPlus = false;

    for (const nodeFactors of familyNodes) {
      let nodeMatchedNonPlus = false;
      let nodeMatchedPlus = false;
      for (const factor of nodeFactors) {
        const match = sparkMatchesSkill(factor, canonicalName, targetFactorId);
        if (match === 'non-plus') nodeMatchedNonPlus = true;
        else if (match === 'plus') nodeMatchedPlus = true;
      }
      if (nodeMatchedNonPlus) skillCopies += 1;
      if (nodeMatchedPlus) hasPlus = true;
    }

    if (skillCopies > 0) {
      matchedSkillIds.push(skill.id);
      totalWhiteLineageCopies += skillCopies;
    }
    if (hasPlus) plusVariantSkillIds.push(skill.id);
  }

  let dirtPinkStars = 0;
  for (const nodeFactors of familyNodes) {
    for (const factor of nodeFactors) {
      if (
        factor.type === 1 &&
        (factor.id === DIRT_PINK_FACTOR_ID || normalizeLoopSkillName(factor.name) === 'dirt')
      ) {
        dirtPinkStars += factor.level;
      }
    }
  }

  const ownBlues = ownResolved.filter((factor) => factor.tone === 'blue');
  const ownPinks = ownResolved.filter((factor) => factor.tone === 'pink');
  const blueStars = ownBlues.length
    ? Math.max(...ownBlues.map((factor) => factor.level))
    : Math.min(3, veteran.inheritance?.blue_stars_sum ?? 0);
  const pinkStars = ownPinks.length
    ? Math.max(...ownPinks.map((factor) => factor.level))
    : Math.min(3, veteran.inheritance?.pink_stars_sum ?? 0);

  const matchedWhiteCount = matchedSkillIds.length;
  const hasUpgradeRoom = (blueStars > 0 && blueStars < 3) || (pinkStars > 0 && pinkStars < 3);
  const tachyonCandidate = hasUpgradeRoom && matchedWhiteCount >= 2;
  const tachyonReason = tachyonCandidate
    ? 'Eligible for Agnes Tachyon Research Report upgrade to 3-star Blue or Pink'
    : null;

  const hasDirtPink = dirtPinkStars > 0;
  const score =
    totalWhiteLineageCopies * 10 +
    matchedWhiteCount * 15 +
    (hasDirtPink ? 12 + dirtPinkStars * 2 : 0) +
    (tachyonCandidate ? 8 : 0) -
    plusVariantSkillIds.length * 4;

  return {
    veteranId: veteran.id,
    matchedSkillIds,
    matchedWhiteCount,
    totalWhiteLineageCopies,
    plusVariantSkillIds,
    hasDirtPink,
    dirtPinkStars,
    blueStars,
    pinkStars,
    tachyonCandidate,
    tachyonReason,
    score
  };
}

export async function resolveSyncedAccountId(): Promise<string> {
  const fromStore =
    get(activeWorkspace).accountId ??
    get(workspaces).find((workspace) => workspace.accountId)?.accountId ??
    '';

  if (fromStore) return fromStore;
  if (!get(authUser)) return '';

  try {
    const accounts = await authRepository.linkedAccounts(true);
    const verified = accounts.find((account) => account.verification_status === 'verified');
    return verified?.account_id ?? '';
  } catch {
    return '';
  }
}

export async function loadSyncedCompanionData(): Promise<SyncedCompanionSnapshot> {
  const accountId = await resolveSyncedAccountId();
  const warnings: string[] = [];

  const [profileResult, deviceResult, rosterResult] = await Promise.allSettled([
    accountId ? profileRepository.load(accountId) : Promise.resolve(undefined),
    deviceVeteranParents(),
    accountId
      ? companionRepository.getSupportRoster(accountId)
      : Promise.resolve([] as SupportRosterEntry[])
  ]);

  const remoteVeterans =
    profileResult.status === 'fulfilled' ? (profileResult.value?.veterans ?? []) : [];
  if (profileResult.status === 'rejected' && accountId) {
    warnings.push('Synced account veterans could not be loaded. Showing available local data.');
  }

  const deviceVeterans = deviceResult.status === 'fulfilled' ? deviceResult.value : [];
  if (deviceResult.status === 'rejected') {
    warnings.push('Local device veterans could not be read from browser storage.');
  }

  const veterans = mergeVeterans(remoteVeterans, deviceVeterans);

  const supportRoster = new Map<number, number>();
  if (rosterResult.status === 'fulfilled') {
    for (const entry of rosterResult.value) {
      if (Number.isSafeInteger(entry.support_card_id)) {
        supportRoster.set(entry.support_card_id, entry.limit_break);
      }
    }
  } else if (accountId) {
    warnings.push('Synced support card roster could not be loaded.');
  }

  const source: SyncedCompanionSnapshot['source'] =
    accountId && (remoteVeterans.length > 0 || supportRoster.size > 0)
      ? 'synced'
      : deviceVeterans.length > 0
        ? 'device'
        : 'standalone';

  return {
    accountId,
    veterans,
    supportRoster,
    source,
    warnings
  };
}
