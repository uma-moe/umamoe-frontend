import type {
  CareerDeckPartner,
  CareerFacilityColumn,
  CareerPartnerPresence,
  GrandMastersActionHint,
  GrandMastersActionShard,
  GrandMastersColor,
  GrandMastersDuelState,
  GrandMastersFragmentSlot,
  GrandMastersStrategySummary
} from '@/components/game/career-types';

export const GM_GODDESS_NAME: Record<GrandMastersColor, string> = {
  red: 'Darley',
  blue: 'Godolphin',
  yellow: 'Byerley'
};

export const GM_COLOR_LABEL: Record<GrandMastersColor, string> = {
  red: 'Red',
  blue: 'Blue',
  yellow: 'Yellow'
};

export const GM_TRAINING_BONUS_BY_LEVEL: readonly number[] = [0, 5, 8, 11, 13, 15];
export const GM_RED_ENERGY_DISCOUNT_BY_LEVEL: readonly number[] = [0, 10, 15, 18, 20, 23];
export const GM_BLUE_HINT_RATE_BY_LEVEL: readonly number[] = [0, 20, 25, 30, 33, 35];
export const GM_YELLOW_EVENT_EFFECT_BY_LEVEL: readonly number[] = [0, 10, 15, 20, 23, 25];

export interface GmRaceSpec {
  id: 'grow_up' | 'wbc' | 'swbc' | 'gm_finals';
  turn: number;
  shortLabel: string;
  label: string;
  requiredLevel: number;
  baseStat: number;
  baseSp: number;
  yellowBonusStat: number;
  yellowBonusCount: number;
  redBonusSp: number;
  blueHints: number;
  redUrgency: 'preferred' | 'mandatory' | 'recommended';
}

export const GM_RACES: readonly GmRaceSpec[] = [
  {
    id: 'grow_up',
    turn: 24,
    shortLabel: 'Grow Up',
    label: 'Grow Up Race',
    requiredLevel: 1,
    baseStat: 10,
    baseSp: 50,
    yellowBonusStat: 10,
    yellowBonusCount: 1,
    redBonusSp: 20,
    blueHints: 1,
    redUrgency: 'preferred'
  },
  {
    id: 'wbc',
    turn: 48,
    shortLabel: 'WBC',
    label: 'WBC',
    requiredLevel: 2,
    baseStat: 15,
    baseSp: 60,
    yellowBonusStat: 10,
    yellowBonusCount: 2,
    redBonusSp: 30,
    blueHints: 2,
    redUrgency: 'mandatory'
  },
  {
    id: 'swbc',
    turn: 72,
    shortLabel: 'Super WBC',
    label: 'Super WBC',
    requiredLevel: 3,
    baseStat: 20,
    baseSp: 70,
    yellowBonusStat: 10,
    yellowBonusCount: 3,
    redBonusSp: 45,
    blueHints: 3,
    redUrgency: 'mandatory'
  },
  {
    id: 'gm_finals',
    turn: 78,
    shortLabel: 'GM Finals',
    label: 'GM Finals',
    requiredLevel: 3,
    baseStat: 20,
    baseSp: 80,
    yellowBonusStat: 0,
    yellowBonusCount: 0,
    redBonusSp: 0,
    blueHints: 0,
    redUrgency: 'recommended'
  }
];

export interface GmLingeringBonuses {
  trainingBonusPct: number;
  redEnergyDiscountPct: number;
  blueHintRatePct: number;
  yellowEventEffectPct: number;
}

export interface GmRaceRewardPreview {
  normalStatEach: number;
  normalBoostedStat: number;
  normalSp: number;
  redStatEach: number;
  redBoostedStat: number;
  redSp: number;
  redExtraTotalStats: number;
  redExtraSp: number;
  meetsYellowGate: boolean;
  meetsRedGate: boolean;
  meetsBlueGate: boolean;
  meetsAllGates: boolean;
}

export interface GmSlotEvaluation {
  slot1: GrandMastersColor | null;
  slot5: GrandMastersColor | null;
  filledCount: number;
  remainingSlots: number;
  layer2: GrandMastersDuelState['layer2'];
  layer3: GrandMastersDuelState['layer3'];
  apex: GrandMastersDuelState['apex'];
  status: GrandMastersDuelState['status'];
  winner: GrandMastersColor | null;
  slot1Count: number;
  slot5Count: number;
  summary: string;
  goddessNotes: Record<GrandMastersColor, { status: string; eliminated: boolean }>;
}

export interface GmBlueBurstBonus {
  hintCardCount: number;
  extraStats: [number, number, number, number, number];
  totalExtraStats: number;
  extraSp: number;
  guaranteesAncestors: boolean;
}

export interface GmYellowBurstAnalysis {
  offTypeRainbowCount: number;
  naturalRainbowCount: number;
  totalRainbowCount: number;
}

export interface GmStrategyAdvisory {
  tone: 'info' | 'warning' | 'success';
  priority: number;
  text: string;
}

export interface GmStrategyPlan {
  targetColor: GrandMastersColor;
  targetUrgency: 'critical' | 'recommended' | 'flexible';
  targetLabel: string;
  targetReason: string;
  targetEliminatedOnTablet: boolean;
  burstDirective: 'burst_now' | 'hold_for_race' | 'spend_energy_first' | 'none';
  burstReason: string | null;
  readyColor: GrandMastersColor | null;
  activeColor: GrandMastersColor | null;
  lingering: GmLingeringBonuses;
  nextRace: {
    spec: GmRaceSpec;
    turnsUntil: number;
    missingColors: GrandMastersColor[];
    rewards: GmRaceRewardPreview;
  } | null;
  goldSkillNote: string | null;
  advisories: GmStrategyAdvisory[];
  actionHints: {
    rest?: GrandMastersActionHint;
    rec?: GrandMastersActionHint;
    race?: GrandMastersActionHint;
  };
  summary: GrandMastersStrategySummary;
}

export type GmEvParts = {
  blueBurst: number;
  doubleShard: number;
  wisdomTarget: number;
  ancestors: number;
};

export interface GmFacilityEvaluation {
  evDelta: number;
  evParts: GmEvParts;
  blueBonus: GmBlueBurstBonus | null;
  yellowOffTypeCount: number;
  verdictTag: string | null;
  verdictTone: 'success' | 'accent' | 'warning' | 'danger' | 'neutral';
  tooltipDetail: string | null;
  duelFit: 'target' | 'risk' | 'neutral';
}

export interface GmEventFragmentEvaluation {
  scoreDelta: number;
  impacts: Array<{
    label: string;
    tone: 'positive' | 'negative' | 'warning' | 'info' | 'muted';
    title: string;
  }>;
}

const ANCESTORS_SUPPORT_CARD_IDS = new Set([30137, 10085]);
const ANCESTORS_NAME_RE = /ancestors|guides|goddess|progenitor|darley|godolphin|byerley/i;

function clampLevel(level: number): number {
  return Math.max(0, Math.min(5, Math.trunc(level)));
}

function supportTypeToFacilityIdx(type: string | null | undefined): number | null {
  if (type === 'speed') return 0;
  if (type === 'stamina') return 1;
  if (type === 'power') return 2;
  if (type === 'guts') return 3;
  if (type === 'wit') return 4;
  return null;
}

export function decodeGmGoddessColorFromId(rawId: number): GrandMastersColor | null {
  if (rawId === 1 || rawId === 9040) return 'red';
  if (rawId === 2 || rawId === 9041) return 'blue';
  if (rawId === 3 || rawId === 9042) return 'yellow';
  return null;
}

