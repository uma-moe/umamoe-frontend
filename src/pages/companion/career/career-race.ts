import type { AptitudeGradeValue } from '@/components/game/AptitudeGrade.svelte';
import type { RaceGrade } from '@/components/game/race-types';
import type { RaceProgramEntry, RaceYear } from '@/lib/game-data/racing/races';
import type { RawAptitudeValues } from './career-planner';
import type { MasterSupportCardEffects, MasterSupportEffectRow } from './local-master';

export const SUPPORT_EFFECT_TRAINING_EFF = 8;
export const SUPPORT_EFFECT_RACE_BONUS = 15;
export const SUPPORT_EFFECT_FAN_BONUS = 16;
export const SUPPORT_EFFECT_HINT_LEVELS = 17;
export const SUPPORT_EFFECT_HINT_FREQ = 18;
export const SUPPORT_EFFECT_SPECIALTY_PRIORITY = 19;
export const SUPPORT_EFFECT_EVENT_RECOVERY = 25;
export const SUPPORT_EFFECT_EVENT_EFF = 26;

const EFFECT_LEVEL_ANCHORS = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50] as const;

export interface SupportCardPassiveBonuses {
  supportCardId: number;
  level: number;
  levelExact: boolean;
  raceBonusPct: number;
  fanBonusPct: number;
  trainingEffectPct: number;
  hintLevelBonus: number;
  eventRecoveryPct: number;
  eventEffectivenessPct: number;
}

export interface RaceBonusBreakpoint {
  targetPct: number;
  deficitPct: number;
  benefit: string;
}

export interface CareerDeckBonuses {
  hasMasterData: boolean;
  raceBonusPct: number;
  fanBonusPct: number;
  trainingEffectPct: number;
  nextRaceBreakpoint: RaceBonusBreakpoint | null;
  perCard: ReadonlyMap<number, SupportCardPassiveBonuses>;
}

export interface CareerRaceRewardEstimate {
  isGoal: boolean;
  isAllStats: boolean;
  statPerType: number;
  totalStats: number;
  statLabel: string;
  spGain: number;
  fanGain: number | null;
  energyDelta: number;
  hintChancePct: number | null;
  hasG1Spark: boolean;
  clearsFanGate: boolean;
  evScore: number;
}

export interface CareerOptionalRaceToday {
  programId: number;
  name: string;
  shortName: string;
  grade: RaceGrade;
  image?: string;
  distanceMeters: number | null;
  distanceLabel: 'Sprint' | 'Mile' | 'Medium' | 'Long' | null;
  groundLabel: 'Turf' | 'Dirt' | null;
  distanceGrade: AptitudeGradeValue | null;
  groundGrade: AptitudeGradeValue | null;
  aptitudeFit: 'ideal' | 'playable' | 'mismatch';
  needFanCount: number;
  fanDeficit: number;
  eligible: boolean;
  fillyOnly: boolean;
  hasG1Spark: boolean;
  reward: CareerRaceRewardEstimate;
}

const RACE_BONUS_BREAKPOINTS: ReadonlyArray<{ targetPct: number; benefit: string }> = [
  { targetPct: 34, benefit: 'Goal races +3→+4 all stats (+5 total)' },
  { targetPct: 50, benefit: 'G1 optional +10→+15 stat (+67 SP)' },
  { targetPct: 67, benefit: 'Goal races +4→+5 all stats (+5 total)' },
  { targetPct: 100, benefit: 'Double base race stats & SP' }
];

export function maxSupportCardLevel(rarity: number, limitBreak: number): number {
  const lb = Math.max(0, Math.min(4, Math.trunc(limitBreak)));
  if (rarity === 1) return 20 + lb * 5;
  if (rarity === 2) return 25 + lb * 5;
  return 30 + lb * 5;
}

