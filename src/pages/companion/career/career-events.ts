import type {
  CareerDeckPartner,
  GrandMastersColor,
  ScenarioTrackerData
} from '@/components/game/career-types';
import {
  activeGoddessColorFromLabelOrIds,
  decodeGmGoddessColorFromId,
  evaluateGmEventFragments,
  isAncestorsDeckPartner,
  planGrandMastersStrategy,
  type GmStrategyPlan
} from './career-gm';
import { skillIcon } from '@/lib/game-assets/art-links';
import { skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
import type { SkillPoint } from '@/pages/tools/skill-explorer/skill-explorer-data';
import type {
  ChoiceRewardGainPayload,
  ChoiceRewardOptionPayload,
  LiveCareerEventPayload,
  LiveEventEffectsPayload
} from '../companion-live-state';
import {
  discountedSkillCost,
  estimateBaseSkillRating,
  skillAptitudeAssessment,
  solveSpKnapsack,
  statRatingScore,
  type PlannedSkillHintInput,
  type RawAptitudeValues,
  type SpPlannerResult,
  type SpPlannerSort,
  type SpPlannerStrategy
} from './career-planner';
import type { CareerTarget, SkillTargetRole } from './career-target';
import {
  decodeChoiceRewardGain,
  type DecodedRewardItem,
  type MasterChoiceRewardTemplate
} from './local-master';

const BAD_CONDITION_IDS = new Set([1, 2, 3, 4, 5, 6, 12, 19, 20]);
const GOOD_CONDITION_IDS = new Set([7, 8, 9, 10, 11, 13]);

const TARGET_ROLE_VALUE: Record<NonNullable<SkillTargetRole>, number> = {
  core: 1.75,
  good: 1.3,
  skip: 0,
  'off-target': 0
};

function skillOfferTone({
  isWanted,
  match,
  rarity
}: {
  isWanted: boolean;
  match: EventSkillSlotInsight['aptitudeMatch'];
  rarity: EventSkillSlotInsight['rarity'];
}): EventSkillSlotInsight['slotTone'] {
  if (!isWanted) return 'muted';
  if (match === 'mismatch') return 'warning';

  return rarity === 'gold' || rarity === 'evolved' ? 'success' : 'info';
}

/** The event card already names the Core, Good and Skip lists, so this only adds what it does not show. */
function skillFitLabel(
  role: SkillTargetRole,
  match: EventSkillSlotInsight['aptitudeMatch']
): string {
  if (role === 'off-target') return ', Off target';
  if (role === 'skip') return '';
  if (match === 'match') return ', Fit';

  return match === 'mismatch' ? ', Off-apt' : '';
}

export interface EventSkillSlotInsight {
  skillId: number;
  name: string;
  icon?: string;
  rarity: PlannedSkillHintInput['rarity'];
  levelLabel: string;
  directGain: boolean;
  alreadyOwned: boolean;
  currentHintLevel: number;
  nextHintLevel: number;
  spCost: number;
  spSaved: number;
  ratingPoints: number;
  ptsPerSp: number;
  aptitudeMatch: 'match' | 'neutral' | 'mismatch';
  slotTag: string;
  slotTone: 'success' | 'info' | 'warning' | 'muted';
}

export interface EventImpactPill {
  label: string;
  tone: 'positive' | 'negative' | 'warning' | 'info' | 'muted';
  title?: string;
}

export interface EventSkillHintUpgrade {
  skillId: number;
  hintLevel: number;
  directGain: boolean;
}

export interface EventChoiceHoverPreview {
  energyDelta: number | null;
  spDelta: number | null;
  moodDelta?: number | null;
  statDeltas: [number, number, number, number, number] | null;
  bondDeltasBySlot: ReadonlyMap<number, number>;
  highlightedSkillIds: ReadonlySet<number>;
  skillHintUpgrades?: ReadonlyArray<EventSkillHintUpgrade>;
}

export interface AnalyzedEventBranch {
  branchIndex: number;
  items: DecodedRewardItem[];
  skillInsights: EventSkillSlotInsight[];
  impacts: EventImpactPill[];
  utilityScore: number;
  endsChain: boolean;
  hasBadConditionRisk: boolean;
  spCeilingDelta: number;
  statRatingDelta: number;
  preview: EventChoiceHoverPreview;
}

export interface AnalyzedEventChoice {
  choiceNumber: number;
  branches: AnalyzedEventBranch[];
  utilityScore: number;
  isRecommended: boolean;
  isRng: boolean;
  verdictBadge: string | null;
  endsChain: boolean;
  preview: EventChoiceHoverPreview;
}

export interface EventSlotInCareerContext {
  turn: number;
  maxTurns: number;
  energy: number;
  maxEnergy: number;
  mood: number;
  skillPoints: number;
  fans: number;
  stats: readonly [number, number, number, number, number];
  statCaps: readonly [number, number, number, number, number];
  ratingFloor: number;
  conditions: ReadonlyArray<{ id: number; label: string; tone: string }>;
  hasCharming: boolean;
  hasHotTopic: boolean;
  hasFastLearner: boolean;
  rawAptitudes: RawAptitudeValues | null;
  deckPartners: readonly CareerDeckPartner[];
  learnedSkills: ReadonlyArray<{ skillId: number; name: string }>;
  skillHints: readonly PlannedSkillHintInput[];
  nextRaceFanDeficit: number;
  scenarioId?: number;
  scenarioTracker?: ScenarioTrackerData | null;
  raceBonusPct?: number;
  hasNegativeCondition?: boolean;
}

export interface EventSlotInCatalogContext {
  skills: ReadonlyMap<number, SkillData>;
  charaNames?: ReadonlyMap<number, string>;
  conditions?: ReadonlyMap<number, string>;
  choiceRewards?: ReadonlyMap<number, MasterChoiceRewardTemplate>;
  supportCardCharaIds?: ReadonlyMap<number, number>;
}

export interface ParsedBranchDeltas {
  statDeltas: [number, number, number, number, number];
  randomStatTotal: number;
  lastTrainedStatDelta: number;
  highestStatDelta: number;
  lowestStatDelta: number;
  energyDelta: number;
  maxEnergyDelta: number;
  moodDelta: number;
  spDelta: number;
  fanDelta: number;
  bondDeltas: Array<{ charaId: number; delta: number }>;
  lowestBondDeltas: Array<{ excludeCharaId: number | null; count: number; delta: number }>;
  skillGains: Array<{ skillId: number; hintDelta: number; directGain: boolean }>;
  futureChainSkillGains: Array<{ chainStep: number; skillId: number }>;
  gainedConditions: number[];
  curedConditions: number[];
  preventedNotes: string[];
  curesAllBad: boolean;
  curesRandomBadCount: number;
  unlocksRecreationCharaId: number | null;
  endsChain: boolean;
  gmFragments: GrandMastersColor[];
}

function emptyDeltas(): ParsedBranchDeltas {
  return {
    statDeltas: [0, 0, 0, 0, 0],
    randomStatTotal: 0,
    lastTrainedStatDelta: 0,
    highestStatDelta: 0,
    lowestStatDelta: 0,
    energyDelta: 0,
    maxEnergyDelta: 0,
    moodDelta: 0,
    spDelta: 0,
    fanDelta: 0,
    bondDeltas: [],
    lowestBondDeltas: [],
    skillGains: [],
    futureChainSkillGains: [],
    gainedConditions: [],
    curedConditions: [],
    preventedNotes: [],
    curesAllBad: false,
    curesRandomBadCount: 0,
    unlocksRecreationCharaId: null,
    endsChain: false,
    gmFragments: []
  };
}

function accumulateParamDelta(
  deltas: ParsedBranchDeltas,
  paramType: number,
  signedVal: number
): void {
  if (paramType >= 1 && paramType <= 5) {
    deltas.statDeltas[paramType - 1] = (deltas.statDeltas[paramType - 1] ?? 0) + signedVal;
  } else if (paramType === 6 || paramType === 30) {
    deltas.spDelta += signedVal;
  } else if (paramType === 10) {
    deltas.energyDelta += signedVal;
  } else if (paramType === 11) {
    deltas.maxEnergyDelta += signedVal;
  } else if (paramType === 20) {
    deltas.moodDelta += signedVal;
  }
}

export function parseBranchGains(
  gains: readonly ChoiceRewardGainPayload[],
  activeCondIds: ReadonlySet<number>,
  conditionsCatalog?: ReadonlyMap<number, string>
): ParsedBranchDeltas {
  const d = emptyDeltas();
  for (const gain of gains) {
    const id = gain.display_id;
    const v0 = gain.effect_value_0;
    const v1 = gain.effect_value_1;
    const v2 = gain.effect_value_2;
    if (id === 1) {
      accumulateParamDelta(d, v0, Math.abs(v1));
    } else if (id === 2) {
      accumulateParamDelta(d, v0, -Math.abs(v1));
    } else if (id === 39) {
      if (v2 > 0 && activeCondIds.has(v2)) {
        const blocker = conditionsCatalog?.get(v2) ?? `Cond #${v2}`;
        d.preventedNotes.push(`Blocked by ${blocker}`);
      } else {
        accumulateParamDelta(d, v0, Math.abs(v1));
      }
    } else if (id === 38) {
      if (v2 > 0 && activeCondIds.has(v2)) {
        const blocker = conditionsCatalog?.get(v2) ?? `Cond #${v2}`;
        d.preventedNotes.push(`Safe (${blocker})`);
      } else {
        accumulateParamDelta(d, v0, -Math.abs(v1));
      }
    } else if (id === 3) {
      d.fanDelta += Math.abs(v0);
    } else if (id === 4 || id === 5) {
      if (v0 > 0 && v1 !== 0) {
        d.bondDeltas.push({ charaId: v0, delta: Math.abs(v1) });
      }
    } else if (id === 27) {
      if (v2 !== 0) {
        d.lowestBondDeltas.push({
          excludeCharaId: v0 > 0 ? v0 : null,
          count: Math.max(1, v1 || 1),
          delta: Math.abs(v2)
        });
      }
    } else if (id === 28) {
      if (v1 !== 0) {
        d.lowestBondDeltas.push({
          excludeCharaId: null,
          count: Math.max(1, v0 || 1),
          delta: Math.abs(v1)
        });
      }
    } else if (id === 29) {
      if (v1 !== 0) {
        d.lowestBondDeltas.push({
          excludeCharaId: v0 > 0 ? v0 : null,
          count: 1,
          delta: Math.abs(v1)
        });
      }
    } else if (id === 30) {
      if (v0 !== 0) {
        d.lowestBondDeltas.push({
          excludeCharaId: null,
          count: 1,
          delta: Math.abs(v0)
        });
      }
    } else if (id === 35 || id === 36) {
      if (v0 > 0 && v1 !== 0) {
        d.bondDeltas.push({ charaId: v0, delta: -Math.abs(v1) });
      }
    } else if (id === 6) {
      if (v0 > 0) {
        d.skillGains.push({ skillId: v0, hintDelta: Math.max(1, v1 || 1), directGain: false });
      }
    } else if (id === 7) {
      if (v0 > 0) {
        d.skillGains.push({ skillId: v0, hintDelta: 0, directGain: true });
      }
    } else if (id === 31 || id === 32) {
      const chainStep = Math.max(1, v0 || 1);
      if (v1 > 0) d.futureChainSkillGains.push({ chainStep, skillId: v1 });
      if (id === 32 && v2 > 0) d.futureChainSkillGains.push({ chainStep, skillId: v2 });
    } else if (id === 9 || id === 37) {
      if (v0 > 0) d.gainedConditions.push(v0);
    } else if (id === 40) {
      if (v0 > 0) {
        if (v1 > 0 && activeCondIds.has(v1)) {
          const blocker = conditionsCatalog?.get(v1) ?? `Cond #${v1}`;
          d.preventedNotes.push(`Safe (${blocker})`);
        } else {
          d.gainedConditions.push(v0);
        }
      }
    } else if (id === 10) {
      if (v0 > 0) d.curedConditions.push(v0);
    } else if (id === 11) {
      d.unlocksRecreationCharaId = v0 > 0 ? v0 : 1;
    } else if (id === 12) {
      d.endsChain = true;
    } else if (id === 13) {
      const amt = v0;
      for (let i = 0; i < 5; i += 1) {
        d.statDeltas[i] = (d.statDeltas[i] ?? 0) + amt;
      }
    } else if (id === 14) {
      d.randomStatTotal += Math.max(1, v0 || 1) * Math.abs(v1);
    } else if (id === 34) {
      d.randomStatTotal -= Math.max(1, v0 || 1) * Math.abs(v1);
    } else if (id === 15) {
      d.curesAllBad = true;
    } else if (id === 16) {
      d.curesRandomBadCount += Math.max(1, v0 || 1);
    } else if (id === 19) {
      d.lastTrainedStatDelta += Math.abs(v0);
    } else if (id === 20) {
      d.lastTrainedStatDelta -= Math.abs(v0);
    } else if (id === 24) {
      const gmColor = decodeGmGoddessColorFromId(v0);
      if (gmColor) {
        d.gmFragments.push(gmColor);
      }
    } else if (id === 55) {
      d.spDelta -= Math.abs(v0);
    } else if (id === 56) {
      d.highestStatDelta += Math.abs(v0);
    } else if (id === 57) {
      d.lowestStatDelta += Math.abs(v0);
    }
  }
  return d;
}

function matchDeckPartner(
  eventCharaId: number,
  deckPartners: readonly CareerDeckPartner[],
  catalog: EventSlotInCatalogContext
): CareerDeckPartner | null {
  for (const partner of deckPartners) {
    if (partner.charaId === eventCharaId || partner.supportCardId === eventCharaId) return partner;
    if (
      partner.supportCardId &&
      catalog.supportCardCharaIds?.get(partner.supportCardId) === eventCharaId
    ) {
      return partner;
    }
    if (partner.isSpecialNpc) {
      if (eventCharaId === 9002 && (partner.charaId === 102 || partner.charaId === 9002)) {
        return partner;
      }
      if (eventCharaId === 9001 && (partner.charaId === 101 || partner.charaId === 9001)) {
        return partner;
      }
      if (eventCharaId === 9003 && (partner.charaId === 103 || partner.charaId === 9003)) {
        return partner;
      }
      if (eventCharaId === 9004 && (partner.charaId === 104 || partner.charaId === 9004)) {
        return partner;
      }
      if (eventCharaId === 9006 && (partner.charaId === 106 || partner.charaId === 9006)) {
        return partner;
      }
    }
  }
  const eventCharaName = catalog.charaNames?.get(eventCharaId)?.trim().toLowerCase();
  if (eventCharaName) {
    const byName = deckPartners.find((p) => p.name.trim().toLowerCase() === eventCharaName);
    if (byName) return byName;
  }
  return null;
}

function estimateBaseCostForSkill(
  rarity: PlannedSkillHintInput['rarity'],
  skillData?: SkillData
): number {
  if (skillData?.baseCost != null && skillData.baseCost > 0) return skillData.baseCost;
  if (rarity === 'unique-inherited') return 200;
  if (rarity === 'gold' || rarity === 'evolved') return 180;
  return 120;
}

function isEarlyChainStep(chainStepLabel: string | null | undefined): boolean {
  if (!chainStepLabel) return false;
  const match = chainStepLabel.match(/(\d+)\s*\/\s*(\d+)/);
  if (!match) return false;
  const step = Number(match[1]);
  const total = Number(match[2]);
  return Number.isFinite(step) && Number.isFinite(total) && step < total;
}

function analyzeBranch(params: {
  branchIndex: number;
  gains: readonly ChoiceRewardGainPayload[];
  career: EventSlotInCareerContext;
  spPlan: SpPlannerResult | null;
  spStrategy: SpPlannerStrategy;
  spSort: SpPlannerSort;
  lockedSkillIds?: ReadonlySet<number>;
  avoidedSkillIds?: ReadonlySet<number>;
  explorerPointsBySkillId?: ReadonlyMap<number, SkillPoint> | null;
  catalog: EventSlotInCatalogContext;
  chainStepLabel?: string | null;
  choiceCount?: number;
  gmStrategy?: GmStrategyPlan | null;
  target?: CareerTarget | null;
}): AnalyzedEventBranch {
  const { career, catalog } = params;
  const activeCondIds = new Set(career.conditions.map((c) => c.id));
  const items = params.gains.flatMap((gain) => decodeChoiceRewardGain(gain, catalog));
  const d = parseBranchGains(params.gains, activeCondIds, catalog.conditions);
  const impacts: EventImpactPill[] = [];
  const skillInsights: EventSkillSlotInsight[] = [];
  const bondDeltasBySlot = new Map<number, number>();
  const highlightedSkillIds = new Set<number>();

  if (d.highestStatDelta !== 0) {
    let hiIdx = 0;
    for (let i = 1; i < 5; i += 1) {
      if ((career.stats[i] ?? 0) > (career.stats[hiIdx] ?? 0)) hiIdx = i;
    }
    d.statDeltas[hiIdx] = (d.statDeltas[hiIdx] ?? 0) + d.highestStatDelta;
  }
  if (d.lowestStatDelta !== 0) {
    let loIdx = 0;
    for (let i = 1; i < 5; i += 1) {
      if ((career.stats[i] ?? 0) < (career.stats[loIdx] ?? 0)) loIdx = i;
    }
    d.statDeltas[loIdx] = (d.statDeltas[loIdx] ?? 0) + d.lowestStatDelta;
  }

  let utilityScore = 0;
  const gmTracker =
    career.scenarioTracker?.kind === 'grand_masters' ? career.scenarioTracker : null;
  const gmStrategy = params.gmStrategy ?? null;
  const redBurstSoon = Boolean(
    gmStrategy &&
    gmStrategy.readyColor === 'red' &&
    (gmStrategy.burstDirective === 'burst_now' ||
      gmStrategy.burstDirective === 'spend_energy_first')
  );
  const preSummerTurn =
    career.scenarioId === 5 &&
    (career.turn === 35 || career.turn === 36 || career.turn === 59 || career.turn === 60);

  if (d.gmFragments.length > 0 && gmTracker && gmStrategy) {
    const gmFragEval = evaluateGmEventFragments({
      fragmentColors: d.gmFragments,
      strategy: gmStrategy,
      fragments: gmTracker.fragments,
      readyToAbsorb: gmTracker.readyToAbsorb
    });
    utilityScore += gmFragEval.scoreDelta;
    for (const imp of gmFragEval.impacts) {
      impacts.push(imp);
    }
  }

  const nextMaxEnergy = Math.max(50, career.maxEnergy + d.maxEnergyDelta);
  if (d.maxEnergyDelta > 0) {
    utilityScore += d.maxEnergyDelta * 2.2;
    impacts.push({
      label: `Max E +${d.maxEnergyDelta}`,
      tone: 'positive',
      title: `Max energy increases from ${career.maxEnergy} to ${nextMaxEnergy}`
    });
  }
  if (d.energyDelta !== 0) {
    const rawAfter = career.energy + d.energyDelta;
    const clampedAfter = Math.max(0, Math.min(nextMaxEnergy, rawAfter));
    const effectiveEnergy = clampedAfter - career.energy;
    const wasted = Math.max(0, rawAfter - nextMaxEnergy);
    const lowEnergyBonus = career.energy <= 45 && effectiveEnergy > 0 ? 1.35 : 1.0;
    utilityScore += effectiveEnergy * 1.45 * lowEnergyBonus;
    if (d.energyDelta < 0 && clampedAfter <= 25) {
      utilityScore -= 10;
    }

    if (redBurstSoon && effectiveEnergy > 0 && career.energy >= 45) {
      utilityScore -= effectiveEnergy * 0.65;
    } else if (preSummerTurn && effectiveEnergy > 0 && career.energy < 65) {
      utilityScore += effectiveEnergy * 0.45;
    }

    if (wasted > 0) {
      impacts.push({
        label: `E ${career.energy}→${clampedAfter} (${wasted} wasted)`,
        tone: effectiveEnergy > 0 ? 'warning' : 'muted',
        title: `+${d.energyDelta} energy overflows ${nextMaxEnergy} cap by ${wasted}`
      });
    } else if (d.energyDelta < 0 && clampedAfter <= 25) {
      impacts.push({
        label: `E ${career.energy}→${clampedAfter} low!`,
        tone: 'negative',
        title: 'Drops energy into high training fail-rate range'
      });
    } else if (preSummerTurn && effectiveEnergy > 0 && career.energy < 65) {
      impacts.push({
        label: `E ${career.energy}→${clampedAfter} (Pre-Summer)`,
        tone: 'positive',
        title: 'No Ancestors dates during Summer Camp, enter Summer with energy'
      });
    } else {
      impacts.push({
        label: `E ${career.energy}→${clampedAfter}`,
        tone: d.energyDelta > 0 ? 'positive' : 'warning',
        title: `Energy changes by ${d.energyDelta > 0 ? `+${d.energyDelta}` : d.energyDelta}`
      });
    }
  }

  let effectiveMoodDelta = 0;
  if (d.moodDelta !== 0) {
    const clampedMood = Math.max(1, Math.min(5, career.mood + d.moodDelta));
    const effectiveMood = clampedMood - career.mood;
    effectiveMoodDelta = effectiveMood;
    if (d.moodDelta > 0 && effectiveMood === 0) {
      impacts.push({
        label: 'Mood maxed',
        tone: 'muted',
        title: 'Already at Great mood (5/5), so mood gain is wasted'
      });
    } else if (effectiveMood > 0) {
      const moodWeight = redBurstSoon ? 10 : 28;
      utilityScore += effectiveMood * moodWeight;
      impacts.push({
        label: redBurstSoon ? `Mood +${effectiveMood} (Red ready)` : `Mood +${effectiveMood}`,
        tone: redBurstSoon ? 'muted' : 'positive',
        title: redBurstSoon
          ? 'Darley (Red) Wisdom is ready and already grants +4 Mood on burst'
          : `Mood rises from ${career.mood}/5 to ${clampedMood}/5`
      });
    } else if (effectiveMood < 0) {
      utilityScore += effectiveMood * 36;
      impacts.push({
        label: `Mood ${effectiveMood}`,
        tone: 'negative',
        title: `Mood drops from ${career.mood}/5 to ${clampedMood}/5`
      });
    }
  }

  // 3. Stats & Rating Delta slot-in
  let statRatingDelta = 0;
  let wastedStatCap = 0;
  let effectiveStatSum = 0;
  const effectiveStatDeltas: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  for (let i = 0; i < 5; i += 1) {
    const rawDelta = d.statDeltas[i] ?? 0;
    if (rawDelta === 0) continue;
    const cur = career.stats[i] ?? 0;
    const cap = career.statCaps[i] ?? 1200;
    const next = Math.max(0, Math.min(cap, cur + rawDelta));
    const eff = next - cur;
    effectiveStatDeltas[i] = eff;
    effectiveStatSum += eff;
    if (rawDelta > 0 && cur + rawDelta > cap) {
      wastedStatCap += cur + rawDelta - cap;
    }
    statRatingDelta += statRatingScore(next) - statRatingScore(cur);
  }
  if (d.randomStatTotal !== 0) {
    effectiveStatSum += d.randomStatTotal;
    statRatingDelta += Math.round(d.randomStatTotal * 2.8);
  }
  if (d.lastTrainedStatDelta !== 0) {
    effectiveStatSum += d.lastTrainedStatDelta;
    statRatingDelta += Math.round(d.lastTrainedStatDelta * 2.8);
  }
  utilityScore += effectiveStatSum * 1.15;

  if (wastedStatCap > 0) {
    impacts.push({
      label: `Cap -${wastedStatCap} wasted`,
      tone: 'warning',
      title: `${wastedStatCap} stat points overflow current stat cap`
    });
  }

  // 4. Bond slot-in against live Deck & Bonds (including lowest-friendship targets 27..30)
  const earlyMultiplier = career.turn <= 30 ? 1.85 : career.turn <= 48 ? 1.2 : 0.7;
  const applyPartnerBondDelta = (partner: CareerDeckPartner, rawDelta: number): void => {
    let delta = rawDelta;
    if (delta > 0) {
      if (!partner.isSpecialNpc && career.hasCharming) delta += 2;
      if (
        partner.isSpecialNpc &&
        career.hasHotTopic &&
        (partner.charaId === 102 ||
          partner.charaId === 9002 ||
          partner.charaId === 103 ||
          partner.charaId === 9003)
      ) {
        delta += 2;
      }
    }
    const prevBond = Math.max(
      0,
      Math.min(100, partner.bond + (bondDeltasBySlot.get(partner.slot) ?? 0))
    );
    const nextBond = Math.max(0, Math.min(100, prevBond + delta));
    const actualDelta = nextBond - prevBond;
    if (actualDelta !== 0) {
      bondDeltasBySlot.set(partner.slot, (bondDeltasBySlot.get(partner.slot) ?? 0) + actualDelta);
    }

    const cutoff = partner.cutoff > 0 ? partner.cutoff : partner.isFriendOrGroup ? 60 : 80;
    const useful = actualDelta > 0 && prevBond < cutoff ? Math.min(cutoff, nextBond) - prevBond : 0;
    const unlocksRainbow =
      !partner.isSpecialNpc && !partner.isFriendOrGroup && prevBond < 80 && nextBond >= 80;
    const reachesCutoff = cutoff > 0 && prevBond < cutoff && nextBond >= cutoff;

    if (actualDelta > 0) {
      utilityScore += useful * 1.65 * earlyMultiplier + (actualDelta - useful) * 0.25;
      if (unlocksRainbow) {
        utilityScore += 16;
        impacts.push({
          label: `${partner.name.split(' ')[0]} ★Rainbow!`,
          tone: 'positive',
          title: `${partner.name}: Bond ${prevBond}→${nextBond} unlocks Rainbow training`
        });
      } else if (reachesCutoff) {
        utilityScore += 10;
        impacts.push({
          label: `${partner.name.split(' ')[0]} ★${cutoff}+`,
          tone: 'positive',
          title: `${partner.name}: Bond ${prevBond}→${nextBond} hits target cutoff ${cutoff}`
        });
      } else if (prevBond >= 100) {
        impacts.push({
          label: `${partner.name.split(' ')[0]} maxed`,
          tone: 'muted',
          title: `${partner.name} is already at 100 bond`
        });
      }
    } else if (actualDelta < 0) {
      utilityScore += actualDelta * 2.0;
    }
  };

  for (const bd of d.bondDeltas) {
    const partner = matchDeckPartner(bd.charaId, career.deckPartners, catalog);
    if (!partner) continue;
    applyPartnerBondDelta(partner, bd.delta);
  }

  for (const lbd of d.lowestBondDeltas) {
    const excluded =
      lbd.excludeCharaId !== null
        ? matchDeckPartner(lbd.excludeCharaId, career.deckPartners, catalog)
        : null;
    const candidates = career.deckPartners
      .filter((p) => !p.isSpecialNpc && (!excluded || p.slot !== excluded.slot))
      .sort(
        (a, b) =>
          a.bond +
            (bondDeltasBySlot.get(a.slot) ?? 0) -
            (b.bond + (bondDeltasBySlot.get(b.slot) ?? 0)) || a.slot - b.slot
      );
    for (const target of candidates.slice(0, lbd.count)) {
      applyPartnerBondDelta(target, lbd.delta);
    }
  }

  const learnedSet = new Set(career.learnedSkills.map((s) => s.skillId));
  const learnedMaxRarityByGroup = new Map<number, number>();
  const learnedMaxRateByGroupRarity = new Map<string, number>();
  const eventSkillGroupOf = (id: number, info: SkillData | undefined): number => {
    if (info?.groupId && info.groupId > 0) return info.groupId;
    if (info && id >= 200000 && id < 300000) return Math.floor(id / 10);
    return 0;
  };
  for (const sk of career.learnedSkills) {
    const skInfo = catalog.skills.get(sk.skillId);
    if (!skInfo) continue;
    const g = eventSkillGroupOf(sk.skillId, skInfo);
    if (g <= 0 || skInfo.rarity <= 0) continue;
    learnedMaxRarityByGroup.set(g, Math.max(learnedMaxRarityByGroup.get(g) ?? 0, skInfo.rarity));
    if (skInfo.groupRate && skInfo.groupRate > 0) {
      const key = `${g}:${skInfo.rarity}`;
      learnedMaxRateByGroupRarity.set(
        key,
        Math.max(learnedMaxRateByGroupRarity.get(key) ?? 0, skInfo.groupRate)
      );
    }
  }
  const isEventSkillOwned = (skillId: number, info: SkillData | undefined): boolean => {
    if (learnedSet.has(skillId)) return true;
    const g = eventSkillGroupOf(skillId, info);
    const rarityNum = info?.rarity ?? 0;
    if (g <= 0 || rarityNum <= 0) return false;
    if ((learnedMaxRarityByGroup.get(g) ?? 0) > rarityNum) return true;
    if (
      Boolean(info?.groupRate && info.groupRate > 0) &&
      (learnedMaxRateByGroupRarity.get(`${g}:${rarityNum}`) ?? 0) > (info?.groupRate ?? 0)
    ) {
      return true;
    }
    return false;
  };
  const hintMap = new Map<number, PlannedSkillHintInput>();
  for (const h of career.skillHints) {
    hintMap.set(h.skillId, { ...h });
  }

  let directSkillRatingGain = 0;
  let spSavedTotal = 0;
  let hintsChanged = false;
  const skillHintUpgrades: EventSkillHintUpgrade[] = [];

  for (const sg of d.skillGains) {
    const info = catalog.skills.get(sg.skillId);
    const inherited = sg.skillId >= 900000 && sg.skillId < 1000000;
    const rarity = skillRarity(info, inherited);
    const name = info?.name ?? `Skill ${sg.skillId}`;
    const alreadyOwned = isEventSkillOwned(sg.skillId, info);
    const existingHint = hintMap.get(sg.skillId);
    const currentHintLevel = existingHint?.hintLevel ?? 0;
    const nextHintLevel = sg.directGain
      ? currentHintLevel
      : Math.min(5, currentHintLevel + Math.max(1, sg.hintDelta));

    const baseCost = estimateBaseCostForSkill(rarity, info);
    const oldCost =
      currentHintLevel > 0
        ? discountedSkillCost(baseCost, currentHintLevel, career.hasFastLearner)
        : baseCost;
    const newCost = discountedSkillCost(baseCost, nextHintLevel, career.hasFastLearner);
    const spSaved =
      !alreadyOwned && !sg.directGain && currentHintLevel > 0 ? Math.max(0, oldCost - newCost) : 0;

    const { multiplier, match } = skillAptitudeAssessment(info, career.rawAptitudes);
    const baseRating =
      info?.gradeValue !== undefined && info.gradeValue !== 0
        ? info.gradeValue
        : estimateBaseSkillRating(rarity, name);
    const ratingPoints = Math.round(baseRating * multiplier);
    const ptsPerSp = newCost > 0 ? Math.round((ratingPoints / newCost) * 100) / 100 : 0;

    const role = params.target?.roleOf(sg.skillId, info) ?? null;
    const roleValue = role ? TARGET_ROLE_VALUE[role] : 1;
    const isWanted = roleValue > 0;

    let slotTag: string;
    let slotTone: EventSkillSlotInsight['slotTone'];

    if (alreadyOwned) {
      slotTag = 'Owned';
      slotTone = 'muted';
    } else if (sg.directGain) {
      hintMap.delete(sg.skillId);
      learnedSet.add(sg.skillId);
      if (isWanted) directSkillRatingGain += Math.max(0, ratingPoints);
      utilityScore += Math.max(10, ratingPoints * 0.16) * roleValue;
      slotTag = ratingPoints > 0 ? `Free +${ratingPoints} Eval` : 'Learned';
      if (role === 'off-target') slotTag += ', Off target';
      slotTone = isWanted ? 'success' : 'muted';
      skillHintUpgrades.push({ skillId: sg.skillId, hintLevel: nextHintLevel, directGain: true });
    } else if (currentHintLevel >= 5) {
      slotTag = 'Hint Lv.5 Max';
      slotTone = 'muted';
    } else if (currentHintLevel > 0) {
      if (isWanted) {
        hintsChanged = true;
        spSavedTotal += spSaved;
        hintMap.set(sg.skillId, {
          ...existingHint!,
          hintLevel: nextHintLevel
        });
      }
      const targetLabel = role === 'off-target' ? ', Off target' : '';
      slotTag = `Hint Lv.${currentHintLevel} -> Lv.${nextHintLevel} (-${spSaved} SP${targetLabel})`;
      slotTone =
        isWanted && match !== 'mismatch' ? 'success' : skillOfferTone({ isWanted, match, rarity });
      utilityScore += (spSaved * 0.45 + (match === 'match' ? 8 : 3)) * roleValue;
      skillHintUpgrades.push({ skillId: sg.skillId, hintLevel: nextHintLevel, directGain: false });
    } else {
      if (isWanted) {
        hintsChanged = true;
        hintMap.set(sg.skillId, {
          skillId: sg.skillId,
          name,
          icon: skillIcon(info?.icon),
          hintLevel: nextHintLevel,
          rarity,
          skillData: info
        });
      }
      slotTag = `New Hint Lv.${nextHintLevel} (${newCost} SP${skillFitLabel(role, match)})`;
      slotTone = skillOfferTone({ isWanted, match, rarity });
      const goldMult = rarity === 'gold' || rarity === 'evolved' ? 1.55 : 1.0;
      const fitMult = match === 'match' ? 1.25 : match === 'mismatch' ? 0.35 : 0.85;
      utilityScore += Math.max(4, ptsPerSp * 8.5 * goldMult * fitMult) * roleValue;
      skillHintUpgrades.push({ skillId: sg.skillId, hintLevel: nextHintLevel, directGain: false });
    }

    highlightedSkillIds.add(sg.skillId);
    skillInsights.push({
      skillId: sg.skillId,
      name,
      icon: skillIcon(info?.icon),
      rarity,
      levelLabel: sg.directGain ? 'Gain' : `Hint +${sg.hintDelta}`,
      directGain: sg.directGain,
      alreadyOwned,
      currentHintLevel,
      nextHintLevel,
      spCost: newCost,
      spSaved,
      ratingPoints,
      ptsPerSp,
      aptitudeMatch: match,
      slotTag,
      slotTone
    });
  }

  for (const fg of d.futureChainSkillGains) {
    const info = catalog.skills.get(fg.skillId);
    const inherited = fg.skillId >= 900000 && fg.skillId < 1000000;
    const rarity = skillRarity(info, inherited);
    const name = info?.name ?? `Skill ${fg.skillId}`;
    const alreadyOwned = isEventSkillOwned(fg.skillId, info);
    const existingHint = hintMap.get(fg.skillId);
    const currentHintLevel = existingHint?.hintLevel ?? 0;
    const nextHintLevel = Math.min(5, currentHintLevel + 1);
    const baseCost = estimateBaseCostForSkill(rarity, info);
    const newCost = discountedSkillCost(baseCost, nextHintLevel, career.hasFastLearner);
    const { multiplier, match } = skillAptitudeAssessment(info, career.rawAptitudes);
    const baseRating =
      info?.gradeValue !== undefined && info.gradeValue !== 0
        ? info.gradeValue
        : estimateBaseSkillRating(rarity, name);
    const ratingPoints = Math.round(baseRating * multiplier);
    const ptsPerSp = newCost > 0 ? Math.round((ratingPoints / newCost) * 100) / 100 : 0;

    const role = params.target?.roleOf(fg.skillId, info) ?? null;
    const roleValue = role ? TARGET_ROLE_VALUE[role] : 1;
    const isWanted = roleValue > 0;

    let slotTag: string;
    let slotTone: EventSkillSlotInsight['slotTone'];
    if (alreadyOwned) {
      slotTag = 'Owned';
      slotTone = 'muted';
    } else {
      slotTag = `Chain #${fg.chainStep} (${newCost} SP${skillFitLabel(role, match)})`;
      slotTone = skillOfferTone({ isWanted, match, rarity });
      const goldMult = rarity === 'gold' || rarity === 'evolved' ? 1.5 : 0.9;
      const fitMult = match === 'match' ? 1.15 : match === 'mismatch' ? 0.3 : 0.8;
      utilityScore += Math.max(3, ptsPerSp * 6.5 * goldMult * fitMult) * roleValue;
    }

    highlightedSkillIds.add(fg.skillId);
    skillInsights.push({
      skillId: fg.skillId,
      name,
      icon: skillIcon(info?.icon),
      rarity,
      levelLabel: `Chain ${fg.chainStep}`,
      directGain: false,
      alreadyOwned,
      currentHintLevel,
      nextHintLevel,
      spCost: newCost,
      spSaved: 0,
      ratingPoints,
      ptsPerSp,
      aptitudeMatch: match,
      slotTag,
      slotTone
    });
  }

  // Exact SP Planner ceiling delta when SP or hints change
  let spCeilingDelta = 0;
  if (d.spDelta !== 0) {
    utilityScore += d.spDelta * 0.65;
  }
  if (params.spPlan && (d.spDelta !== 0 || hintsChanged || directSkillRatingGain > 0)) {
    const nextSpBudget = Math.max(0, career.skillPoints + d.spDelta);
    const nextHints = [...hintMap.values()];
    const nextPlan = solveSpKnapsack({
      budget: nextSpBudget,
      floorScore: career.ratingFloor + directSkillRatingGain,
      hasFastLearner: career.hasFastLearner,
      aptitudes: career.rawAptitudes,
      hints: nextHints,
      strategy: params.spStrategy,
      sortBy: params.spSort,
      lockedIds: params.lockedSkillIds,
      avoidedIds: params.avoidedSkillIds,
      explorerPointsBySkillId: params.explorerPointsBySkillId
    });
    if (!params.spPlan.estimatedFromBank && nextPlan.estimatedFromBank) {
      spCeilingDelta = career.ratingFloor + directSkillRatingGain - params.spPlan.ceilingScore;
    } else if (params.spPlan.estimatedFromBank && !nextPlan.estimatedFromBank) {
      const bankRate = career.hasFastLearner ? 2.45 : 2.2;
      const bankFloorDelta = directSkillRatingGain + Math.round(d.spDelta * bankRate);
      spCeilingDelta = Math.max(bankFloorDelta, nextPlan.ceilingScore - params.spPlan.ceilingScore);
    } else {
      spCeilingDelta = nextPlan.ceilingScore - params.spPlan.ceilingScore;
    }
    if (spCeilingDelta > 0) {
      utilityScore += spCeilingDelta * 0.08;
    }
  }

  const totalRatingImpact = statRatingDelta + spCeilingDelta;
  if (totalRatingImpact >= 35) {
    impacts.push({
      label: `+${totalRatingImpact} Eval pts`,
      tone: 'info',
      title: `Estimated rating ceiling impact (stats ${statRatingDelta >= 0 ? `+${statRatingDelta}` : statRatingDelta}, SP/skills ${spCeilingDelta >= 0 ? `+${spCeilingDelta}` : spCeilingDelta})`
    });
  } else if (spSavedTotal > 0) {
    impacts.push({
      label: `Saves ${spSavedTotal} SP`,
      tone: 'positive',
      title: 'Discount on hints already in your SP Planner'
    });
  }

  // 6. Fans slot-in
  if (d.fanDelta > 0) {
    if (career.nextRaceFanDeficit > 0 && d.fanDelta >= career.nextRaceFanDeficit) {
      utilityScore += 18;
      impacts.push({
        label: 'Clears Fan Gate',
        tone: 'positive',
        title: `+${d.fanDelta.toLocaleString('en-US')} fans clears your +${career.nextRaceFanDeficit.toLocaleString('en-US')} fan deficit`
      });
    } else {
      utilityScore += Math.min(8, d.fanDelta / 400);
    }
  }

  // 7. Conditions & Chain End slot-in
  const activeBadConds = career.conditions.filter((c) => BAD_CONDITION_IDS.has(c.id));
  let hasBadConditionRisk = false;

  for (const note of d.preventedNotes) {
    impacts.push({
      label: note,
      tone: 'positive',
      title: 'Prevented by an active condition on your trainee'
    });
  }

  for (const cid of d.gainedConditions) {
    const cname = catalog.conditions?.get(cid) ?? `Condition #${cid}`;
    if (BAD_CONDITION_IDS.has(cid)) {
      hasBadConditionRisk = true;
      utilityScore -= 38;
      impacts.push({
        label: `Risk: ${cname}`,
        tone: 'negative',
        title: `May inflict negative status ${cname}`
      });
    } else if (GOOD_CONDITION_IDS.has(cid)) {
      if (activeCondIds.has(cid)) {
        impacts.push({
          label: `${cname} owned`,
          tone: 'muted',
          title: `Already active on trainee`
        });
      } else {
        const earlyFactor = Math.max(
          0.5,
          (career.maxTurns - career.turn) / Math.max(1, career.maxTurns)
        );
        const baseVal = cid === 7 || cid === 8 ? 55 : 32;
        utilityScore += baseVal * (0.6 + 0.8 * earlyFactor);
        impacts.push({
          label: `+${cname}`,
          tone: 'positive',
          title: `High-value career buff (${cname})`
        });
      }
    }
  }

  if (d.curesAllBad || d.curesRandomBadCount > 0 || d.curedConditions.length > 0) {
    const matchedBad =
      d.curesAllBad || d.curesRandomBadCount > 0
        ? activeBadConds
        : activeBadConds.filter((c) => d.curedConditions.includes(c.id));
    if (matchedBad.length > 0) {
      const cureWeight = d.curesAllBad ? 52 : 42;
      utilityScore += matchedBad.length * cureWeight;
      impacts.push({
        label: `Cures ${matchedBad[0]!.label}`,
        tone: 'positive',
        title: 'Removes an active negative condition without spending an Infirmary turn'
      });
    } else if (
      d.curesAllBad &&
      career.scenarioId === 5 &&
      career.turn < 66 &&
      (params.choiceCount ?? 0) >= 2
    ) {
      utilityScore -= 8;
      impacts.push({
        label: 'Save cure for debuffs',
        tone: 'muted',
        title:
          'No active debuff: save cure-all outings (like Godolphin) for negative conditions when possible'
      });
    } else {
      impacts.push({
        label: 'No debuff',
        tone: 'muted',
        title: 'Trainee currently has no matching negative condition to cure'
      });
    }
  }

  if (d.unlocksRecreationCharaId !== null) {
    utilityScore += 32;
    impacts.push({
      label: 'Unlocks Date',
      tone: 'positive',
      title: 'Unlocks friend/group recreation outings'
    });
  }

  if (d.endsChain) {
    const earlyChain = isEarlyChainStep(params.chainStepLabel);
    utilityScore -= earlyChain ? 45 : 18;
    impacts.push({
      label: earlyChain ? 'Ends Chain Early!' : 'Ends Chain',
      tone: 'negative',
      title: earlyChain
        ? 'Terminates this support chain before the final reward (often a Gold skill)'
        : 'Ends the event chain'
    });
  }

  const hasStatPreview = effectiveStatDeltas.some((v) => v !== 0);
  const preview: EventChoiceHoverPreview = {
    energyDelta: d.energyDelta !== 0 ? d.energyDelta : null,
    spDelta: d.spDelta !== 0 ? d.spDelta : null,
    moodDelta: effectiveMoodDelta !== 0 ? effectiveMoodDelta : null,
    statDeltas: hasStatPreview ? effectiveStatDeltas : null,
    bondDeltasBySlot,
    highlightedSkillIds,
    ...(skillHintUpgrades.length > 0 ? { skillHintUpgrades } : {})
  };

  return {
    branchIndex: params.branchIndex,
    items,
    skillInsights,
    impacts: impacts.slice(0, 4),
    utilityScore: Math.round(utilityScore),
    endsChain: d.endsChain,
    hasBadConditionRisk,
    spCeilingDelta,
    statRatingDelta,
    preview
  };
}

export function analyzeEventChoicesForCareer(params: {
  choices: readonly ChoiceRewardOptionPayload[];
  career: EventSlotInCareerContext;
  spPlan: SpPlannerResult | null;
  spStrategy: SpPlannerStrategy;
  spSort: SpPlannerSort;
  lockedSkillIds?: ReadonlySet<number>;
  avoidedSkillIds?: ReadonlySet<number>;
  explorerPointsBySkillId?: ReadonlyMap<number, SkillPoint> | null;
  catalog: EventSlotInCatalogContext;
  chainStepLabel?: string | null;
  /** The active setup. Leave it out to rate skills by the aptitudes of the trainee only. */
  target?: CareerTarget | null;
}): AnalyzedEventChoice[] {
  const gmTracker =
    params.career.scenarioTracker?.kind === 'grand_masters' ? params.career.scenarioTracker : null;
  const gmStrategy: GmStrategyPlan | null = gmTracker
    ? (() => {
        const ancestorsPartner = params.career.deckPartners.find((p) => isAncestorsDeckPartner(p));
        const ancestorsDatesDone = ancestorsPartner?.groupOutingSteps
          ? ancestorsPartner.groupOutingSteps.reduce((sum, step) => sum + step, 0)
          : 0;
        return planGrandMastersStrategy({
          turn: params.career.turn,
          energy: params.career.energy,
          maxEnergy: params.career.maxEnergy,
          mood: params.career.mood,
          goddessLevels: gmTracker.goddessLevels,
          fragments: gmTracker.fragments,
          readyToAbsorb: gmTracker.readyToAbsorb,
          resolvedWisdomColor: gmTracker.resolvedWisdomColor,
          activeGoddessColor: activeGoddessColorFromLabelOrIds({
            activeEffectLabel: gmTracker.activeEffectLabel
          }),
          raceBonusPct: params.career.raceBonusPct ?? 0,
          hasAncestors: Boolean(ancestorsPartner),
          ancestorsDatesDone,
          hasNegativeCondition: Boolean(params.career.hasNegativeCondition),
          actionShards: gmTracker.duel?.actionShards
        });
      })()
    : null;

  const analyzed: AnalyzedEventChoice[] = params.choices.map((choice) => {
    const branches = choice.branches.map((branch) =>
      analyzeBranch({
        branchIndex: branch.branch_index,
        gains: branch.gains,
        career: params.career,
        spPlan: params.spPlan,
        spStrategy: params.spStrategy,
        spSort: params.spSort,
        lockedSkillIds: params.lockedSkillIds,
        avoidedSkillIds: params.avoidedSkillIds,
        explorerPointsBySkillId: params.explorerPointsBySkillId,
        catalog: params.catalog,
        chainStepLabel: params.chainStepLabel,
        choiceCount: params.choices.length,
        gmStrategy,
        target: params.target
      })
    );

    const isRng = branches.length > 1;
    const avgScore =
      branches.length > 0
        ? branches.reduce((sum, b) => sum + b.utilityScore, 0) / branches.length
        : 0;
    const minScore = branches.length > 0 ? Math.min(...branches.map((b) => b.utilityScore)) : 0;
    const riskAdjustedScore = isRng
      ? Math.round(avgScore + Math.min(0, minScore) * 0.25)
      : Math.round(avgScore);
    const primary = branches[0];
    const endsChain = branches.some((b) => b.endsChain);

    return {
      choiceNumber: choice.choice_number,
      branches,
      utilityScore: riskAdjustedScore,
      isRecommended: false,
      isRng,
      verdictBadge: null,
      endsChain,
      preview: primary?.preview ?? {
        energyDelta: null,
        spDelta: null,
        statDeltas: null,
        bondDeltasBySlot: new Map(),
        highlightedSkillIds: new Set()
      }
    };
  });

  if (analyzed.length >= 2) {
    const sorted = [...analyzed].sort((a, b) => b.utilityScore - a.utilityScore);
    const best = sorted[0]!;
    const second = sorted[1]!;
    if (best.utilityScore - second.utilityScore >= 3) {
      best.isRecommended = true;
      best.verdictBadge = 'REC';
    }
  }

  return analyzed;
}

export function buildPreviewSpPlan(params: {
  career: {
    skillPoints: number;
    ratingFloor: number;
    hasFastLearner: boolean;
    rawAptitudes: RawAptitudeValues | null;
    learnedSkills: ReadonlyArray<{ skillId: number }>;
    skillHints: readonly PlannedSkillHintInput[];
  };
  skillsCatalog: ReadonlyMap<number, SkillData>;
  spDelta?: number | null;
  skillHintUpgrades?: readonly EventSkillHintUpgrade[] | null;
  strategy: SpPlannerStrategy;
  sortBy: SpPlannerSort;
  lockedIds?: ReadonlySet<number>;
  avoidedIds?: ReadonlySet<number>;
  explorerPointsBySkillId?: ReadonlyMap<number, SkillPoint> | null;
}): SpPlannerResult {
  const learnedSet = new Set(params.career.learnedSkills.map((s) => s.skillId));
  const hintMap = new Map<number, PlannedSkillHintInput>();
  for (const h of params.career.skillHints) {
    hintMap.set(h.skillId, { ...h });
  }

  let directSkillRatingGain = 0;
  for (const upg of params.skillHintUpgrades ?? []) {
    if (learnedSet.has(upg.skillId)) continue;
    const info = params.skillsCatalog.get(upg.skillId);
    const inherited = upg.skillId >= 900000 && upg.skillId < 1000000;
    const rarity = skillRarity(info, inherited);
    const name = info?.name ?? `Skill ${upg.skillId}`;
    if (upg.directGain) {
      hintMap.delete(upg.skillId);
      learnedSet.add(upg.skillId);
      const { multiplier } = skillAptitudeAssessment(info, params.career.rawAptitudes);
      const baseRating =
        info?.gradeValue !== undefined && info.gradeValue !== 0
          ? info.gradeValue
          : estimateBaseSkillRating(rarity, name);
      directSkillRatingGain += Math.max(0, Math.round(baseRating * multiplier));
    } else {
      const existing = hintMap.get(upg.skillId);
      const nextLevel = Math.min(5, Math.max(existing?.hintLevel ?? 0, upg.hintLevel));
      if (existing) {
        hintMap.set(upg.skillId, { ...existing, hintLevel: nextLevel });
      } else {
        hintMap.set(upg.skillId, {
          skillId: upg.skillId,
          name,
          icon: skillIcon(info?.icon),
          hintLevel: nextLevel,
          rarity,
          skillData: info
        });
      }
    }
  }

  return solveSpKnapsack({
    budget: Math.max(0, params.career.skillPoints + (params.spDelta ?? 0)),
    floorScore: params.career.ratingFloor + directSkillRatingGain,
    hasFastLearner: params.career.hasFastLearner,
    aptitudes: params.career.rawAptitudes,
    hints: [...hintMap.values()],
    strategy: params.strategy,
    sortBy: params.sortBy,
    lockedIds: params.lockedIds,
    avoidedIds: params.avoidedIds,
    explorerPointsBySkillId: params.explorerPointsBySkillId
  });
}

export const SAMPLE_LIVE_EVENT: LiveCareerEventPayload = {
  capture_id: 'sample-event-kitasan-2',
  turn: 36,
  card_id: 100601,
  scenario_id: 5,
  story_id: 830028002,
  event_id: 830028002,
  support_card_id: 30028,
  chara_id: 1068,
  choice_count: 2,
  choice_numbers: [1, 2]
};

export const SAMPLE_LIVE_EVENT_EFFECTS: LiveEventEffectsPayload = {
  story_id: 830028002,
  cached: false,
  choices: [
    {
      choice_number: 1,
      branches: [
        {
          branch_index: 0,
          gains: [
            { display_id: 1, effect_value_0: 1, effect_value_1: 15, effect_value_2: 0 },
            { display_id: 1, effect_value_0: 3, effect_value_1: 10, effect_value_2: 0 },
            { display_id: 6, effect_value_0: 200332, effect_value_1: 2, effect_value_2: 0 },
            { display_id: 4, effect_value_0: 1068, effect_value_1: 5, effect_value_2: 0 }
          ]
        }
      ]
    },
    {
      choice_number: 2,
      branches: [
        {
          branch_index: 0,
          gains: [
            { display_id: 1, effect_value_0: 10, effect_value_1: 25, effect_value_2: 0 },
            { display_id: 1, effect_value_0: 20, effect_value_1: 1, effect_value_2: 0 },
            { display_id: 12, effect_value_0: 0, effect_value_1: 0, effect_value_2: 0 }
          ]
        }
      ]
    }
  ]
};