export function activeGoddessColorFromLabelOrIds(params: {
  activeGoddessIds?: ReadonlySet<number> | null;
  activeEffectLabel?: string | null;
}): GrandMastersColor | null {
  if (params.activeGoddessIds?.has(9040)) return 'red';
  if (params.activeGoddessIds?.has(9041)) return 'blue';
  if (params.activeGoddessIds?.has(9042)) return 'yellow';
  const label = params.activeEffectLabel?.toLowerCase() ?? '';
  if (label.includes('darley')) return 'red';
  if (label.includes('godolphin')) return 'blue';
  if (label.includes('byerley')) return 'yellow';
  return null;
}

export function isAncestorsDeckPartner(partner: {
  supportCardId?: number | null;
  name?: string;
  isFriendOrGroup?: boolean;
  groupOutingSteps?: readonly number[];
}): boolean {
  if (partner.supportCardId && ANCESTORS_SUPPORT_CARD_IDS.has(partner.supportCardId)) {
    return true;
  }
  if (!partner.isFriendOrGroup) return false;
  if ((partner.groupOutingSteps?.length ?? 0) >= 3) return true;
  return Boolean(partner.name && ANCESTORS_NAME_RE.test(partner.name));
}

export function computeGmLingeringBonuses(levels: {
  red: number;
  blue: number;
  yellow: number;
}): GmLingeringBonuses {
  const red = clampLevel(levels.red);
  const blue = clampLevel(levels.blue);
  const yellow = clampLevel(levels.yellow);
  return {
    trainingBonusPct:
      (GM_TRAINING_BONUS_BY_LEVEL[red] ?? 0) +
      (GM_TRAINING_BONUS_BY_LEVEL[blue] ?? 0) +
      (GM_TRAINING_BONUS_BY_LEVEL[yellow] ?? 0),
    redEnergyDiscountPct: GM_RED_ENERGY_DISCOUNT_BY_LEVEL[red] ?? 0,
    blueHintRatePct: GM_BLUE_HINT_RATE_BY_LEVEL[blue] ?? 0,
    yellowEventEffectPct: GM_YELLOW_EVENT_EFFECT_BY_LEVEL[yellow] ?? 0
  };
}

function scaleRaceReward(base: number, raceBonusPct: number, withRedBurst: boolean): number {
  const rb = Math.max(0, Math.trunc(raceBonusPct));
  const afterDeck = Math.floor((base * (100 + rb)) / 100);
  return withRedBurst ? Math.floor(afterDeck * 1.35) : afterDeck;
}

export function estimateGmRaceRewards(
  race: GmRaceSpec,
  levels: { red: number; blue: number; yellow: number },
  raceBonusPct: number
): GmRaceRewardPreview {
  const meetsYellowGate = levels.yellow >= race.requiredLevel;
  const meetsRedGate = levels.red >= race.requiredLevel;
  const meetsBlueGate = levels.blue >= race.requiredLevel;

  const normalStatEach = scaleRaceReward(race.baseStat, raceBonusPct, false);
  const normalYellowAdd =
    meetsYellowGate && race.yellowBonusStat > 0
      ? scaleRaceReward(race.yellowBonusStat, raceBonusPct, false)
      : 0;
  const normalBoostedStat = normalStatEach + normalYellowAdd;
  const normalSp =
    scaleRaceReward(race.baseSp, raceBonusPct, false) +
    (meetsRedGate && race.redBonusSp > 0
      ? scaleRaceReward(race.redBonusSp, raceBonusPct, false)
      : 0);

  const redStatEach = scaleRaceReward(race.baseStat, raceBonusPct, true);
  const redYellowAdd =
    meetsYellowGate && race.yellowBonusStat > 0
      ? scaleRaceReward(race.yellowBonusStat, raceBonusPct, true)
      : 0;
  const redBoostedStat = redStatEach + redYellowAdd;
  const redSp =
    scaleRaceReward(race.baseSp, raceBonusPct, true) +
    (meetsRedGate && race.redBonusSp > 0
      ? scaleRaceReward(race.redBonusSp, raceBonusPct, true)
      : 0);

  const normalTotalStats = normalStatEach * 5 + normalYellowAdd * race.yellowBonusCount;
  const redTotalStats = redStatEach * 5 + redYellowAdd * race.yellowBonusCount;

  return {
    normalStatEach,
    normalBoostedStat,
    normalSp,
    redStatEach,
    redBoostedStat,
    redSp,
    redExtraTotalStats: Math.max(0, redTotalStats - normalTotalStats),
    redExtraSp: Math.max(0, redSp - normalSp),
    meetsYellowGate,
    meetsRedGate,
    meetsBlueGate,
    meetsAllGates: meetsYellowGate && meetsRedGate && meetsBlueGate
  };
}

export function evaluateGmSlots(
  slotsInput: readonly (GrandMastersColor | 'empty')[],
  resolvedWisdomColor: GrandMastersColor | null = null
): GmSlotEvaluation {
  const slots: Array<GrandMastersColor | 'empty'> = Array.from(
    { length: 8 },
    (_, i) => slotsInput[i] ?? 'empty'
  );
  const filledCount = slots.filter((c) => c !== 'empty').length;
  const remainingSlots = 8 - filledCount;
  const slot1 = slots[0] !== 'empty' ? slots[0]! : null;
  const slot5 = slots[4] !== 'empty' ? slots[4]! : null;

  const layer2: GrandMastersDuelState['layer2'] = [
    slots[0] !== 'empty' && slots[1] !== 'empty' ? slots[0]! : 'empty',
    slots[2] !== 'empty' && slots[3] !== 'empty' ? slots[2]! : 'empty',
    slots[4] !== 'empty' && slots[5] !== 'empty' ? slots[4]! : 'empty',
    slots[6] !== 'empty' && slots[7] !== 'empty' ? slots[6]! : 'empty'
  ];
  const layer3: GrandMastersDuelState['layer3'] = [
    layer2[0] !== 'empty' && layer2[1] !== 'empty' ? layer2[0]! : 'empty',
    layer2[2] !== 'empty' && layer2[3] !== 'empty' ? layer2[2]! : 'empty'
  ];

  const countOf = (color: GrandMastersColor) => slots.filter((c) => c === color).length;
  const slot1Count = slot1 ? countOf(slot1) : 0;
  const slot5Count = slot5 ? countOf(slot5) : 0;

  let apex: GrandMastersDuelState['apex'] = 'empty';
  let status: GrandMastersDuelState['status'] = 'open';
  let winner: GrandMastersColor | null = null;
  let summary = 'Slot 1 sets left side';

  if (slot1 && !slot5) {
    status = 'needs_slot5';
    summary = `${GM_GODDESS_NAME[slot1]} vs Slot 5`;
  } else if (slot1 && slot5) {
    if (slot1 === slot5) {
      status = 'guaranteed';
      winner = slot1;
      apex = slot1;
      summary = `${GM_GODDESS_NAME[slot1]} guaranteed`;
    } else if (slot1Count > slot5Count) {
      winner = slot1;
      apex = slot1;
      const locked = slot1Count > slot5Count + remainingSlots;
      status = locked ? 'guaranteed' : 'leading';
      summary = locked
        ? `${GM_GODDESS_NAME[slot1]} guaranteed (${slot1Count}-${slot5Count})`
        : `${GM_GODDESS_NAME[slot1]} leads ${slot1Count}-${slot5Count} vs ${GM_GODDESS_NAME[slot5]}`;
    } else if (slot5Count > slot1Count) {
      winner = slot5;
      apex = slot5;
      const locked = slot5Count > slot1Count + remainingSlots;
      status = locked ? 'guaranteed' : 'leading';
      summary = locked
        ? `${GM_GODDESS_NAME[slot5]} guaranteed (${slot5Count}-${slot1Count})`
        : `${GM_GODDESS_NAME[slot5]} leads ${slot5Count}-${slot1Count} vs ${GM_GODDESS_NAME[slot1]}`;
    } else if (
      remainingSlots === 0 &&
      (resolvedWisdomColor === slot1 || resolvedWisdomColor === slot5)
    ) {
      status = 'resolved';
      winner = resolvedWisdomColor;
      apex = resolvedWisdomColor;
      summary = `${GM_GODDESS_NAME[resolvedWisdomColor]} resolved (${slot1Count}-${slot5Count})`;
    } else {
      status = 'coin_flip';
      apex = 'tie';
      summary = `50/50 coin flip (${GM_GODDESS_NAME[slot1]} ${slot1Count} vs ${GM_GODDESS_NAME[slot5]} ${slot5Count})`;
    }
  }

  const goddessNotes = {} as Record<GrandMastersColor, { status: string; eliminated: boolean }>;
  for (const color of ['yellow', 'red', 'blue'] as const) {
    if (!slot1) {
      goddessNotes[color] = { status: 'open for slot 1 or slot 5', eliminated: false };
    } else if (!slot5) {
      if (color === slot1) {
        goddessNotes[color] = {
          status: 'holds slot 1, hers in slot 5 guarantees her',
          eliminated: false
        };
      } else {
        goddessNotes[color] = {
          status: `needs slot 5, then more shards than ${GM_GODDESS_NAME[slot1]}`,
          eliminated: false
        };
      }
    } else if (slot1 === slot5) {
      if (color === slot1) {
        goddessNotes[color] = { status: 'guaranteed (holds slots 1 and 5)', eliminated: false };
      } else {
        goddessNotes[color] = { status: 'eliminated', eliminated: true };
      }
    } else if (color !== slot1 && color !== slot5) {
      goddessNotes[color] = { status: 'eliminated (not in slot 1 or 5)', eliminated: true };
    } else if (status === 'resolved') {
      goddessNotes[color] =
        color === winner
          ? { status: 'resolved as the Wisdom', eliminated: false }
          : { status: 'eliminated (lost the tie)', eliminated: true };
    } else {
      const own = countOf(color);
      const other = color === slot1 ? slot5 : slot1;
      const opp = countOf(other);
      const diff = own - opp;
      if (own > opp + remainingSlots) {
        goddessNotes[color] = { status: `guaranteed (${own} vs ${opp})`, eliminated: false };
      } else if (opp > own + remainingSlots) {
        goddessNotes[color] = { status: `eliminated (${own} vs ${opp})`, eliminated: true };
      } else if (diff > 0) {
        goddessNotes[color] = {
          status: `leads ${own} vs ${opp} against ${GM_GODDESS_NAME[other]}`,
          eliminated: false
        };
      } else if (diff < 0) {
        const needed = opp - own + 1;
        goddessNotes[color] = {
          status: `trails ${own} vs ${opp} (needs +${needed} to lead)`,
          eliminated: false
        };
      } else {
        goddessNotes[color] = {
          status: `tied ${own} vs ${opp} (50/50 coin flip)`,
          eliminated: false
        };
      }
    }
  }

  return {
    slot1,
    slot5,
    filledCount,
    remainingSlots,
    layer2,
    layer3,
    apex,
    status,
    winner,
    slot1Count,
    slot5Count,
    summary,
    goddessNotes
  };
}