export function resolveSupportCardLevel(params: {
  rarity: number;
  limitBreak: number | null;
  exp: number | null;
  levelsMap?: ReadonlyMap<number, number[]>;
}): { level: number; exact: boolean } {
  const rarity = params.rarity === 1 || params.rarity === 2 ? params.rarity : 3;
  const lb = params.limitBreak ?? 0;
  const cap = maxSupportCardLevel(rarity, lb);
  const thresholds = params.levelsMap?.get(rarity);
  if (params.exp !== null && params.exp >= 0 && thresholds && thresholds.length > 0) {
    let level = 1;
    for (let i = 0; i < thresholds.length; i += 1) {
      if (params.exp >= thresholds[i]!) {
        level = i + 1;
      } else {
        break;
      }
    }
    return { level: Math.max(1, Math.min(cap, level)), exact: true };
  }
  return { level: cap, exact: false };
}

export function evaluateSupportCardEffect(row: MasterSupportEffectRow, level: number): number {
  const values = row.values;
  if (!values || values.length === 0) return 0;

  let prevLv = -1;
  let prevVal = -1;
  let nextLv = -1;
  let nextVal = -1;

  for (let i = 0; i < EFFECT_LEVEL_ANCHORS.length && i < values.length; i += 1) {
    const anchorLv = EFFECT_LEVEL_ANCHORS[i]!;
    const rawVal = values[i]!;
    if (rawVal < 0) continue;

    if (anchorLv === level) {
      return rawVal;
    }
    if (anchorLv < level) {
      prevLv = anchorLv;
      prevVal = rawVal;
    } else if (nextLv < 0) {
      nextLv = anchorLv;
      nextVal = rawVal;
      break;
    }
  }

  if (prevLv < 0) {
    return 0;
  }
  if (nextLv < 0) {
    return prevVal;
  }
  return Math.floor(prevVal + ((nextVal - prevVal) * (level - prevLv)) / (nextLv - prevLv));
}

export function computeCardPassiveBonuses(params: {
  supportCardId: number;
  effectsData: MasterSupportCardEffects;
  limitBreak: number | null;
  exp: number | null;
  levelsMap?: ReadonlyMap<number, number[]>;
}): SupportCardPassiveBonuses {
  const { level, exact } = resolveSupportCardLevel({
    rarity: params.effectsData.rarity,
    limitBreak: params.limitBreak,
    exp: params.exp,
    levelsMap: params.levelsMap
  });

  let raceBonusPct = 0;
  let fanBonusPct = 0;
  let trainingEffectPct = 0;
  let hintLevelBonus = 0;
  let eventRecoveryPct = 0;
  let eventEffectivenessPct = 0;

  const addEffect = (type: number, value: number) => {
    if (value <= 0) return;
    if (type === SUPPORT_EFFECT_RACE_BONUS) raceBonusPct += value;
    else if (type === SUPPORT_EFFECT_FAN_BONUS) fanBonusPct += value;
    else if (type === SUPPORT_EFFECT_TRAINING_EFF) trainingEffectPct += value;
    else if (type === SUPPORT_EFFECT_HINT_LEVELS) hintLevelBonus += value;
    else if (type === SUPPORT_EFFECT_EVENT_RECOVERY) eventRecoveryPct += value;
    else if (type === SUPPORT_EFFECT_EVENT_EFF) eventEffectivenessPct += value;
  };

  for (const row of params.effectsData.effects) {
    addEffect(row.effectType, evaluateSupportCardEffect(row, level));
  }

  const uniq = params.effectsData.uniqueEffect;
  if (uniq && level >= uniq.lv) {
    addEffect(uniq.type0, uniq.value0);
    addEffect(uniq.type1, uniq.value1);
  }

  return {
    supportCardId: params.supportCardId,
    level,
    levelExact: exact,
    raceBonusPct,
    fanBonusPct,
    trainingEffectPct,
    hintLevelBonus,
    eventRecoveryPct,
    eventEffectivenessPct
  };
}