export function simulateGmFragmentAddition(
  slotsInput: readonly (GrandMastersColor | 'empty')[],
  addedColors: readonly GrandMastersColor[]
): {
  before: GmSlotEvaluation;
  after: GmSlotEvaluation;
  addedCount: number;
  overflowedCount: number;
  filledSlotIndices: number[];
} {
  const before = evaluateGmSlots(slotsInput);
  const next: Array<GrandMastersColor | 'empty'> = Array.from(
    { length: 8 },
    (_, i) => slotsInput[i] ?? 'empty'
  );
  let addedCount = 0;
  let overflowedCount = 0;
  const filledSlotIndices: number[] = [];

  for (const color of addedColors) {
    const emptyIdx = next.indexOf('empty');
    if (emptyIdx === -1) {
      overflowedCount += 1;
      continue;
    }
    next[emptyIdx] = color;
    addedCount += 1;
    filledSlotIndices.push(emptyIdx);
  }

  return {
    before,
    after: evaluateGmSlots(next),
    addedCount,
    overflowedCount,
    filledSlotIndices
  };
}

export function computeGmBlueBurstBonus(
  facilityIndex: number,
  partners: readonly CareerPartnerPresence[],
  deckPartners: readonly CareerDeckPartner[]
): GmBlueBurstBonus {
  const deckByChara = new Map<number, CareerDeckPartner>();
  const deckBySlot = new Map<number, CareerDeckPartner>();
  for (const dp of deckPartners) {
    if (dp.charaId > 0) deckByChara.set(dp.charaId, dp);
    deckBySlot.set(dp.slot, dp);
  }

  let hintCardCount = 0;
  let guaranteesAncestors = false;

  for (const p of partners) {
    if (p.isSpecialNpc) continue;
    const known = deckByChara.get(p.id) ?? deckBySlot.get(p.id);
    if (known?.isFriendOrGroup) {
      if (isAncestorsDeckPartner(known)) {
        guaranteesAncestors = true;
      }
      continue;
    }
    hintCardCount += 1;
  }

  const extraStats: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let extraSp = 0;

  if (hintCardCount > 0) {
    if (facilityIndex === 0) {
      extraStats[0] = 6 * hintCardCount;
      extraStats[2] = 2 * hintCardCount;
      extraSp = 20 * hintCardCount;
    } else if (facilityIndex === 1) {
      extraStats[1] = 6 * hintCardCount;
      extraStats[3] = 2 * hintCardCount;
      extraSp = 20 * hintCardCount;
    } else if (facilityIndex === 2) {
      extraStats[2] = 6 * hintCardCount;
      extraStats[1] = 2 * hintCardCount;
      extraSp = 20 * hintCardCount;
    } else if (facilityIndex === 3) {
      extraStats[3] = 6 * hintCardCount;
      extraStats[0] = 1 * hintCardCount;
      extraStats[2] = 1 * hintCardCount;
      extraSp = 20 * hintCardCount;
    } else if (facilityIndex === 4) {
      extraStats[4] = 6 * hintCardCount;
      extraSp = 25 * hintCardCount;
    }
  }

  const totalExtraStats =
    extraStats[0] + extraStats[1] + extraStats[2] + extraStats[3] + extraStats[4];

  return {
    hintCardCount,
    extraStats,
    totalExtraStats,
    extraSp,
    guaranteesAncestors
  };
}

export function computeGmYellowBurstAnalysis(
  facilityIndex: number,
  partners: readonly CareerPartnerPresence[],
  deckPartners: readonly CareerDeckPartner[]
): GmYellowBurstAnalysis {
  const deckByChara = new Map<number, CareerDeckPartner>();
  const deckBySlot = new Map<number, CareerDeckPartner>();
  for (const dp of deckPartners) {
    if (dp.charaId > 0) deckByChara.set(dp.charaId, dp);
    deckBySlot.set(dp.slot, dp);
  }

  let offTypeRainbowCount = 0;
  let naturalRainbowCount = 0;

  for (const p of partners) {
    if (p.isSpecialNpc) continue;
    const known = deckByChara.get(p.id) ?? deckBySlot.get(p.id);
    if (known?.isFriendOrGroup) continue;
    if (p.bond < 80) continue;
    const specIdx = supportTypeToFacilityIdx(known?.type ?? p.typeIcon);
    if (specIdx === facilityIndex) {
      naturalRainbowCount += 1;
    } else {
      offTypeRainbowCount += 1;
    }
  }

  return {
    offTypeRainbowCount,
    naturalRainbowCount,
    totalRainbowCount: offTypeRainbowCount + naturalRainbowCount
  };
}

export function isSummerTurn(turn: number): boolean {
  return (turn >= 37 && turn <= 40) || (turn >= 61 && turn <= 64);
}

function isPreSummerTurn(turn: number): boolean {
  return turn === 35 || turn === 36 || turn === 59 || turn === 60;
}