export function computeDeckBonuses(params: {
  deckSlots: ReadonlyArray<{
    slot: number;
    supportCardId: number;
    limitBreak: number | null;
    exp: number | null;
  }>;
  supportCardEffects?: ReadonlyMap<number, MasterSupportCardEffects>;
  supportCardLevels?: ReadonlyMap<number, number[]>;
}): CareerDeckBonuses {
  const perCard = new Map<number, SupportCardPassiveBonuses>();
  let raceBonusPct = 0;
  let fanBonusPct = 0;
  let trainingEffectPct = 0;
  let hasMasterData = false;

  if (params.supportCardEffects && params.supportCardEffects.size > 0) {
    for (const slot of params.deckSlots) {
      if (slot.supportCardId <= 0) continue;
      const eff = params.supportCardEffects.get(slot.supportCardId);
      if (!eff) continue;
      hasMasterData = true;
      const card = computeCardPassiveBonuses({
        supportCardId: slot.supportCardId,
        effectsData: eff,
        limitBreak: slot.limitBreak,
        exp: slot.exp,
        levelsMap: params.supportCardLevels
      });
      perCard.set(slot.supportCardId, card);
      raceBonusPct += card.raceBonusPct;
      fanBonusPct += card.fanBonusPct;
      trainingEffectPct += card.trainingEffectPct;
    }
  }

  let nextRaceBreakpoint: RaceBonusBreakpoint | null = null;
  for (const bp of RACE_BONUS_BREAKPOINTS) {
    if (raceBonusPct < bp.targetPct) {
      nextRaceBreakpoint = {
        targetPct: bp.targetPct,
        deficitPct: bp.targetPct - raceBonusPct,
        benefit: bp.benefit
      };
      break;
    }
  }

  return {
    hasMasterData,
    raceBonusPct,
    fanBonusPct,
    trainingEffectPct,
    nextRaceBreakpoint,
    perCard
  };
}

function scaleByBonusPct(base: number, bonusPct: number): number {
  const safeBonus = Math.max(0, Math.trunc(bonusPct));
  return Math.floor((base * (100 + safeBonus)) / 100);
}

export function computeRaceRewardEstimate(params: {
  grade: RaceGrade;
  isGoal: boolean;
  isDebut?: boolean;
  finaleStage?: 'qualifiers' | 'semifinals' | 'finals' | null;
  baseFans?: number | null;
  raceBonusPct: number;
  fanBonusPct: number;
  ground?: number | null;
  nextFanDeficit?: number;
  hasG1Spark?: boolean;
}): CareerRaceRewardEstimate {
  const bonus = Math.max(0, Math.trunc(params.raceBonusPct));
  const fanBonus = Math.max(0, Math.trunc(params.fanBonusPct));

  let isAllStats = false;
  let baseStat = 8;
  let baseSp = 35;
  let defaultFans: number | null = null;
  const energyDelta = -15;

  if (params.finaleStage === 'finals') {
    isAllStats = true;
    baseStat = 10;
    baseSp = 80;
    defaultFans = 30000;
  } else if (params.finaleStage === 'semifinals') {
    isAllStats = true;
    baseStat = 10;
    baseSp = 60;
    defaultFans = 10000;
  } else if (params.finaleStage === 'qualifiers') {
    isAllStats = true;
    baseStat = 10;
    baseSp = 40;
    defaultFans = 7000;
  } else if (params.isDebut) {
    isAllStats = true;
    baseStat = 3;
    baseSp = 35;
    defaultFans = 700;
  } else if (params.isGoal) {
    isAllStats = true;
    baseStat = 3;
    baseSp = 45;
  } else if (params.grade === 'G1') {
    baseStat = 10;
    baseSp = 45;
    defaultFans = 10000;
  } else if (params.grade === 'G2') {
    baseStat = 8;
    baseSp = 35;
    defaultFans = 5500;
  } else if (params.grade === 'G3') {
    baseStat = 8;
    baseSp = 35;
    defaultFans = 3200;
  } else {
    baseStat = 5;
    baseSp = 35;
    defaultFans = 1800;
  }

  const statPerType = scaleByBonusPct(baseStat, bonus);
  const totalStats = isAllStats ? statPerType * 5 : statPerType;
  const spGain = scaleByBonusPct(baseSp, bonus);
  const rawFans = params.baseFans && params.baseFans > 0 ? params.baseFans : defaultFans;
  const fanGain = rawFans !== null ? scaleByBonusPct(rawFans, fanBonus) : null;
  const statLabel = isAllStats ? `+${statPerType}×5` : `+${statPerType} stat`;
  const hasG1Spark = Boolean(
    params.hasG1Spark || (!params.isDebut && !params.finaleStage && params.grade === 'G1')
  );
  const hintChancePct = params.isGoal
    ? null
    : params.grade === 'G1'
      ? params.ground === 2
        ? 20
        : 10
      : null;
  const clearsFanGate = Boolean(
    params.nextFanDeficit &&
    params.nextFanDeficit > 0 &&
    fanGain !== null &&
    fanGain >= params.nextFanDeficit
  );

  const evScore = Math.round(
    totalStats * 1.15 +
      spGain * 0.55 -
      Math.abs(energyDelta) * 0.55 +
      (hasG1Spark ? 8 : 0) +
      (clearsFanGate ? 24 : 0)
  );

  return {
    isGoal: params.isGoal,
    isAllStats,
    statPerType,
    totalStats,
    statLabel,
    spGain,
    fanGain,
    energyDelta,
    hintChancePct,
    hasG1Spark,
    clearsFanGate,
    evScore
  };
}