export function planGrandMastersStrategy(params: {
  turn: number;
  energy: number;
  maxEnergy: number;
  mood: number;
  goddessLevels: { red: number; blue: number; yellow: number };
  fragments: readonly GrandMastersFragmentSlot[];
  readyToAbsorb: boolean;
  resolvedWisdomColor?: GrandMastersColor | null;
  activeGoddessColor: GrandMastersColor | null;
  raceBonusPct: number;
  hasAncestors?: boolean;
  ancestorsDatesDone?: number;
  hasNegativeCondition?: boolean;
  actionShards?: readonly GrandMastersActionShard[];
}): GmStrategyPlan {
  const {
    turn,
    energy,
    maxEnergy,
    mood,
    goddessLevels,
    fragments,
    readyToAbsorb,
    resolvedWisdomColor = null,
    activeGoddessColor,
    raceBonusPct,
    hasAncestors = false,
    ancestorsDatesDone = 0,
    hasNegativeCondition = false,
    actionShards = []
  } = params;

  const baseColors = fragments.map((f) => f.color);
  const slotEval = evaluateGmSlots(baseColors, resolvedWisdomColor);
  const lingering = computeGmLingeringBonuses(goddessLevels);
  const readyColor: GrandMastersColor | null = readyToAbsorb
    ? (slotEval.winner ??
      (slotEval.apex !== 'empty' && slotEval.apex !== 'tie' ? slotEval.apex : null))
    : null;

  const nextRaceSpec = GM_RACES.find((r) => r.turn >= turn) ?? null;
  const turnsUntilRace = nextRaceSpec ? nextRaceSpec.turn - turn : null;

  const effectiveLevels = {
    red: goddessLevels.red + (readyColor === 'red' ? 1 : 0),
    blue: goddessLevels.blue + (readyColor === 'blue' ? 1 : 0),
    yellow: goddessLevels.yellow + (readyColor === 'yellow' ? 1 : 0)
  };

  const missingColors: GrandMastersColor[] = [];
  if (nextRaceSpec) {
    const checkLv = turnsUntilRace === 0 && !readyToAbsorb ? goddessLevels : effectiveLevels;
    if (checkLv.red < nextRaceSpec.requiredLevel) missingColors.push('red');
    if (checkLv.blue < nextRaceSpec.requiredLevel) missingColors.push('blue');
    if (checkLv.yellow < nextRaceSpec.requiredLevel) missingColors.push('yellow');
  }

  const nextRaceRewards = nextRaceSpec
    ? estimateGmRaceRewards(
        nextRaceSpec,
        {
          red: Math.max(goddessLevels.red, effectiveLevels.red),
          blue: Math.max(goddessLevels.blue, effectiveLevels.blue),
          yellow: Math.max(goddessLevels.yellow, effectiveLevels.yellow)
        },
        raceBonusPct
      )
    : null;

  let burstDirective: GmStrategyPlan['burstDirective'] = 'none';
  let burstReason: string | null = null;

  if (readyToAbsorb) {
    const isCriticalRedRaceNow =
      (turn === 48 || turn === 72 || turn === 78) && activeGoddessColor !== 'red';
    const isNearRedRace =
      ((turn >= 45 && turn <= 47) || (turn >= 69 && turn <= 71) || (turn >= 76 && turn <= 77)) &&
      activeGoddessColor !== 'red';

    if (readyColor === 'red') {
      if (isCriticalRedRaceNow) {
        burstDirective = 'burst_now';
        burstReason = `Burst Darley (Red) now for ${nextRaceSpec?.label ?? 'year-end race'} (+35% RB, +${nextRaceRewards?.redExtraTotalStats ?? 0} stats, +${nextRaceRewards?.redExtraSp ?? 0} SP)`;
      } else if (turn === 24 && activeGoddessColor !== 'red') {
        burstDirective = 'burst_now';
        burstReason =
          'Burst Darley (Red) for Grow Up Race + Late Dec G1 (+35% RB and +50 E for New Year SP option)';
      } else if (isNearRedRace && nextRaceSpec) {
        burstDirective = 'hold_for_race';
        burstReason = `Hold Darley (Red) for ${nextRaceSpec.label} in ${turnsUntilRace}t (+${nextRaceRewards?.redExtraTotalStats ?? 0} stats, +${nextRaceRewards?.redExtraSp ?? 0} SP)`;
      } else if (energy > maxEnergy - 35 && mood >= 5) {
        burstDirective = 'spend_energy_first';
        burstReason = `Spend energy before bursting Darley (Red gives +50 E, ${Math.max(0, energy + 50 - maxEnergy)} would overflow)`;
      } else {
        burstDirective = 'burst_now';
        burstReason = 'Burst Darley (Red) now so fragments are not blocked (+50 E, Lv.6 training)';
      }
    } else if (readyColor === 'blue') {
      if (turn === 78) {
        burstDirective = 'none';
        burstReason = 'Godolphin (Blue) adds no value on GM Finals race turn';
      } else {
        burstDirective = 'burst_now';
        burstReason =
          'Burst Godolphin (Blue) on the facility with most support cards (+20/+25 SP each, guarantees Ancestors proc)';
      }
    } else if (readyColor === 'yellow') {
      if (turn === 78) {
        burstDirective = 'none';
        burstReason = 'Byerley (Yellow) adds no value on GM Finals race turn';
      } else {
        burstDirective = 'burst_now';
        burstReason =
          'Burst Byerley (Yellow) on a multi-card off-type facility soon (holding blocks fragments)';
      }
    } else {
      burstDirective = 'burst_now';
      burstReason = 'Burst Wisdom soon so fragment generation resumes';
    }
  }

  const totalLevels = goddessLevels.red + goddessLevels.blue + goddessLevels.yellow;
  const estTurnsToFill = Math.ceil(slotEval.remainingSlots / 1.45);
  const redPrepWindow = Math.max(6, estTurnsToFill + 2);

  let targetColor: GrandMastersColor = 'blue';
  let targetUrgency: GmStrategyPlan['targetUrgency'] = 'flexible';
  let targetReason = 'Godolphin (Blue) gives highest SP, hint rate, and Ancestors proc rate';

  const isMandatoryRedPrep =
    nextRaceSpec !== null &&
    (nextRaceSpec.id === 'wbc' || nextRaceSpec.id === 'swbc') &&
    turnsUntilRace !== null &&
    turnsUntilRace <= redPrepWindow &&
    activeGoddessColor !== 'red' &&
    readyColor !== 'red';

  const isFinalsRedPrep =
    turn >= 73 && turn <= 77 && activeGoddessColor !== 'red' && readyColor !== 'red';

  if (readyToAbsorb && readyColor) {
    targetColor = readyColor;
    targetUrgency =
      burstDirective === 'hold_for_race' || turn === 48 || turn === 72 || turn === 78
        ? 'critical'
        : 'recommended';
    targetReason = burstReason ?? `${GM_GODDESS_NAME[readyColor]} Wisdom ready`;
  } else if (isMandatoryRedPrep && nextRaceSpec) {
    targetColor = 'red';
    targetUrgency = 'critical';
    targetReason = `Lock Darley (Red) for ${nextRaceSpec.label} in ${turnsUntilRace}t (+${nextRaceRewards?.redExtraTotalStats ?? 0} stats, +${nextRaceRewards?.redExtraSp ?? 0} SP)`;
  } else if (isFinalsRedPrep) {
    targetColor = 'red';
    targetUrgency = 'recommended';
    targetReason = `Prep Darley (Red) for GM Finals in ${Math.max(0, 78 - turn)}t (+${nextRaceRewards?.redExtraTotalStats ?? 0} stats, +${nextRaceRewards?.redExtraSp ?? 0} SP)`;
  } else if (totalLevels === 0 && turn <= 19) {
    targetColor = 'blue';
    targetUrgency = 'recommended';
    targetReason =
      'First Wisdom: Godolphin (Blue) for early bond velocity, hints, and Ancestors procs';
  } else if (missingColors.length > 0 && nextRaceSpec && turnsUntilRace !== null) {
    const preferOrder: GrandMastersColor[] =
      nextRaceSpec.id === 'grow_up' && turnsUntilRace <= 7
        ? ['red', 'blue', 'yellow']
        : ['blue', 'red', 'yellow'];
    const viableMissing = preferOrder.filter(
      (c) => missingColors.includes(c) && !slotEval.goddessNotes[c].eliminated
    );
    const chosen = viableMissing[0] ?? preferOrder.find((c) => missingColors.includes(c)) ?? 'blue';
    targetColor = chosen;
    const reqStr = `${nextRaceSpec.requiredLevel}/${nextRaceSpec.requiredLevel}/${nextRaceSpec.requiredLevel}`;
    targetUrgency = turnsUntilRace <= missingColors.length * 4 + 1 ? 'critical' : 'recommended';
    targetReason = `Need ${GM_GODDESS_NAME[chosen]} Lv.${nextRaceSpec.requiredLevel} for ${reqStr} ${nextRaceSpec.shortLabel} gate (${turnsUntilRace}t left)`;
  } else if (turn >= 50 && turn <= 72) {
    const maxLv = Math.max(effectiveLevels.red, effectiveLevels.blue, effectiveLevels.yellow);
    if (maxLv >= 4) {
      targetColor = 'blue';
      targetUrgency = 'flexible';
      targetReason = 'Gold skill Lv.4 unlocked, stack Godolphin (Blue) for max SP before Super WBC';
    } else {
      targetColor = 'blue';
      targetUrgency = 'flexible';
      targetReason =
        'Push one goddess to Lv.4 before Super WBC for Scenario Gold (Blue SP, Red Sun, Yellow Land)';
    }
  }

  const targetEliminatedOnTablet = !readyToAbsorb && slotEval.goddessNotes[targetColor].eliminated;

  let goldSkillNote: string | null = null;
  if (turn >= 49 && turn <= 78) {
    const maxLv = Math.max(goddessLevels.red, goddessLevels.blue, goddessLevels.yellow);
    if (turn <= 72) {
      if (maxLv >= 4) {
        const unlocked: string[] = [];
        if (goddessLevels.blue >= 4) unlocked.push('Ocean (Blue)');
        if (goddessLevels.red >= 4) unlocked.push('Sun (Red)');
        if (goddessLevels.yellow >= 4) unlocked.push('Land (Yellow)');
        goldSkillNote = `Gold unlocked: ${unlocked.join(', ')}`;
      } else {
        goldSkillNote =
          'Reach Lv.4 before T72 for Scenario Gold (3/3/5 Blue, 4/3/4 Yellow, 3/4/4 Red)';
      }
    } else {
      goldSkillNote = 'Finals bursts do not count toward Year 3 Scenario Gold';
    }
  }

  const advisories: GmStrategyAdvisory[] = [];

  if (activeGoddessColor === 'red') {
    advisories.push({
      tone: 'success',
      priority: 96,
      text: `Darley Wisdom active: Lv.6 training and +35% multiplicative RB on races and Secret Events this turn.`
    });
  } else if (activeGoddessColor === 'blue') {
    advisories.push({
      tone: 'success',
      priority: 95,
      text: `Godolphin Wisdom active: every support card gives a hint, +20/+25 SP, extra stats, and guarantees Ancestors proc.`
    });
  } else if (activeGoddessColor === 'yellow') {
    advisories.push({
      tone: 'success',
      priority: 94,
      text: `Byerley Wisdom active: all orange-bond cards Rainbow regardless of specialty. Target stacked off-type cards.`
    });
  }

  if (readyToAbsorb && burstReason) {
    advisories.push({
      tone:
        burstDirective === 'hold_for_race' || burstDirective === 'spend_energy_first'
          ? 'warning'
          : 'success',
      priority:
        burstDirective === 'hold_for_race' || turn === 48 || turn === 72 || turn === 78 ? 98 : 88,
      text: `${burstReason}.`
    });
  } else if (isMandatoryRedPrep && nextRaceSpec) {
    if (targetEliminatedOnTablet) {
      const nextTabletHint =
        slotEval.remainingSlots > 0
          ? `Fill remaining ${slotEval.remainingSlots} slots fast to start a Red tablet.`
          : 'Lock Red in Slot 1 of the next tablet.';
      advisories.push({
        tone: 'warning',
        priority: 97,
        text: `${nextRaceSpec.label} in ${turnsUntilRace}t: Darley is eliminated on this tablet. ${nextTabletHint}`
      });
    } else {
      const slotHint =
        slotEval.filledCount === 0
          ? 'Lock Red in Slot 1'
          : slotEval.filledCount === 4
            ? 'Lock Red in Slot 5'
            : slotEval.status === 'coin_flip'
              ? 'Break 50/50 for Red'
              : 'Favor Red shards';
      advisories.push({
        tone: 'warning',
        priority: 97,
        text: `${nextRaceSpec.label} in ${turnsUntilRace}t: ${slotHint} for mandatory Red Burst (+${nextRaceRewards?.redExtraTotalStats ?? 0} stats, +${nextRaceRewards?.redExtraSp ?? 0} SP).`
      });
    }
  } else if (isFinalsRedPrep) {
    advisories.push({
      tone: 'info',
      priority: 82,
      text: `GM Finals in ${Math.max(0, 78 - turn)}t: prep Darley (Red) for +35% race bonus. Blue and Yellow add no Finals race value.`
    });
  }

  if (
    !readyToAbsorb &&
    !isMandatoryRedPrep &&
    (slotEval.filledCount === 0 || slotEval.filledCount === 4)
  ) {
    const slotNum = slotEval.filledCount + 1;
    const isGuaranteeShot = slotNum === 5 && slotEval.slot1 === targetColor;
    advisories.push({
      tone: targetUrgency === 'critical' ? 'warning' : 'info',
      priority: targetUrgency === 'critical' ? 90 : 84,
      text: isGuaranteeShot
        ? `Slot 5 next: taking ${GM_GODDESS_NAME[targetColor]} (${GM_COLOR_LABEL[targetColor]}) guarantees her Wisdom.`
        : `Slot ${slotNum} next: lock ${GM_GODDESS_NAME[targetColor]} (${GM_COLOR_LABEL[targetColor]}) (${targetReason}).`
    });
  } else if (!readyToAbsorb && slotEval.status === 'coin_flip' && !isMandatoryRedPrep) {
    advisories.push({
      tone: 'warning',
      priority: 80,
      text: `50/50 tie (${slotEval.summary}): prioritize ${GM_GODDESS_NAME[targetColor]} shards to break the coin flip.`
    });
  }

  if (
    !readyToAbsorb &&
    slotEval.winner === 'red' &&
    slotEval.remainingSlots > 0 &&
    slotEval.remainingSlots <= 2 &&
    energy > maxEnergy - 45 &&
    mood >= 5
  ) {
    advisories.push({
      tone: 'warning',
      priority: 76,
      text: `Darley (Red) completes soon (+50 E on burst). Spend energy before bursting to avoid overflow.`
    });
  }

  if (
    missingColors.length > 0 &&
    nextRaceSpec &&
    turnsUntilRace !== null &&
    !isMandatoryRedPrep &&
    !isFinalsRedPrep
  ) {
    const missingNames = missingColors.map((c) => GM_GODDESS_NAME[c]).join(', ');
    const urgentGate = turnsUntilRace <= missingColors.length * 4 + 1;
    advisories.push({
      tone: urgentGate ? 'warning' : 'info',
      priority: urgentGate ? 86 : 64,
      text: `${nextRaceSpec.shortLabel} in ${turnsUntilRace}t needs ${nextRaceSpec.requiredLevel}/${nextRaceSpec.requiredLevel}/${nextRaceSpec.requiredLevel} (missing ${missingNames}).`
    });
  }

  if (isPreSummerTurn(turn) && energy < 65) {
    advisories.push({
      tone: 'warning',
      priority: 84,
      text: `Summer Camp starts soon (no dates allowed during Summer). Recover energy or use Ancestors dates now.`
    });
  }

  const isSummerCamp = isSummerTurn(turn);
  // Summer Camp merges Rest into Recreation, and the game sends the shard as Recreation.
  const restShard = actionShards.find((s) => s.label === (isSummerCamp ? 'Rec' : 'Rest'));
  const recShard = actionShards.find((s) => s.label === 'Rec');
  const raceShard = actionShards.find((s) => s.label === 'Race');
  const energyPct = maxEnergy > 0 ? Math.round((energy / maxEnergy) * 100) : 100;

  const actionHints: GmStrategyPlan['actionHints'] = {};

  if (!readyToAbsorb && restShard?.doubled && energyPct <= 60 && slotEval.remainingSlots >= 2) {
    const matchesTarget = restShard.color === targetColor;
    actionHints.rest = {
      badge: matchesTarget ? 'x2 Target' : 'x2 Shard',
      note: matchesTarget
        ? `Rest grants x2 ${GM_GODDESS_NAME[restShard.color]} at ${energyPct}% energy (early x2 Rest beats waiting for x1)`
        : `Rest grants x2 shards at ${energyPct}% energy (worth considering over waiting for x1)`,
      tone: matchesTarget ? 'success' : 'accent'
    };
    if (energyPct <= 55) {
      advisories.push({
        tone: 'info',
        priority: 68,
        text: `Rest has x2 ${GM_GODDESS_NAME[restShard.color]} shard at ${energyPct}% energy. Resting 1 turn early for x2 beats resting later for x1.`
      });
    }
  } else if (energyPct < 45 && !hasAncestors) {
    actionHints.rest = {
      badge: 'Low EN',
      note: `Below 45% energy (${energyPct}%)`,
      tone: 'warning'
    };
  }

  if (hasAncestors) {
    if (isSummerCamp) {
      actionHints.rec = {
        badge: 'No dates',
        note: 'Ancestors dates are unavailable during Summer Camp',
        tone: 'warning'
      };
    } else if (hasNegativeCondition) {
      actionHints.rec = {
        badge: 'Godolphin cure',
        note: 'Godolphin date heals all negative statuses (+32 E, +1 Mood, +12 SPD/WIT)',
        tone: 'success'
      };
    } else if (ancestorsDatesDone < 5 && (energyPct <= 60 || mood < 5 || isPreSummerTurn(turn))) {
      actionHints.rec = {
        badge: recShard?.doubled ? 'Date x2' : 'Ancestors date',
        note: 'Use Darley (+45 E, +24 SP, Uma Stan) or Byerley (+32 E, +4 Max E) before Godolphin to save cure-all',
        tone: recShard?.doubled ? 'success' : 'accent'
      };
    }
  } else if (!readyToAbsorb && recShard?.doubled && mood < 5 && slotEval.remainingSlots >= 2) {
    actionHints.rec = {
      badge: 'x2 Shard',
      note: `Rec gives Mood ${isSummerCamp ? '+1' : '+1/+2'} and x2 ${GM_GODDESS_NAME[recShard.color]} shards`,
      tone: recShard.color === targetColor ? 'success' : 'accent'
    };
  }

  if (activeGoddessColor === 'red') {
    actionHints.race = {
      badge: '+35% RB',
      note: 'Darley Wisdom active: +35% multiplicative Race Bonus on races and Secret Events',
      tone: 'success'
    };
  } else if (readyColor === 'red' && (turn === 24 || turn === 48 || turn === 72 || turn === 78)) {
    actionHints.race = {
      badge: 'Burst Red!',
      note: `Burst Darley (Red) before racing for +${nextRaceRewards?.redExtraTotalStats ?? 0} stats and +${nextRaceRewards?.redExtraSp ?? 0} SP`,
      tone: 'warning'
    };
  } else if (!readyToAbsorb && raceShard?.doubled && raceShard.color === targetColor) {
    actionHints.race = {
      badge: 'x2 Target',
      note: `Race grants x2 ${GM_GODDESS_NAME[raceShard.color]} shards`,
      tone: 'accent'
    };
  }

  advisories.sort((a, b) => b.priority - a.priority);

  const targetLabel =
    readyToAbsorb && readyColor
      ? burstDirective === 'hold_for_race'
        ? `Hold ${GM_GODDESS_NAME[readyColor]}`
        : `Burst ${GM_GODDESS_NAME[readyColor]}`
      : `Target ${GM_GODDESS_NAME[targetColor]}`;

  const nextRaceGateStatus = nextRaceSpec
    ? missingColors.length === 0
      ? `${nextRaceSpec.requiredLevel}/${nextRaceSpec.requiredLevel}/${nextRaceSpec.requiredLevel} met`
      : `Need ${missingColors.map((c) => GM_GODDESS_NAME[c]).join(', ')}`
    : null;

  const nextRaceRedPreview =
    nextRaceSpec && nextRaceRewards
      ? `Red Burst: +${nextRaceRewards.redExtraTotalStats} stats, +${nextRaceRewards.redExtraSp} SP (${nextRaceRewards.redSp} SP total at ${raceBonusPct}% RB)`
      : null;

  const summary: GrandMastersStrategySummary = {
    targetColor,
    targetUrgency,
    targetLabel,
    targetReason,
    burstDirective,
    burstReason,
    trainingBonusPct: lingering.trainingBonusPct,
    redEnergyDiscountPct: lingering.redEnergyDiscountPct,
    blueHintRatePct: lingering.blueHintRatePct,
    yellowEventEffectPct: lingering.yellowEventEffectPct,
    nextRaceGateStatus,
    nextRaceRedPreview,
    goldSkillNote,
    advisories: advisories.slice(0, 3).map((a) => ({ tone: a.tone, text: a.text })),
    actionHints
  };

  return {
    targetColor,
    targetUrgency,
    targetLabel,
    targetReason,
    targetEliminatedOnTablet,
    burstDirective,
    burstReason,
    readyColor,
    activeColor: activeGoddessColor,
    lingering,
    nextRace:
      nextRaceSpec && nextRaceRewards && turnsUntilRace !== null
        ? {
            spec: nextRaceSpec,
            turnsUntil: turnsUntilRace,
            missingColors,
            rewards: nextRaceRewards
          }
        : null,
    goldSkillNote,
    advisories,
    actionHints,
    summary
  };
}

function compensateBlueExtra(
  stats: readonly [number, number, number, number, number],
  statCaps: readonly [number, number, number, number, number],
  baseRaw: readonly [number, number, number, number, number],
  extra: readonly [number, number, number, number, number]
): number {
  let effective = 0;
  for (let i = 0; i < 5; i += 1) {
    const add = extra[i] ?? 0;
    if (add <= 0) continue;
    const cur = (stats[i] ?? 0) + (baseRaw[i] ?? 0);
    const cap = statCaps[i] ?? 1200;
    const headroom = Math.max(0, cap - cur);
    const withinCap = Math.min(add, headroom);
    effective += cur >= 1200 ? withinCap * 0.5 : withinCap;
  }
  return effective;
}

const WISDOM_TARGET_EV = {
  guarantee: { critical: 26, recommended: 10, flexible: 5 },
  secureAnchor: { critical: 24, recommended: 9, flexible: 4 },
  eliminatedAtAnchor: { critical: -28, recommended: -8, flexible: -2 },
  eliminatedByCount: { critical: -26, recommended: -8, flexible: -2 },
  breakTie: { critical: 22, recommended: 9, flexible: 5 },
  loseLead: { critical: -22, recommended: -7, flexible: -2 },
  matchingShard: { critical: 12, recommended: 5, flexible: 2 }
};