export function turnToCalendarSlot(
  turn: number
): { year: RaceYear; month: number; half: number } | null {
  const t = Math.trunc(turn);
  if (t < 13 || t > 72) return null;
  if (t <= 24) {
    const offset = t - 13;
    return {
      year: 'junior',
      month: 7 + Math.floor(offset / 2),
      half: offset % 2 === 0 ? 1 : 2
    };
  }
  if (t <= 48) {
    const offset = t - 25;
    return {
      year: 'classic',
      month: 1 + Math.floor(offset / 2),
      half: offset % 2 === 0 ? 1 : 2
    };
  }
  const offset = t - 49;
  return {
    year: 'senior',
    month: 1 + Math.floor(offset / 2),
    half: offset % 2 === 0 ? 1 : 2
  };
}

function distanceBucket(
  meters: number | undefined
): { idx: 0 | 1 | 2 | 3; label: 'Sprint' | 'Mile' | 'Medium' | 'Long' } | null {
  if (!meters || meters <= 0) return null;
  if (meters <= 1400) return { idx: 0, label: 'Sprint' };
  if (meters <= 1800) return { idx: 1, label: 'Mile' };
  if (meters <= 2400) return { idx: 2, label: 'Medium' };
  return { idx: 3, label: 'Long' };
}

function gradeScore(grade: AptitudeGradeValue | null): number {
  if (!grade) return 2;
  if (grade === 'S' || grade === 'A') return 3;
  if (grade === 'B' || grade === 'C') return 2;
  return 1;
}

function raceGradeRank(grade: RaceGrade): number {
  if (grade === 'G1') return 4;
  if (grade === 'G2') return 3;
  if (grade === 'G3') return 2;
  if (grade === 'OP') return 1;
  return 0;
}