export function evaluateGmFacilityDecision(params: {
  column: CareerFacilityColumn;
  strategy: GmStrategyPlan;
  fragments: readonly GrandMastersFragmentSlot[];
  readyToAbsorb: boolean;
  deckPartners: readonly CareerDeckPartner[];
  stats: readonly [number, number, number, number, number];
  statCaps: readonly [number, number, number, number, number];
}): GmFacilityEvaluation {
  const { column, strategy, fragments, readyToAbsorb, deckPartners, stats, statCaps } = params;
  const failScale = column.failRate !== null ? Math.max(0.15, 1 - column.failRate / 100) : 1;

  const evParts: GmEvParts = { blueBurst: 0, doubleShard: 0, wisdomTarget: 0, ancestors: 0 };
  let blueBonus: GmBlueBurstBonus | null = null;
  let verdictTag: string | null = null;
  let verdictTone: GmFacilityEvaluation['verdictTone'] = 'neutral';
  let duelFit: GmFacilityEvaluation['duelFit'] = 'neutral';
  const notes: string[] = [];

  const computedBlue = computeGmBlueBurstBonus(column.facilityIndex, column.partners, deckPartners);
  const yellowAnalysis = computeGmYellowBurstAnalysis(
    column.facilityIndex,
    column.partners,
    deckPartners
  );

  const blueActive = strategy.activeColor === 'blue';
  const blueReady = strategy.readyColor === 'blue' && readyToAbsorb;
  const hasBlueBonus = computedBlue.hintCardCount > 0 || computedBlue.guaranteesAncestors;

  if ((blueActive || blueReady) && hasBlueBonus) {
    blueBonus = computedBlue;

    if (computedBlue.hintCardCount > 0) {
      const cards =
        computedBlue.hintCardCount === 1 ? '1 card' : `${computedBlue.hintCardCount} cards`;
      const action = blueActive ? 'Blue Burst adds' : 'Blue Burst would add';
      notes.push(
        `${action} ${computedBlue.totalExtraStats} stats and ${computedBlue.extraSp} SP from ${cards}`
      );
    }

    if (computedBlue.guaranteesAncestors) {
      const action = blueActive ? 'guarantees' : 'would guarantee';
      notes.push(`Blue Burst ${action} the Ancestors event (+1 chosen fragment)`);
    }

    if (blueActive) {
      const compExtraStats = compensateBlueExtra(
        stats,
        statCaps,
        column.rawGains,
        computedBlue.extraStats
      );
      evParts.blueBurst =
        (compExtraStats +
          computedBlue.extraSp * 0.85 +
          computedBlue.hintCardCount * 4 +
          (computedBlue.guaranteesAncestors ? 28 : 0)) *
        failScale;

      verdictTag = `Blue +${computedBlue.extraSp} SP`;
      if (computedBlue.guaranteesAncestors) {
        verdictTag = computedBlue.extraSp > 0 ? `${verdictTag}, Ancestors` : 'Ancestors proc';
      }

      verdictTone = 'accent';
    }
  }

  if (strategy.activeColor === 'yellow' && yellowAnalysis.offTypeRainbowCount > 0) {
    notes.push(
      `Yellow Burst upgrades ${yellowAnalysis.offTypeRainbowCount} off-type card${yellowAnalysis.offTypeRainbowCount === 1 ? '' : 's'} to Rainbow`
    );
    if (!verdictTag && yellowAnalysis.offTypeRainbowCount >= 2) {
      verdictTag = `+${yellowAnalysis.offTypeRainbowCount} off-type`;
      verdictTone = 'success';
    }
  }

  if (!readyToAbsorb && column.gmShardColor) {
    const baseColors = fragments.map((f) => f.color);
    const addedColors: GrandMastersColor[] = column.gmShardDoubled
      ? [column.gmShardColor, column.gmShardColor]
      : [column.gmShardColor];
    const sim = simulateGmFragmentAddition(baseColors, addedColors);
    const target = strategy.targetColor;
    const urgency = strategy.targetUrgency;
    const isCritical = urgency === 'critical';
    const isRecommended = urgency === 'recommended';
    const targetName = GM_GODDESS_NAME[target];
    const targetShort = GM_COLOR_LABEL[target];
    const shardName = GM_GODDESS_NAME[column.gmShardColor];

    if (sim.addedCount === 2) {
      evParts.doubleShard = 9 * failScale;
      notes.push(`Adds 2 ${shardName} shards to the tablet`);
    } else if (sim.overflowedCount > 0) {
      notes.push('Second shard overflows 8-slot tablet');
    }

    const hitSlot1 = sim.filledSlotIndices.includes(0);
    const hitSlot5 = sim.filledSlotIndices.includes(4);
    const wasGuaranteedTarget = sim.before.status === 'guaranteed' && sim.before.winner === target;
    const nowGuaranteedTarget = sim.after.status === 'guaranteed' && sim.after.winner === target;
    const wasTargetEliminated = sim.before.goddessNotes[target].eliminated;
    const nowTargetEliminated = sim.after.goddessNotes[target].eliminated;

    if (!wasTargetEliminated && nowGuaranteedTarget && !wasGuaranteedTarget) {
      evParts.wisdomTarget = WISDOM_TARGET_EV.guarantee[urgency] * failScale;
      duelFit = 'target';
      if (!verdictTag) {
        verdictTag = `Locks ${targetShort}`;
        verdictTone = 'success';
      }
      notes.push(`Guarantees ${targetName} Wisdom on this tablet`);
    } else if (hitSlot1 || hitSlot5) {
      const anchorSlot = hitSlot1 ? 1 : 5;
      if (column.gmShardColor === target) {
        evParts.wisdomTarget = WISDOM_TARGET_EV.secureAnchor[urgency] * failScale;
        duelFit = 'target';
        if (!verdictTag) {
          verdictTag = `Locks ${targetShort}`;
          verdictTone = 'success';
        }
        notes.push(`Locks ${targetName} into Slot ${anchorSlot}`);
      } else if (nowTargetEliminated) {
        evParts.wisdomTarget = WISDOM_TARGET_EV.eliminatedAtAnchor[urgency] * failScale;
        duelFit = 'risk';
        if (!verdictTag && (isCritical || isRecommended)) {
          verdictTag = `Loses ${targetShort}`;
          verdictTone = isCritical ? 'danger' : 'warning';
        }
        notes.push(`Putting ${shardName} in Slot ${anchorSlot} eliminates ${targetName}`);
      } else if (isCritical) {
        evParts.wisdomTarget = -(hitSlot1 ? 24 : 14) * failScale;
        duelFit = 'risk';
        if (!verdictTag) {
          verdictTag = `Risks ${targetShort}`;
          verdictTone = 'warning';
        }
        notes.push(`Slot ${anchorSlot} takes ${shardName} while ${targetName} is critical`);
      }
    } else if (!wasTargetEliminated && nowTargetEliminated) {
      evParts.wisdomTarget = WISDOM_TARGET_EV.eliminatedByCount[urgency] * failScale;
      duelFit = 'risk';
      if (!verdictTag && (isCritical || isRecommended)) {
        verdictTag = `Loses ${targetShort}`;
        verdictTone = isCritical ? 'danger' : 'warning';
      }
      notes.push(`Eliminates ${targetName} from this tablet`);
    } else if (
      sim.before.status === 'coin_flip' &&
      sim.after.winner === target &&
      sim.after.status !== 'coin_flip'
    ) {
      evParts.wisdomTarget = WISDOM_TARGET_EV.breakTie[urgency] * failScale;
      duelFit = 'target';
      if (!verdictTag) {
        verdictTag = 'Fixes 50/50';
        verdictTone = 'success';
      }
      notes.push(`Breaks 50/50 coin flip in favor of ${targetName}`);
    } else if (
      sim.before.winner === target &&
      sim.before.status === 'leading' &&
      (sim.after.status === 'coin_flip' || sim.after.winner !== target)
    ) {
      evParts.wisdomTarget = WISDOM_TARGET_EV.loseLead[urgency] * failScale;
      duelFit = 'risk';
      if (!verdictTag && (isCritical || isRecommended)) {
        verdictTag = sim.after.status === 'coin_flip' ? 'Risks 50/50' : `Loses ${targetShort}`;
        verdictTone = 'warning';
      }
      notes.push(
        sim.after.status === 'coin_flip'
          ? `Drops ${targetName} lead into a 50/50 coin flip`
          : `Gives lead away from ${targetName}`
      );
    } else if (column.gmShardColor === target && !wasTargetEliminated) {
      evParts.wisdomTarget = WISDOM_TARGET_EV.matchingShard[urgency] * sim.addedCount * failScale;
      duelFit = 'target';
      notes.push(`${targetName} is the current Wisdom target`);

      if (!verdictTag && sim.addedCount === 2) {
        verdictTag = `Target x2`;
        verdictTone = 'success';
      }
    } else if (wasTargetEliminated && sim.addedCount === 2 && isCritical) {
      evParts.wisdomTarget = 6 * failScale;
      notes.push(`Fills 2 slots fast to cycle into next tablet for ${targetName}`);
    }
  }

  if (!blueActive && computedBlue.guaranteesAncestors && column.rainbowCount === 0) {
    evParts.ancestors = 8 * failScale;
    if (!verdictTag) {
      verdictTag = 'Ancestors proc';
      verdictTone = 'accent';
    }
    notes.push(
      'Training with Ancestors can trigger a post-training event (+1 chosen fragment, Passion)'
    );
  }

  const evDelta =
    evParts.blueBurst + evParts.doubleShard + evParts.wisdomTarget + evParts.ancestors;

  return {
    evDelta: Math.round(evDelta * 10) / 10,
    evParts,
    blueBonus,
    yellowOffTypeCount: yellowAnalysis.offTypeRainbowCount,
    verdictTag,
    verdictTone,
    tooltipDetail: notes.length > 0 ? notes.join('. ') : null,
    duelFit
  };
}

export function evaluateGmEventFragments(params: {
  fragmentColors: readonly GrandMastersColor[];
  strategy: GmStrategyPlan;
  fragments: readonly GrandMastersFragmentSlot[];
  readyToAbsorb: boolean;
}): GmEventFragmentEvaluation {
  const { fragmentColors, strategy, fragments, readyToAbsorb } = params;
  if (fragmentColors.length === 0) {
    return { scoreDelta: 0, impacts: [] };
  }

  const baseColors = fragments.map((f) => f.color);
  const target = strategy.targetColor;
  const targetName = GM_GODDESS_NAME[target];
  const isCritical = strategy.targetUrgency === 'critical';
  const isRecommended = strategy.targetUrgency === 'recommended';

  if (readyToAbsorb || baseColors.every((c) => c !== 'empty')) {
    return {
      scoreDelta: -4,
      impacts: [
        {
          label: 'Tablet full (wasted)',
          tone: 'warning',
          title: 'All 8 fragment slots are full, so extra fragments do not carry over'
        }
      ]
    };
  }

  const sim = simulateGmFragmentAddition(baseColors, fragmentColors);
  const firstColor = fragmentColors[0]!;
  const firstName = GM_GODDESS_NAME[firstColor];
  const hitSlot1 = sim.filledSlotIndices.includes(0);
  const hitSlot5 = sim.filledSlotIndices.includes(4);
  const wasTargetEliminated = sim.before.goddessNotes[target].eliminated;
  const nowTargetEliminated = sim.after.goddessNotes[target].eliminated;
  const wasGuaranteedTarget = sim.before.status === 'guaranteed' && sim.before.winner === target;
  const nowGuaranteedTarget = sim.after.status === 'guaranteed' && sim.after.winner === target;

  let scoreDelta = 0;
  const impacts: GmEventFragmentEvaluation['impacts'] = [];

  if (!wasTargetEliminated && nowGuaranteedTarget && !wasGuaranteedTarget) {
    scoreDelta = isCritical ? 46 : isRecommended ? 32 : 20;
    impacts.push({
      label: `Guarantees ${targetName}`,
      tone: 'positive',
      title: `Adding ${firstName} guarantees ${targetName} Wisdom on this tablet (${strategy.targetReason})`
    });
  } else if (hitSlot1 || hitSlot5) {
    const anchorSlot = hitSlot1 ? 1 : 5;
    if (firstColor === target) {
      scoreDelta = isCritical ? 42 : isRecommended ? 28 : 18;
      impacts.push({
        label: `Locks ${targetName} (Slot ${anchorSlot})`,
        tone: 'positive',
        title: `Locks ${targetName} into Slot ${anchorSlot} (${strategy.targetReason})`
      });
    } else if (nowTargetEliminated) {
      scoreDelta = isCritical ? -34 : isRecommended ? -14 : -4;
      impacts.push({
        label: `Eliminates ${targetName}`,
        tone: 'negative',
        title: `Putting ${firstName} into Slot ${anchorSlot} eliminates ${targetName} from this tablet`
      });
    } else {
      scoreDelta = isCritical ? -24 : isRecommended ? -6 : 4;
      impacts.push({
        label: isCritical ? `Risks ${targetName}` : `Slot ${anchorSlot}: ${firstName}`,
        tone: isCritical ? 'warning' : 'muted',
        title: `Slot ${anchorSlot} receives ${firstName} while strategic target is ${targetName}`
      });
    }
  } else if (
    sim.before.status === 'coin_flip' &&
    sim.after.winner === target &&
    sim.after.status !== 'coin_flip'
  ) {
    scoreDelta = isCritical ? 38 : isRecommended ? 24 : 15;
    impacts.push({
      label: `Fixes 50/50 (${targetName})`,
      tone: 'positive',
      title: `Breaks the 50/50 coin flip in favor of ${targetName}`
    });
  } else if (!wasTargetEliminated && nowTargetEliminated) {
    scoreDelta = isCritical ? -32 : isRecommended ? -12 : -2;
    impacts.push({
      label: `Eliminates ${targetName}`,
      tone: 'negative',
      title: `Adding ${firstName} eliminates ${targetName} from this tablet`
    });
  } else if (
    sim.before.winner === target &&
    sim.before.status === 'leading' &&
    (sim.after.status === 'coin_flip' || sim.after.winner !== target)
  ) {
    scoreDelta = isCritical ? -28 : isRecommended ? -12 : -2;
    impacts.push({
      label: sim.after.status === 'coin_flip' ? 'Creates 50/50' : `Loses ${targetName} lead`,
      tone: 'warning',
      title: `Weakens ${targetName}'s lead on the current tablet`
    });
  } else if (firstColor === target && !wasTargetEliminated) {
    scoreDelta = isCritical ? 26 : isRecommended ? 18 : 12;
    impacts.push({
      label: `Target ${targetName}`,
      tone: 'positive',
      title: `Advances ${targetName} (${strategy.targetReason})`
    });
  } else if (sim.before.goddessNotes[firstColor].eliminated) {
    scoreDelta = 2;
    impacts.push({
      label: `${firstName} eliminated`,
      tone: 'muted',
      title: `${firstName} cannot win this tablet, fragment only fills a slot`
    });
  } else {
    scoreDelta = 6;
    impacts.push({
      label: `${sim.after.summary}`,
      tone: 'info',
      title: `Tablet becomes: ${sim.after.summary}`
    });
  }

  return { scoreDelta, impacts };
}