export function findCurrentTurnOptionalRaces(params: {
  turn: number;
  fans: number;
  rawAptitudes: RawAptitudeValues | null;
  racePrograms: ReadonlyMap<number, RaceProgramEntry>;
  raceBonusPct: number;
  fanBonusPct: number;
  nextFanDeficit: number;
}): CareerOptionalRaceToday[] {
  const slot = turnToCalendarSlot(params.turn);
  if (!slot) return [];

  const results: CareerOptionalRaceToday[] = [];
  const seenNames = new Set<string>();

  for (const program of params.racePrograms.values()) {
    if (program.baseProgramId && program.baseProgramId > 0) continue;
    if (program.month !== slot.month || program.half !== slot.half) continue;
    if (!program.years.includes(slot.year)) continue;
    if (/make debut|maiden|ura finale|twinkle star|pre-debut/i.test(program.name)) continue;

    const dedupeKey = `${program.name.trim().toLowerCase()}:${program.distance ?? 0}:${program.ground ?? 0}`;
    if (seenNames.has(dedupeKey)) continue;
    seenNames.add(dedupeKey);

    const dist = distanceBucket(program.distance);
    const groundLabel: 'Turf' | 'Dirt' | null =
      program.ground === 1 ? 'Turf' : program.ground === 2 ? 'Dirt' : null;
    const distanceGrade =
      dist && params.rawAptitudes ? (params.rawAptitudes.distance[dist.idx] ?? null) : null;
    const groundGrade =
      program.ground && params.rawAptitudes
        ? (params.rawAptitudes.ground[program.ground === 2 ? 1 : 0] ?? null)
        : null;

    const worstScore = Math.min(gradeScore(distanceGrade), gradeScore(groundGrade));
    const aptitudeFit: CareerOptionalRaceToday['aptitudeFit'] =
      worstScore >= 3 ? 'ideal' : worstScore === 2 ? 'playable' : 'mismatch';

    const needFanCount = program.needFanCount ?? 0;
    const fanDeficit = Math.max(0, needFanCount - params.fans);
    const eligible = fanDeficit === 0;

    const reward = computeRaceRewardEstimate({
      grade: program.grade,
      isGoal: false,
      baseFans: program.fanCount ?? null,
      raceBonusPct: params.raceBonusPct,
      fanBonusPct: params.fanBonusPct,
      ground: program.ground ?? null,
      nextFanDeficit: params.nextFanDeficit,
      hasG1Spark: Boolean(program.hasG1Spark)
    });

    results.push({
      programId: program.programId,
      name: program.name,
      shortName: program.shortName || program.name,
      grade: program.grade,
      image: program.image,
      distanceMeters: program.distance ?? null,
      distanceLabel: dist?.label ?? null,
      groundLabel,
      distanceGrade,
      groundGrade,
      aptitudeFit,
      needFanCount,
      fanDeficit,
      eligible,
      fillyOnly: Boolean(program.fillyOnly),
      hasG1Spark: reward.hasG1Spark,
      reward
    });
  }

  const fitWeight = (fit: CareerOptionalRaceToday['aptitudeFit']): number =>
    fit === 'ideal' ? 3 : fit === 'playable' ? 2 : 1;

  return results.sort(
    (a, b) =>
      Number(b.eligible) - Number(a.eligible) ||
      fitWeight(b.aptitudeFit) - fitWeight(a.aptitudeFit) ||
      Number(b.reward.clearsFanGate) - Number(a.reward.clearsFanGate) ||
      raceGradeRank(b.grade) - raceGradeRank(a.grade) ||
      (b.reward.fanGain ?? 0) - (a.reward.fanGain ?? 0) ||
      Number(b.hasG1Spark) - Number(a.hasG1Spark) ||
      a.name.localeCompare(b.name)
  );
}

export function countConsecutiveRecentRaces(params: {
  turn: number;
  cardId: number;
  scenarioId: number;
  turnHistory: ReadonlyArray<{
    turn: number;
    cardId: number;
    scenarioId: number;
    fans: number;
    raceResult?: unknown;
  }>;
}): number {
  const entries = params.turnHistory
    .filter(
      (e) =>
        e.cardId === params.cardId && e.scenarioId === params.scenarioId && e.turn <= params.turn
    )
    .sort((a, b) => a.turn - b.turn);
  if (entries.length < 2) return 0;

  let streak = 0;
  let expectedTurn = params.turn;
  for (let i = entries.length - 1; i >= 1; i -= 1) {
    const cur = entries[i]!;
    const prev = entries[i - 1]!;
    if (cur.turn !== expectedTurn || prev.turn !== cur.turn - 1) break;
    const ranRace = Boolean(cur.raceResult) || cur.fans - prev.fans >= 100;
    if (!ranRace) break;
    streak += 1;
    expectedTurn = prev.turn;
  }
  return streak;
}
