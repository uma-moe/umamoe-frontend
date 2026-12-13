import type { AptitudeGradeValue } from '@/components/game/AptitudeGrade.svelte';
import type { AptitudeItem } from '@/components/game/AptitudeGrid.svelte';
import {
  CAREER_STAT_KEYS,
  CAREER_STAT_LABELS,
  type CareerAkikawaFanFest,
  type CareerConditionBadge,
  type CareerDeckPartner,
  type CareerFacilityColumn,
  type CareerHintPoolSkill,
  type CareerLivePaceJudge,
  type CareerPartnerHintPool,
  type CareerPartnerPresence,
  type CareerRunCounters,
  type CareerScheduledRace,
  type CareerTimelineMilestone,
  type CareerTurnLogEntry,
  type GrandLiveTokenEntry,
  type GrandMastersActionShard,
  type GrandMastersColor,
  type GrandMastersDuelOption,
  type GrandMastersDuelState,
  type GrandMastersFragmentSlot,
  type ScenarioTrackerData,
  type TrackblazerOwnedEntry,
  type TrackblazerShopEntry,
  type UafSportCell
} from '@/components/game/career-types';
import type {
  MasterChoiceRewardTemplate,
  MasterFactorEntry,
  MasterRouteGoal,
  MasterScenarioSchedules,
  MasterStoryMetaEntry,
  MasterSupportCardEffects
} from './local-master';
import {
  GM_RACES,
  activeGoddessColorFromLabelOrIds,
  evaluateGmFacilityDecision,
  evaluateGmSlots,
  isAncestorsDeckPartner,
  planGrandMastersStrategy,
  type GmStrategyPlan
} from './career-gm';
import {
  computeDeckBonuses,
  computeRaceRewardEstimate,
  countConsecutiveRecentRaces,
  findCurrentTurnOptionalRaces,
  type CareerDeckBonuses,
  type CareerOptionalRaceToday
} from './career-race';
import {
  computeLiveSparkReadiness,
  loadStoredSparkTargets,
  storedSparkTargetsToRerollTargets,
  type LiveSparkReadiness,
  type SparkRerollTargets
} from './career-sparks';
import {
  characterIcon,
  raceBanner,
  scenarioLogo,
  skillIcon,
  supportCardHalf,
  umaPortrait,
  type StatIcon,
  type SupportRarity
} from '@/lib/game-assets/art-links';
import type { RaceGrade } from '@/components/game/race-types';
import { DEFAULT_CHARA_GOAL_SCHEDULES } from '@/pages/training/trainee-schedules';
import { jpArtLink } from '@/lib/game-assets/art-trees';
import type { CharacterData } from '@/lib/game-data/characters';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import { scenarioLabel } from '@/lib/game-data/scenarios';
import { resolveEncodedSkill, skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
import {
  supportCardDisplay,
  supportTypeName,
  type SupportCardData
} from '@/lib/game-data/support-cards/support-card-details';
import { aptitudeGrade } from '@/lib/profile/profile-display';
import type { OptimizeMode, OptimizeTtGoal } from '@/pages/simulator/requests/optimize-request';
import type { TeamTrialsMode } from '@/pages/simulator/setup/build/track-pool';
import {
  BUILD_CODE_VERSION,
  buildCodeRunner,
  encodeBuildCode,
  type BuildCode,
  type BuildCodeRace
} from '@/pages/simulator/setup/build/code/build-code';
import { createTrainee, RUNNING_STYLES, type RunningStyle } from '@/pages/simulator/setup/trainee';
import type { SimulatorHandoff } from '@/pages/simulator/simulator-handoff';
import { createSimulatorUma, type SimulatorUma } from '@/pages/simulator/simulator-uma';
import type {
  ChoiceRewardOptionPayload,
  LiveCareerPacketPayload,
  LiveSkillShopOverlay,
  LiveTrainingTurnPayload
} from '../companion-live-state';
import type { TurnHistoryEntry } from '../companion-bridge.svelte';
import type { AnalyticsRollupEntry } from '../companion-repository';
import {
  buildStatBars,
  computeBaseStatRating,
  computeCareerEndingBonusEstimate,
  computeScenarioAdvisories,
  estimateBaseSkillRating,
  judgeLiveRunPace,
  skillAptitudeAssessment,
  type CareerAdvisory,
  type CareerEndingBonusEstimate,
  type CareerStatBarData
} from './career-planner';
import type { ScenarioBenchmarks } from '@/pages/training/training-types';

export interface CareerGameCatalog {
  characters: ReadonlyMap<number, CharacterData>;
  supportCards: ReadonlyMap<number, SupportCardData>;
  supportCardCharaIds?: ReadonlyMap<number, number>;
  supportCardEffects?: ReadonlyMap<number, MasterSupportCardEffects>;
  supportCardHintSkills?: ReadonlyMap<number, number[]>;
  supportCardLevels?: ReadonlyMap<number, number[]>;
  eventEffectsCache?: ReadonlyMap<number, ChoiceRewardOptionPayload[]>;
  skills: ReadonlyMap<number, SkillData>;
  skillsByGroup?: ReadonlyMap<string, number[]>;
  racePrograms: ReadonlyMap<number, RaceProgramEntry>;
  g1SaddleGroups?: ReadonlyMap<number, number>;
  factors?: ReadonlyMap<number, MasterFactorEntry>;
  uniqueCharas?: ReadonlyMap<string, number>;
  charaNames?: ReadonlyMap<number, string>;
  eventTitles?: ReadonlyMap<number, string>;
  storyMeta?: ReadonlyMap<number, MasterStoryMetaEntry>;
  supportChains?: ReadonlyMap<number, number[]>;
  choiceRewards?: ReadonlyMap<number, MasterChoiceRewardTemplate>;
  conditions?: ReadonlyMap<number, string>;
  routes?: ReadonlyMap<number, MasterRouteGoal[]>;
  scenarioSchedules?: MasterScenarioSchedules;
  companionHttpOrigin?: string;
  cachedCharaAssets?: ReadonlySet<number>;
  cachedVenusAssets?: ReadonlySet<string>;
}

export interface CareerSkillBadgeData {
  skillId: number;
  name: string;
  icon?: string;
  level: number;
  rarity: 'normal' | 'gold' | 'evolved' | 'special' | 'unique-inherited' | 'unique-main';
}

export interface CareerSkillHintData {
  skillId: number;
  name: string;
  icon?: string;
  hintLevel: number;
  rarity: 'normal' | 'gold' | 'evolved' | 'special' | 'unique-inherited' | 'unique-main';
  skillData?: SkillData;
}

export interface CareerTurnDelta {
  previousTurn: number;
  stats: [number, number, number, number, number];
  totalStats: number;
  skillPoints: number;
  energy: number;
  fans: number;
}

export interface CareerPaceSummary {
  totalStats: number;
  statsPerTurn: number;
  projectedFinalStats: number;
  spPerTurn: number;
  estimatedScore: number | null;
  benchmarkAvgScore: number | null;
  benchmarkBestScore: number | null;
  benchmarkRuns: number;
  deltaVsAvg: number | null;
  recommendedFacility: CareerFacilityColumn | null;
}

export interface LiveCareerViewModel {
  turn: number;
  maxTurns: number;
  calendarLabel: string;
  cardId: number;
  traineeName: string;
  traineeSubtitle?: string;
  traineeImage?: string;
  scenarioId: number;
  scenarioName: string;
  scenarioImage: string;
  energy: number;
  maxEnergy: number;
  mood: number;
  skillPoints: number;
  fans: number;
  wins: number;
  races: number;
  evaluationValue: number | null;
  ratingFloor: number;
  stats: [number, number, number, number, number];
  statCaps: [number, number, number, number, number];
  statBars: CareerStatBarData[];
  endingBonus: CareerEndingBonusEstimate;
  turnDelta: CareerTurnDelta | null;
  conditions: CareerConditionBadge[];
  hasCharming: boolean;
  hasHotTopic: boolean;
  hasFastLearner: boolean;
  hasNegativeCondition: boolean;
  aptitudes: AptitudeItem[];
  rawAptitudes: {
    distance: [AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue];
    style: [AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue];
    ground: [AptitudeGradeValue, AptitudeGradeValue];
  } | null;
  selectedRunningStyle: number | null;
  facilities: CareerFacilityColumn[];
  deckPartners: CareerDeckPartner[];
  deckSupportIds: number[];
  deckBonuses: CareerDeckBonuses;
  akikawaFanFest: CareerAkikawaFanFest;
  runCounters: CareerRunCounters;
  nextInspirationTurnsUntil: number | null;
  learnedSkills: CareerSkillBadgeData[];
  skillHints: CareerSkillHintData[];
  partnerHintPools: CareerPartnerHintPool[];
  eventSkillPool: CareerHintPoolSkill[];
  scheduledRaces: CareerScheduledRace[];
  todayRaces: CareerOptionalRaceToday[];
  bestRaceToday: CareerOptionalRaceToday | null;
  goalRaceToday: CareerScheduledRace | null;
  consecutiveRaces: number;
  sparkReadiness: LiveSparkReadiness;
  milestones: CareerTimelineMilestone[];
  turnLog: CareerTurnLogEntry[];
  scenarioTracker: ScenarioTrackerData | null;
  advisories: CareerAdvisory[];
  pace: CareerPaceSummary;
  livePaceJudge: CareerLivePaceJudge | null;
  gameToraUrl: string | null;
  isSample: boolean;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
] as const;

const CONDITION_MAP: Record<number, { label: string; tone: CareerConditionBadge['tone'] }> = {
  1: { label: 'Night Owl', tone: 'danger' },
  2: { label: 'Slacker', tone: 'danger' },
  3: { label: 'Skin Outbreak', tone: 'danger' },
  4: { label: 'Slow Metabolism', tone: 'danger' },
  5: { label: 'Migraine', tone: 'danger' },
  6: { label: 'Practice Poor', tone: 'warning' },
  7: { label: 'Fast Learner', tone: 'success' },
  8: { label: 'Charming', tone: 'success' },
  9: { label: 'Hot Topic', tone: 'success' },
  10: { label: 'Practice Perfect', tone: 'success' },
  11: { label: 'Practice Perfect+', tone: 'success' },
  12: { label: 'Under the Weather', tone: 'warning' },
  13: { label: 'Shining Brightly', tone: 'success' },
  19: { label: 'Not Ready', tone: 'danger' },
  20: { label: 'Legs of Glass', tone: 'danger' }
};

const SPECIAL_NPCS: Record<
  number,
  {
    name: string;
    charaId: number;
    initials: string;
    jpArtOnly?: boolean;
    isAkikawa?: boolean;
  }
> = {
  101: { name: 'Tazuna Hayakawa', charaId: 9001, initials: 'TH' },
  9001: { name: 'Tazuna Hayakawa', charaId: 9001, initials: 'TH' },
  102: { name: 'Director Akikawa', charaId: 9002, initials: 'DA', isAkikawa: true },
  9002: { name: 'Director Akikawa', charaId: 9002, initials: 'DA', isAkikawa: true },
  103: { name: 'Etsuko Otonashi', charaId: 9003, initials: 'EO' },
  9003: { name: 'Etsuko Otonashi', charaId: 9003, initials: 'EO' },
  104: { name: 'Trainer Kiryuin', charaId: 9004, initials: 'AK' },
  9004: { name: 'Trainer Kiryuin', charaId: 9004, initials: 'AK' },
  9005: { name: 'Sasami Anshinzawa', charaId: 9005, initials: 'SA' },
  106: { name: 'Riko Kashimoto', charaId: 9006, initials: 'RK' },
  9006: { name: 'Riko Kashimoto', charaId: 9006, initials: 'RK' },
  108: { name: 'Light Hello', charaId: 9008, initials: 'LH' },
  9008: { name: 'Light Hello', charaId: 9008, initials: 'LH' },
  109: { name: 'Darley Arabian', charaId: 9040, initials: 'DR' },
  9040: { name: 'Darley Arabian', charaId: 9040, initials: 'DR' },
  9041: { name: 'Godolphin Barb', charaId: 9041, initials: 'GB' },
  9042: { name: 'Byerley Turk', charaId: 9042, initials: 'BT' },
  110: { name: 'Satake Mei', charaId: 9043, initials: 'SM', jpArtOnly: true },
  9043: { name: 'Satake Mei', charaId: 9043, initials: 'SM', jpArtOnly: true },
  111: { name: 'Ryoka Tsurugi', charaId: 9044, initials: 'RT', jpArtOnly: true },
  9044: { name: 'Ryoka Tsurugi', charaId: 9044, initials: 'RT', jpArtOnly: true },
  9045: { name: 'Sugar Lights', charaId: 9045, initials: 'SL', jpArtOnly: true },
  9046: { name: 'St Lite', charaId: 9046, initials: 'ST', jpArtOnly: true },
  9047: { name: 'Speed Symboli', charaId: 9047, initials: 'SS', jpArtOnly: true },
  2001: { name: 'Happy Meek', charaId: 2001, initials: 'HM' },
  2002: { name: 'Bitter Glasse', charaId: 2002, initials: 'BG' },
  2003: { name: 'Little Cocon', charaId: 2003, initials: 'LC' },
  2004: { name: 'Montjeu', charaId: 2004, initials: 'MJ' }
};

function initialsForName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function resolveNpcInfo(
  rawId: number,
  scenarioId: number,
  catalog: CareerGameCatalog
): {
  resolvedCharaId: number;
  name: string;
  initials: string;
  image?: string;
  isAkikawa: boolean;
} | null {
  const mappedFromMaster =
    catalog.uniqueCharas?.get(`${scenarioId}:${rawId}`) ?? catalog.uniqueCharas?.get(`*:${rawId}`);
  const resolvedId = mappedFromMaster ?? SPECIAL_NPCS[rawId]?.charaId ?? rawId;
  const known = SPECIAL_NPCS[resolvedId] ?? SPECIAL_NPCS[rawId];
  const masterName = catalog.charaNames?.get(resolvedId) ?? catalog.charaNames?.get(rawId);

  if (!known && !masterName && !mappedFromMaster) {
    return null;
  }

  const name = masterName || known?.name || `Partner ${resolvedId}`;
  const initials = known?.initials ?? initialsForName(name);
  const localCharaUrl =
    catalog.companionHttpOrigin && resolvedId > 0 && catalog.cachedCharaAssets?.has(resolvedId)
      ? `${catalog.companionHttpOrigin.replace(/\/+$/, '')}/api/assets/chara/${resolvedId}`
      : undefined;

  let image: string | undefined;
  if (localCharaUrl) {
    image = localCharaUrl;
  } else if (resolvedId >= 2000) {
    const base = characterIcon(resolvedId);
    image = known?.jpArtOnly ? (jpArtLink(base) ?? base) : base;
  }

  return {
    resolvedCharaId: resolvedId,
    name,
    initials,
    image,
    isAkikawa: Boolean(known?.isAkikawa || resolvedId === 9002)
  };
}

const LARC_MEI_IDS = new Set([10094, 30160]);
const UAF_RYOKA_IDS = new Set([10104, 30188]);

const SCENARIO_DATASET_KEYS = [
  'ura_data_set',
  'team_data_set',
  'free_data_set',
  'live_data_set',
  'venus_data_set',
  'arc_data_set',
  'sport_data_set'
] as const;

const COMMAND_ID_TO_FACILITY_INDEX: Record<number, number> = {
  101: 0,
  105: 1,
  102: 2,
  103: 3,
  106: 4,
  601: 0,
  602: 1,
  603: 2,
  604: 3,
  605: 4,
  901: 0,
  902: 1,
  903: 2,
  904: 3,
  906: 4,
  1101: 0,
  1102: 1,
  1103: 2,
  1104: 3,
  1105: 4,
  2101: 0,
  2102: 1,
  2103: 2,
  2104: 3,
  2105: 4,
  2201: 0,
  2202: 1,
  2203: 2,
  2204: 3,
  2205: 4,
  2301: 0,
  2302: 1,
  2303: 2,
  2304: 3,
  2305: 4
};

const DEFAULT_ENERGY_BY_FACILITY: readonly number[] = [-21, -19, -20, -22, 5];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function asOptionalInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null;
}

export function compensateOvercap(currentStat: number, gain: number): number {
  if (gain <= 0) return gain;
  if (currentStat >= 1200) return gain * 2;
  if (currentStat + gain > 1200) {
    const until1200 = 1200 - currentStat;
    return until1200 + (gain - until1200) * 2;
  }
  return gain;
}

export function formatCareerCalendar(
  turn: number,
  scenarioId = 1
): { label: string; maxTurns: number } {
  const maxTurns = scenarioId === 6 ? 66 : 78;
  const safeTurn = Math.max(1, Math.trunc(turn));
  if (safeTurn <= 12) {
    const slot = Math.floor((safeTurn - 1) / 2);
    const monthIdx = 3 + Math.floor(slot / 2);
    const halfLabel = slot % 2 === 0 ? 'Early' : 'Late';
    return {
      label: `Junior ${MONTH_NAMES[monthIdx] ?? 'Apr'} ${halfLabel} (Pre-Debut)`,
      maxTurns
    };
  }
  if (safeTurn <= 24) {
    const offset = safeTurn - 13;
    const monthIdx = 6 + Math.floor(offset / 2);
    const halfLabel = offset % 2 === 0 ? 'Early' : 'Late';
    return {
      label: `Junior ${MONTH_NAMES[monthIdx] ?? 'Jul'} ${halfLabel}`,
      maxTurns
    };
  }
  if (safeTurn > 72) {
    const finaleIndex = safeTurn - 72;
    const stage =
      scenarioId === 4
        ? `Climax Race ${Math.ceil(finaleIndex / 2)}`
        : scenarioId === 5
          ? safeTurn <= 77
            ? `GM Finals Training (${finaleIndex}/5)`
            : 'GM Finals'
          : finaleIndex <= 2
            ? 'Finale Qualifiers'
            : finaleIndex <= 4
              ? 'Finale Semifinals'
              : 'Finale Finals';
    return { label: stage, maxTurns };
  }
  const zeroBased = safeTurn - 1;
  const yearIdx = Math.floor(zeroBased / 24);
  const yearLabel = yearIdx === 1 ? 'Classic' : 'Senior';
  const monthIdx = Math.floor((zeroBased % 24) / 2);
  const halfLabel = zeroBased % 2 === 0 ? 'Early' : 'Late';
  return {
    label: `${yearLabel} ${MONTH_NAMES[monthIdx] ?? 'Jan'} ${halfLabel}`,
    maxTurns
  };
}

export function decodeConditions(effectIds: readonly number[]): CareerConditionBadge[] {
  const seen = new Set<number>();
  const badges: CareerConditionBadge[] = [];
  for (const id of effectIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const known = CONDITION_MAP[id];
    if (known) {
      badges.push({ id, label: known.label, tone: known.tone });
    }
  }
  return badges;
}

export function usefulBondCutoff(
  partner: {
    charaId: number;
    supportCardId: number | null;
    isFriendOrGroup: boolean;
    isSpecialNpc: boolean;
  },
  scenarioId: number
): number {
  if (partner.isSpecialNpc) {
    const npc = SPECIAL_NPCS[partner.charaId];
    if (npc?.isAkikawa) {
      return scenarioId === 6 ? 0 : 60;
    }
    return 0;
  }

  if (partner.isFriendOrGroup) {
    if (scenarioId === 6 && partner.supportCardId && LARC_MEI_IDS.has(partner.supportCardId)) {
      return 60;
    }
    if (scenarioId === 7 && partner.supportCardId && UAF_RYOKA_IDS.has(partner.supportCardId)) {
      return 60;
    }
    return 0;
  }

  return 80;
}

export function calculatePartnerBondGain(params: {
  bond: number;
  cutoff: number;
  isFriendOrGroup: boolean;
  isSpecialNpc: boolean;
  isAkikawa: boolean;
  hasHint: boolean;
  hasCharming: boolean;
  hasHotTopic: boolean;
}): { total: number; useful: number } {
  let gain = params.isFriendOrGroup ? 4 : 7;
  if (!params.isSpecialNpc && params.hasCharming) {
    gain += 2;
  }
  if (params.isAkikawa && params.hasHotTopic) {
    gain += 2;
  }
  if (params.hasHint) {
    gain += 5 + (!params.isSpecialNpc && params.hasCharming ? 2 : 0);
  }

  const total = Math.max(0, Math.min(gain, 100 - params.bond));
  const useful = Math.max(0, Math.min(gain, params.cutoff - params.bond));
  return { total, useful };
}

export function buildGameToraEventHelperUrl(
  cardId: number,
  scenarioId: number,
  supportIds: readonly number[]
): string | null {
  if (cardId <= 0 || scenarioId <= 0 || supportIds.length < 6) return null;
  const six = supportIds.slice(0, 6);
  if (six.some((id) => !Number.isInteger(id) || id <= 0)) return null;
  try {
    const part1 = BigInt(`${cardId}${scenarioId}`).toString(36);
    const part2 = BigInt(`${six[0]}${six[1]}${six[2]}`).toString(36);
    const part3 = BigInt(`${six[3]}${six[4]}${six[5]}`).toString(36);
    return `https://gametora.com/umamusume/training-event-helper?deck=${part1}-${part2}-${part3}`;
  } catch {
    return null;
  }
}

export function scoreFacilityEv(params: {
  totalCompensatedGain: number;
  skillPointGain: number;
  usefulBondGain: number;
  rainbowCount: number;
  hintCount: number;
  energyDelta: number | null;
  failRate: number | null;
  turn: number;
}): number {
  const failPct = Math.max(0, Math.min(100, params.failRate ?? 0));
  const successProb = (100 - failPct) / 100;
  const bondWeight = params.turn <= 24 ? 1.45 : params.turn <= 48 ? 0.9 : 0.35;
  const energyValue =
    params.energyDelta === null
      ? 0
      : params.energyDelta > 0
        ? params.energyDelta * 1.15
        : params.energyDelta * 0.25;
  const rawValue =
    params.totalCompensatedGain +
    params.skillPointGain * 0.55 +
    params.usefulBondGain * bondWeight +
    params.rainbowCount * 10 +
    params.hintCount * 6 +
    energyValue;
  const failPenalty = (failPct / 100) * (failPct >= 20 ? 55 : 35);
  return Math.max(0, rawValue * successProb - failPenalty);
}

function supportTypeToStatIcon(type: string | undefined): StatIcon {
  const normalized = supportTypeName(type ?? 'speed');
  switch (normalized) {
    case 'Stamina':
      return 'stamina';
    case 'Power':
      return 'power';
    case 'Guts':
      return 'guts';
    case 'Wit':
      return 'wit';
    case 'Friend':
      return 'friend';
    case 'Group':
      return 'group';
    default:
      return 'speed';
  }
}

function supportTypeToFacilityIndex(type: StatIcon | null): number | null {
  switch (type) {
    case 'speed':
      return 0;
    case 'stamina':
      return 1;
    case 'power':
      return 2;
    case 'guts':
      return 3;
    case 'wit':
      return 4;
    default:
      return null;
  }
}

function supportRarityLabel(rarity: number | undefined): SupportRarity | undefined {
  if (rarity === 3) return 'SSR';
  if (rarity === 2) return 'SR';
  if (rarity === 1) return 'R';
  return undefined;
}

interface PacketCommandDetails {
  facilityIndex: number;
  isSsMatch: boolean;
  level: number | null;
  failRate: number | null;
  gains: [number, number, number, number, number];
  skillPointGain: number | null;
  energyDelta: number | null;
  partnerPositions: number[];
  hintPositions: Set<number>;
  hasScenarioBonus: boolean;
}

interface RawSkillTipEntry {
  skillId: number | null;
  groupId: number | null;
  rarity: number | null;
  level: number;
}

interface PacketOverlay {
  commands: Map<number, PacketCommandDetails>;
  ssMatchCommand: PacketCommandDetails | null;
  trainingLevelsByFacility: Map<number, number>;
  limitBreaksBySlot: Map<number, number>;
  expBySlot: Map<number, number>;
  winSaddleIds: number[];
  skillTips: RawSkillTipEntry[];
  evaluationMap: Map<number, number>;
  storyStepMap: Map<number, number>;
  groupOutingStepsMap: Map<number, number[]>;
  reservedRaces: Array<{ year: number; program_id: number }>;
  aptitudes: LiveTrainingTurnPayload['aptitudes'];
  selectedRunningStyle: number | null;
  activeGoddessIds: Set<number>;
  charaInfo: Record<string, unknown> | null;
  data: Record<string, unknown>;
  common: Record<string, unknown> | null;
}

function getScenarioDataset(
  data: Record<string, unknown> | null,
  common: Record<string, unknown> | null,
  key: (typeof SCENARIO_DATASET_KEYS)[number]
): Record<string, unknown> | null {
  if (data && isRecord(data[key])) return data[key];
  if (common && isRecord(common[key])) return common[key];
  return null;
}

function accumulateCommandParams(
  params: unknown,
  target: {
    gains: [number, number, number, number, number];
    skillPointGain: number | null;
    energyDelta: number | null;
  }
): boolean {
  if (!Array.isArray(params)) return false;
  let applied = false;
  for (const param of params) {
    if (!isRecord(param)) continue;
    const targetType = asInt(param.target_type);
    const value = asInt(param.value);
    if (targetType >= 1 && targetType <= 5) {
      const gainIndex = targetType - 1;
      target.gains[gainIndex] = (target.gains[gainIndex] ?? 0) + value;
      applied = true;
    } else if (targetType === 10) {
      target.energyDelta = (target.energyDelta ?? 0) + value;
      applied = true;
    } else if (targetType === 30) {
      target.skillPointGain = (target.skillPointGain ?? 0) + value;
      applied = true;
    }
  }
  return applied;
}

function extractPacketAptitudes(
  charaInfo: Record<string, unknown> | null
): LiveTrainingTurnPayload['aptitudes'] {
  if (!charaInfo) return null;
  const turf = asOptionalInt(charaInfo.proper_ground_turf);
  const dirt = asOptionalInt(charaInfo.proper_ground_dirt);
  const short = asOptionalInt(charaInfo.proper_distance_short);
  const mile = asOptionalInt(charaInfo.proper_distance_mile);
  const middle = asOptionalInt(charaInfo.proper_distance_middle);
  const long = asOptionalInt(charaInfo.proper_distance_long);
  const nige = asOptionalInt(charaInfo.proper_running_style_nige);
  const senko = asOptionalInt(charaInfo.proper_running_style_senko);
  const sashi = asOptionalInt(charaInfo.proper_running_style_sashi);
  const oikomi = asOptionalInt(charaInfo.proper_running_style_oikomi);
  if (
    turf === null &&
    dirt === null &&
    short === null &&
    mile === null &&
    middle === null &&
    long === null
  ) {
    return null;
  }
  return {
    ground: [turf ?? 1, dirt ?? 1],
    distance: [short ?? 1, mile ?? 1, middle ?? 1, long ?? 1],
    style: [nige ?? 1, senko ?? 1, sashi ?? 1, oikomi ?? 1]
  };
}

export function extractPacketWinSaddleIds(
  packet: LiveCareerPacketPayload | null | undefined
): number[] {
  if (!packet || !isRecord(packet.data)) return [];
  const data = packet.data;
  const common = isRecord(data.single_mode_load_common) ? data.single_mode_load_common : null;
  const charaInfo = isRecord(data.chara_info)
    ? data.chara_info
    : isRecord(common?.chara_info)
      ? common.chara_info
      : null;
  if (!charaInfo || !Array.isArray(charaInfo.win_saddle_id_array)) return [];
  return charaInfo.win_saddle_id_array.map((v) => asInt(v)).filter((v) => v > 0);
}

function extractPacketOverlay(packet: LiveCareerPacketPayload | null): PacketOverlay | null {
  if (!packet) return null;
  const data = packet.data;
  const common = isRecord(data.single_mode_load_common) ? data.single_mode_load_common : null;
  const charaInfo = isRecord(data.chara_info)
    ? data.chara_info
    : isRecord(common?.chara_info)
      ? common.chara_info
      : null;
  const staticChara = isRecord(packet.career_static?.chara_info)
    ? packet.career_static.chara_info
    : null;
  const homeInfo = isRecord(data.home_info)
    ? data.home_info
    : isRecord(common?.home_info)
      ? common.home_info
      : null;

  const commands = new Map<number, PacketCommandDetails>();
  let ssMatchCommand: PacketCommandDetails | null = null;

  const commandArray = Array.isArray(homeInfo?.command_info_array)
    ? homeInfo.command_info_array
    : [];

  for (const rawCmd of commandArray) {
    if (!isRecord(rawCmd)) continue;
    const commandType = asInt(rawCmd.command_type);
    const commandId = asInt(rawCmd.command_id);
    if (commandType !== 1 && commandId !== 2501) continue;

    const isSsMatch = commandId === 2501;
    const facIdx = COMMAND_ID_TO_FACILITY_INDEX[commandId];
    if (!isSsMatch && facIdx === undefined) continue;

    const acc = {
      gains: [0, 0, 0, 0, 0] as [number, number, number, number, number],
      skillPointGain: null as number | null,
      energyDelta: null as number | null
    };
    accumulateCommandParams(rawCmd.params_inc_dec_info_array, acc);

    const partnerPositions = Array.isArray(rawCmd.training_partner_array)
      ? rawCmd.training_partner_array.map((v) => asInt(v)).filter((v) => v > 0)
      : [];
    const hintPositions = new Set<number>(
      Array.isArray(rawCmd.tips_event_partner_array)
        ? rawCmd.tips_event_partner_array.map((v) => asInt(v)).filter((v) => v > 0)
        : []
    );

    const parsed: PacketCommandDetails = {
      facilityIndex: isSsMatch ? 5 : facIdx!,
      isSsMatch,
      level: asOptionalInt(rawCmd.level),
      failRate: asOptionalInt(rawCmd.failure_rate),
      gains: acc.gains,
      skillPointGain: acc.skillPointGain,
      energyDelta: acc.energyDelta,
      partnerPositions,
      hintPositions,
      hasScenarioBonus: false
    };

    if (isSsMatch) {
      ssMatchCommand = parsed;
    } else {
      commands.set(facIdx!, parsed);
    }
  }

  for (const datasetKey of SCENARIO_DATASET_KEYS) {
    const dataset = getScenarioDataset(data, common, datasetKey);
    const bonusCommands = Array.isArray(dataset?.command_info_array)
      ? dataset.command_info_array
      : [];
    for (const rawCmd of bonusCommands) {
      if (!isRecord(rawCmd)) continue;
      const commandId = asInt(rawCmd.command_id);
      const facIdx = COMMAND_ID_TO_FACILITY_INDEX[commandId];
      if (facIdx === undefined) continue;

      let existing = commands.get(facIdx);
      if (!existing) {
        existing = {
          facilityIndex: facIdx,
          isSsMatch: false,
          level: asOptionalInt(rawCmd.level),
          failRate: asOptionalInt(rawCmd.failure_rate),
          gains: [0, 0, 0, 0, 0],
          skillPointGain: null,
          energyDelta: null,
          partnerPositions: [],
          hintPositions: new Set<number>(),
          hasScenarioBonus: false
        };
        commands.set(facIdx, existing);
      }

      if (accumulateCommandParams(rawCmd.params_inc_dec_info_array, existing)) {
        existing.hasScenarioBonus = true;
      }
      if (Array.isArray(rawCmd.tips_event_partner_array)) {
        for (const pos of rawCmd.tips_event_partner_array) {
          const id = asInt(pos);
          if (id > 0) existing.hintPositions.add(id);
        }
      }
    }
  }

  const arcSet = getScenarioDataset(data, common, 'arc_data_set');
  const selectionInfo = isRecord(arcSet?.selection_info) ? arcSet.selection_info : null;
  if (selectionInfo && !ssMatchCommand) {
    const rivals = Array.isArray(selectionInfo.selection_rival_info_array)
      ? selectionInfo.selection_rival_info_array.filter(isRecord)
      : [];
    const acc = {
      gains: [0, 0, 0, 0, 0] as [number, number, number, number, number],
      skillPointGain: null as number | null,
      energyDelta: null as number | null
    };
    const hadBase = accumulateCommandParams(selectionInfo.params_inc_dec_info_array, acc);
    const hadBonus = accumulateCommandParams(selectionInfo.bonus_params_inc_dec_info_array, acc);

    if (rivals.length > 0 && Array.isArray(arcSet?.arc_rival_array)) {
      const rivalById = new Map<number, Record<string, unknown>>();
      for (const entry of arcSet.arc_rival_array) {
        if (!isRecord(entry)) continue;
        const cid = asInt(entry.chara_id);
        if (cid > 0) rivalById.set(cid, entry);
      }
      for (const rival of rivals) {
        const rivalData = rivalById.get(asInt(rival.chara_id));
        const peffArray = Array.isArray(rivalData?.selection_peff_array)
          ? rivalData.selection_peff_array
          : [];
        const firstEff = isRecord(peffArray[0]) ? peffArray[0] : null;
        const effGroup = asInt(firstEff?.effect_group_id);
        if (effGroup === 3 || effGroup === 4 || effGroup === 5) {
          acc.energyDelta = (acc.energyDelta ?? 0) + 20;
        }
      }
    }

    if (hadBase || hadBonus || rivals.length > 0) {
      ssMatchCommand = {
        facilityIndex: 5,
        isSsMatch: true,
        level: null,
        failRate: 0,
        gains: acc.gains,
        skillPointGain: acc.skillPointGain,
        energyDelta: acc.energyDelta,
        partnerPositions: rivals.map((r) => asInt(r.chara_id)).filter((id) => id > 0),
        hintPositions: new Set<number>(),
        hasScenarioBonus: true
      };
    }
  }

  const trainingLevelsByFacility = new Map<number, number>();
  const rawLevels = Array.isArray(charaInfo?.training_level_info_array)
    ? charaInfo.training_level_info_array
    : [];
  for (const entry of rawLevels) {
    if (!isRecord(entry)) continue;
    const cid = asInt(entry.command_id);
    const isSummerCampLevelEntry = cid >= 601 && cid <= 605;
    if (isSummerCampLevelEntry) continue;
    const facIdx = COMMAND_ID_TO_FACILITY_INDEX[cid];
    const level = asOptionalInt(entry.level);
    if (facIdx !== undefined && level !== null && level > 0) {
      trainingLevelsByFacility.set(facIdx, level);
    }
  }

  const limitBreaksBySlot = new Map<number, number>();
  const expBySlot = new Map<number, number>();
  const supportArray = Array.isArray(charaInfo?.support_card_array)
    ? charaInfo.support_card_array
    : Array.isArray(staticChara?.support_card_array)
      ? staticChara.support_card_array
      : [];
  for (const rawCard of supportArray) {
    if (!isRecord(rawCard)) continue;
    const pos = asInt(rawCard.position);
    const lb = asOptionalInt(rawCard.limit_break_count);
    const exp = asOptionalInt(rawCard.exp);
    if (pos >= 1 && pos <= 6) {
      if (lb !== null) limitBreaksBySlot.set(pos, lb);
      if (exp !== null) expBySlot.set(pos, exp);
    }
  }
  const winSaddleIds = extractPacketWinSaddleIds(packet);

  const skillTips: RawSkillTipEntry[] = [];
  const rawTips = Array.isArray(charaInfo?.skill_tips_array) ? charaInfo.skill_tips_array : [];
  for (const tip of rawTips) {
    if (!isRecord(tip)) continue;
    const skillId = asInt(tip.skill_id);
    const groupId = asInt(tip.group_id);
    if (skillId <= 0 && groupId <= 0) continue;
    skillTips.push({
      skillId: skillId > 0 ? skillId : null,
      groupId: groupId > 0 ? groupId : null,
      rarity: asOptionalInt(tip.rarity),
      level: Math.max(1, asInt(tip.level, 1))
    });
  }

  const evaluationMap = new Map<number, number>();
  const storyStepMap = new Map<number, number>();
  const groupOutingStepsMap = new Map<number, number[]>();
  const rawEvals = Array.isArray(charaInfo?.evaluation_info_array)
    ? charaInfo.evaluation_info_array
    : [];
  for (const entry of rawEvals) {
    if (!isRecord(entry)) continue;
    const targetId = asInt(entry.training_partner_id, asInt(entry.target_id));
    if (targetId > 0) {
      evaluationMap.set(targetId, asInt(entry.evaluation));
      const step = asOptionalInt(entry.story_step);
      if (step !== null && step > 0) {
        storyStepMap.set(targetId, step);
      }
      if (Array.isArray(entry.group_outing_info_array)) {
        const memberSteps: number[] = [];
        let groupSteps = 0;
        for (const item of entry.group_outing_info_array) {
          if (!isRecord(item)) continue;
          const mStep = Math.max(0, asInt(item.story_step));
          memberSteps.push(mStep);
          if (mStep > 0) {
            groupSteps += mStep;
          }
        }
        if (memberSteps.length > 0) {
          groupOutingStepsMap.set(targetId, memberSteps);
        }
        if (groupSteps > (storyStepMap.get(targetId) ?? 0)) {
          storyStepMap.set(targetId, groupSteps);
        }
      }
    }
  }

  const reservedRaces: Array<{ year: number; program_id: number }> = [];
  const rawReserved = Array.isArray(data.reserved_race_array)
    ? data.reserved_race_array
    : Array.isArray(common?.reserved_race_array)
      ? common.reserved_race_array
      : [];
  for (const entry of rawReserved) {
    if (!isRecord(entry)) continue;
    if (Array.isArray(entry.race_array)) {
      const deckNum = asOptionalInt(entry.deck_num);
      if (deckNum !== null && deckNum !== 0) continue;
      for (const raceItem of entry.race_array) {
        if (!isRecord(raceItem)) continue;
        const programId = asInt(raceItem.program_id);
        if (programId > 0) {
          reservedRaces.push({ year: asInt(raceItem.year, 1), program_id: programId });
        }
      }
    } else {
      const programId = asInt(entry.program_id);
      if (programId > 0) {
        reservedRaces.push({ year: asInt(entry.year, 1), program_id: programId });
      }
    }
  }

  const activeGoddessIds = new Set<number>();
  const venusSet = getScenarioDataset(data, common, 'venus_data_set');
  if (Array.isArray(venusSet?.venus_spirit_active_effect_info_array)) {
    for (const effect of venusSet.venus_spirit_active_effect_info_array) {
      if (!isRecord(effect)) continue;
      const cid = asInt(effect.chara_id);
      if (cid > 0) activeGoddessIds.add(cid);
    }
  }

  const rawSelectedStyle =
    asOptionalInt(data.race_running_style) ??
    asOptionalInt(common?.race_running_style) ??
    asOptionalInt(charaInfo?.race_running_style) ??
    asOptionalInt(staticChara?.race_running_style);
  const selectedRunningStyle =
    rawSelectedStyle !== null && rawSelectedStyle >= 1 && rawSelectedStyle <= 5
      ? rawSelectedStyle
      : null;

  return {
    commands,
    ssMatchCommand,
    trainingLevelsByFacility,
    limitBreaksBySlot,
    expBySlot,
    winSaddleIds,
    skillTips,
    evaluationMap,
    storyStepMap,
    groupOutingStepsMap,
    reservedRaces,
    aptitudes: extractPacketAptitudes(charaInfo),
    selectedRunningStyle,
    activeGoddessIds,
    charaInfo,
    data,
    common
  };
}

function decodeGrandMastersColor(
  entry: Record<string, unknown>
): GrandMastersFragmentSlot['color'] {
  if (typeof entry.color === 'string') {
    const lowered = entry.color.toLowerCase();
    if (lowered === 'red' || lowered === 'blue' || lowered === 'yellow') return lowered;
  }
  const spiritId = asInt(entry.spirit_id);
  if (spiritId >= 1 && spiritId <= 6) return 'red';
  if (spiritId >= 9 && spiritId <= 14) return 'blue';
  if (spiritId >= 17 && spiritId <= 22) return 'yellow';
  const charaId = asInt(entry.venus_chara_id, asInt(entry.chara_id, asInt(entry.color)));
  if (charaId === 9040 || charaId === 1) return 'red';
  if (charaId === 9041 || charaId === 2) return 'blue';
  if (charaId === 9042 || charaId === 3) return 'yellow';
  return 'empty';
}

export function resolveSkillTipId(
  tip: RawSkillTipEntry,
  skills: ReadonlyMap<number, SkillData>,
  learnedSet: ReadonlySet<number>,
  skillsByGroup?: ReadonlyMap<string, number[]>
): number | null {
  if (tip.skillId && tip.skillId > 0) return tip.skillId;
  const groupId = tip.groupId;
  if (!groupId || groupId <= 0) return null;

  if (skillsByGroup && tip.rarity !== null && tip.rarity > 0) {
    const bucket = skillsByGroup.get(`${groupId}:${tip.rarity}`);
    if (bucket && bucket.length > 0) {
      const unlearned = bucket.find((id) => !learnedSet.has(id));
      return unlearned ?? bucket[bucket.length - 1]!;
    }
  }

  const base = groupId * 10;
  if (groupId >= 90000) return base + 1;

  const first = skills.get(base + 1);
  const second = skills.get(base + 2);
  if (tip.rarity === 2) {
    if (first?.rarity === 2) return base + 1;
    if (second?.rarity === 2) return base + 2;
    return base + 1;
  }
  if (tip.rarity === 1) {
    if (first?.rarity === 1 && second?.rarity === 1) {
      return learnedSet.has(base + 2) ? base + 1 : base + 2;
    }
    if (second?.rarity === 1) return base + 2;
    if (first?.rarity === 1) return base + 1;
    return first?.rarity === 2 ? base + 2 : base + 1;
  }
  if (first) return base + 1;
  if (second) return base + 2;
  return base + 1;
}

function gradeNumberFromLabel(label: string | undefined): number | null {
  switch (label?.toUpperCase()) {
    case 'G1':
      return 100;
    case 'G2':
      return 200;
    case 'G3':
      return 300;
    case 'OP':
      return 400;
    case 'PRE-OP':
    case 'DEBUT':
      return 700;
    default:
      return null;
  }
}

function raceGradeFromNumber(grade: number | null | undefined): RaceGrade {
  if (grade === 100) return 'G1';
  if (grade === 200) return 'G2';
  if (grade === 300) return 'G3';
  if (grade === 400) return 'OP';
  return 'Pre-OP';
}

function turnCalendarParts(
  turn: number,
  scenarioId: number
): { yearLabel: string; scheduleLabel: string } {
  const safeTurn = Math.max(1, Math.trunc(turn));
  if (safeTurn > 72) {
    const finaleLabel = formatCareerCalendar(safeTurn, scenarioId).label;
    return {
      yearLabel: 'Finale',
      scheduleLabel: finaleLabel.replace(/^Finale\s+/i, '')
    };
  }
  const formatted = formatCareerCalendar(safeTurn, scenarioId).label.replace(' (Pre-Debut)', '');
  const spaceIdx = formatted.indexOf(' ');
  const yearWord = spaceIdx > 0 ? formatted.slice(0, spaceIdx) : 'Junior';
  const rest = spaceIdx > 0 ? formatted.slice(spaceIdx + 1) : formatted;
  return {
    yearLabel: `${yearWord} Year`,
    scheduleLabel: rest
  };
}

export function resolveTraineeRouteGoals(
  cardId: number,
  scenarioId: number,
  maxTurns: number,
  catalog: CareerGameCatalog
): MasterRouteGoal[] {
  const charaId = cardId > 10000 ? Math.floor(cardId / 100) : cardId;
  const masterGoals = catalog.routes?.get(charaId) ?? [];
  const filteredMaster = masterGoals.filter(
    (goal) =>
      goal.turn > 0 &&
      goal.turn <= maxTurns &&
      !(goal.scenarioGroupId === 701 && scenarioId !== 1) &&
      !(scenarioId === 4 && goal.turn > 12)
  );
  if (filteredMaster.length > 0) {
    return filteredMaster;
  }

  const fallbackGoals = DEFAULT_CHARA_GOAL_SCHEDULES.get(charaId);
  if (!fallbackGoals || fallbackGoals.length === 0) {
    return [];
  }

  const mapped: MasterRouteGoal[] = [];
  fallbackGoals.forEach((goal, idx) => {
    if (goal.turn <= 0 || goal.turn > maxTurns) return;
    if (scenarioId === 4 && goal.turn > 12) return;
    mapped.push({
      turn: goal.turn,
      scenarioGroupId: 0,
      conditionType: 1,
      conditionId: -(idx + 1),
      value1: 0,
      value2: 0,
      raceName: goal.raceName,
      grade: gradeNumberFromLabel(goal.grade),
      thumbnailId: null
    });
  });

  if (scenarioId === 1 && maxTurns >= 78 && !mapped.some((goal) => goal.turn >= 73)) {
    mapped.push({
      turn: 74,
      scenarioGroupId: 701,
      conditionType: 1,
      conditionId: -74,
      value1: 1,
      value2: 0,
      raceName: 'URA Finale',
      grade: 100,
      thumbnailId: null
    });
  }

  return mapped;
}

function buildScenarioMilestones(params: {
  cardId: number;
  scenarioId: number;
  turnNumber: number;
  maxTurns: number;
  fans: number;
  routeGoals: readonly MasterRouteGoal[];
  scheduledRaces: readonly CareerScheduledRace[];
  catalog: CareerGameCatalog;
}): CareerTimelineMilestone[] {
  const { scenarioId, turnNumber, maxTurns, fans, routeGoals, scheduledRaces, catalog } = params;
  const out: CareerTimelineMilestone[] = [];

  if (routeGoals.length > 0) {
    for (const goal of routeGoals) {
      if (goal.turn <= 0 || goal.turn > maxTurns) continue;
      if (goal.scenarioGroupId === 701 && scenarioId !== 1) continue;
      const turnsUntil = goal.turn - turnNumber;
      if (goal.conditionType === 1) {
        const isDebut = goal.turn <= 12;
        const isFinale = goal.turn >= 73;
        const rawRaceName =
          isFinale && goal.turn === 74 && goal.raceName === 'URA Finale'
            ? 'URA Qualifiers'
            : goal.raceName;
        const name =
          rawRaceName ||
          (isDebut
            ? 'Junior Make Debut'
            : isFinale
              ? goal.turn === 74
                ? 'URA Qualifiers'
                : goal.turn === 76
                  ? 'URA Semifinals'
                  : 'URA Finals'
              : `Goal Race`);
        const placeDetail =
          goal.value1 === 1
            ? '1st'
            : goal.value1 > 1
              ? `Top ${goal.value1}`
              : isDebut
                ? 'Run'
                : undefined;
        const shortLabel = isDebut
          ? 'Debut'
          : isFinale && name === 'URA Qualifiers'
            ? 'URA Quals'
            : name.replace(/\s*\([^)]*\)/g, '').slice(0, 20);
        out.push({
          id: `goal-${goal.turn}-${goal.conditionId}`,
          turn: goal.turn,
          endTurn: undefined,
          kind: isDebut ? 'debut' : isFinale ? 'finale' : 'goal',
          label: name,
          shortLabel,
          detail: placeDetail,
          grade:
            goal.grade === 100
              ? 'G1'
              : goal.grade === 200
                ? 'G2'
                : goal.grade === 300
                  ? 'G3'
                  : undefined,
          completed: turnsUntil < 0,
          isCurrent: turnsUntil === 0,
          turnsUntil
        });
      } else if (goal.conditionType === 3) {
        const deficit = Math.max(0, goal.value1 - fans);
        out.push({
          id: `fans-${goal.turn}`,
          turn: goal.turn,
          kind: 'fans',
          label: `${goal.value1.toLocaleString('en-US')} Fans`,
          shortLabel: `${Math.round(goal.value1 / 1000)}k Fans`,
          detail: deficit > 0 ? `need +${deficit.toLocaleString('en-US')}` : 'Met',
          completed: turnsUntil < 0,
          isCurrent: turnsUntil === 0,
          turnsUntil,
          fanDeficit: deficit
        });
      } else if (goal.conditionType === 2) {
        const gLabel = goal.conditionId === 100 ? 'G1' : goal.conditionId === 200 ? 'G2' : 'Graded';
        out.push({
          id: `multi-${goal.turn}`,
          turn: goal.turn,
          kind: 'goal',
          label: `${goal.value2}x ${gLabel} Top ${goal.value1}`,
          shortLabel: `${goal.value2}x ${gLabel}`,
          completed: turnsUntil < 0,
          isCurrent: turnsUntil === 0,
          turnsUntil
        });
      }
    }
  } else {
    out.push({
      id: 'fallback-debut',
      turn: 12,
      kind: 'debut',
      label: 'Junior Make Debut',
      shortLabel: 'Debut',
      detail: 'Run',
      completed: turnNumber > 12,
      isCurrent: turnNumber === 12,
      turnsUntil: 12 - turnNumber
    });
  }

  if (maxTurns >= 78) {
    const finalePrefix =
      scenarioId === 5
        ? 'Grand Masters'
        : scenarioId === 3
          ? 'Grand Live'
          : scenarioId === 2
            ? 'Unity Cup'
            : 'URA';
    const finaleShortPrefix =
      scenarioId === 5 ? 'GM' : scenarioId === 3 ? 'Live' : scenarioId === 2 ? 'Unity' : 'URA';
    const finaleStages: readonly { turn: number; stage: string; shortStage: string }[] =
      scenarioId === 5
        ? [{ turn: 78, stage: 'Finals', shortStage: 'Finals' }]
        : [
            { turn: 74, stage: 'Qualifiers', shortStage: 'Quals' },
            { turn: 76, stage: 'Semifinals', shortStage: 'Semis' },
            { turn: 78, stage: 'Finals', shortStage: 'Finals' }
          ];
    for (const stage of finaleStages) {
      if (out.some((item) => item.turn === stage.turn && item.kind === 'finale')) continue;
      out.push({
        id: `scenario-finale-${stage.turn}`,
        turn: stage.turn,
        kind: 'finale',
        label: `${finalePrefix} ${stage.stage}`,
        shortLabel: `${finaleShortPrefix} ${stage.shortStage}`,
        completed: turnNumber > stage.turn,
        isCurrent: turnNumber === stage.turn,
        turnsUntil: stage.turn - turnNumber
      });
    }
  }

  out.push(
    {
      id: 'summer-classic',
      turn: 37,
      endTurn: 40,
      kind: 'summer',
      label: 'Classic Summer Camp',
      shortLabel: 'Summer 1',
      completed: turnNumber > 40,
      isCurrent: turnNumber >= 37 && turnNumber <= 40,
      turnsUntil: 37 - turnNumber
    },
    {
      id: 'summer-senior',
      turn: 61,
      endTurn: 64,
      kind: 'summer',
      label: 'Senior Summer Camp',
      shortLabel: 'Summer 2',
      completed: turnNumber > 64,
      isCurrent: turnNumber >= 61 && turnNumber <= 64,
      turnsUntil: 61 - turnNumber
    }
  );

  if (scenarioId === 2) {
    const turns = catalog.scenarioSchedules?.aoharu.length
      ? catalog.scenarioSchedules.aoharu
      : [24, 36, 48, 60, 72];
    turns.forEach((t, idx) => {
      out.push({
        id: `aoharu-${t}`,
        turn: t,
        kind: 'scenario',
        label: idx === turns.length - 1 ? 'Unity Cup Finals' : `Unity Cup Rd.${idx + 1}`,
        shortLabel: idx === turns.length - 1 ? 'Unity Final' : `Cup ${idx + 1}`,
        completed: turnNumber > t,
        isCurrent: turnNumber === t,
        turnsUntil: t - turnNumber
      });
    });
  } else if (scenarioId === 3) {
    const turns = catalog.scenarioSchedules?.grandLive.length
      ? catalog.scenarioSchedules.grandLive
      : [24, 36, 48, 60, 72];
    turns.forEach((t, idx) => {
      out.push({
        id: `live-${t}`,
        turn: t,
        kind: 'scenario',
        label: idx === turns.length - 1 ? 'Grand Live Finale' : `Concert #${idx + 1}`,
        shortLabel: `Live ${idx + 1}`,
        completed: turnNumber > t,
        isCurrent: turnNumber === t,
        turnsUntil: t - turnNumber
      });
    });
  } else if (scenarioId === 5) {
    for (const gmRace of GM_RACES) {
      if (gmRace.id === 'gm_finals') continue;
      out.push({
        id: `gm-${gmRace.turn}`,
        turn: gmRace.turn,
        kind: 'scenario',
        label: gmRace.label,
        shortLabel: gmRace.shortLabel,
        completed: turnNumber > gmRace.turn,
        isCurrent: turnNumber === gmRace.turn,
        turnsUntil: gmRace.turn - turnNumber
      });
    }
  } else if (scenarioId === 6) {
    out.push(
      {
        id: 'larc-classic',
        turn: 41,
        endTurn: 44,
        kind: 'scenario',
        label: "Classic L'Arc Overseas",
        shortLabel: "L'Arc 1",
        completed: turnNumber > 44,
        isCurrent: turnNumber >= 41 && turnNumber <= 44,
        turnsUntil: 41 - turnNumber
      },
      {
        id: 'larc-senior',
        turn: 65,
        endTurn: 66,
        kind: 'finale',
        label: "Senior Prix de l'Arc",
        shortLabel: "L'Arc Final",
        completed: turnNumber > 66,
        isCurrent: turnNumber >= 65,
        turnsUntil: 65 - turnNumber
      }
    );
  } else if (scenarioId === 7) {
    for (const [idx, t] of [24, 36, 48, 60, 72].entries()) {
      out.push({
        id: `uaf-${t}`,
        turn: t,
        kind: 'scenario',
        label: `U.A.F. Festival #${idx + 1}`,
        shortLabel: `UAF ${idx + 1}`,
        completed: turnNumber > t,
        isCurrent: turnNumber === t,
        turnsUntil: t - turnNumber
      });
    }
  }

  for (const race of scheduledRaces) {
    if (race.isGoal) continue;
    if (race.turn === null || race.turn > maxTurns) continue;
    if (out.some((m) => m.turn === race.turn && (m.kind === 'goal' || m.kind === 'debut'))) {
      continue;
    }
    out.push({
      id: `reserved-${race.programId}-${race.turn}`,
      turn: race.turn,
      kind: 'reserved',
      label: race.badge.name,
      shortLabel: (race.badge.shortName || race.badge.name).slice(0, 20),
      grade: race.badge.grade,
      completed: race.turn < turnNumber,
      isCurrent: race.turn === turnNumber,
      turnsUntil: race.turn - turnNumber,
      fanDeficit: race.fanDeficit
    });
  }

  return out.sort((a, b) => a.turn - b.turn || a.id.localeCompare(b.id));
}

function buildTurnLog(
  history: readonly TurnHistoryEntry[],
  cardId: number,
  scenarioId: number,
  catalog: CareerGameCatalog
): CareerTurnLogEntry[] {
  const runEntries = history
    .filter((entry) => entry.cardId === cardId && entry.scenarioId === scenarioId)
    .sort((a, b) => a.turn - b.turn);
  if (runEntries.length === 0) return [];

  const logs: CareerTurnLogEntry[] = [];
  for (let i = 0; i < runEntries.length; i += 1) {
    const cur = runEntries[i]!;
    const prev = i > 0 ? runEntries[i - 1]! : null;
    const statDeltas: [number, number, number, number, number] = prev
      ? [
          cur.stats[0] - prev.stats[0],
          cur.stats[1] - prev.stats[1],
          cur.stats[2] - prev.stats[2],
          cur.stats[3] - prev.stats[3],
          cur.stats[4] - prev.stats[4]
        ]
      : [0, 0, 0, 0, 0];
    const totalStatDelta = statDeltas.reduce((s, v) => s + v, 0);
    const spDelta = prev ? cur.skillPoints - prev.skillPoints : 0;
    const energyDelta = prev ? cur.energy - prev.energy : 0;
    const fanDelta = prev ? cur.fans - prev.fans : 0;

    let actionLabel = i === 0 ? 'Session start' : 'Turn advanced';
    if (cur.raceResult) {
      const rName =
        catalog.racePrograms.get(cur.raceResult.programId)?.shortName ??
        catalog.racePrograms.get(cur.raceResult.programId)?.name ??
        'Race';
      const rank = cur.raceResult.resultRank;
      const ord =
        rank === 1 ? '1st' : rank === 2 ? '2nd' : rank === 3 ? '3rd' : rank > 0 ? `${rank}th` : '';
      actionLabel = ord ? `${ord} ${rName}` : rName;
    } else if (prev) {
      if (fanDelta > 0) {
        actionLabel = 'Race';
      } else if (totalStatDelta > 0) {
        let maxIdx = 0;
        for (let k = 1; k < 5; k += 1) {
          if ((statDeltas[k] ?? 0) > (statDeltas[maxIdx] ?? 0)) maxIdx = k;
        }
        const primary = CAREER_STAT_LABELS[CAREER_STAT_KEYS[maxIdx] ?? 'speed'].full;
        actionLabel = `${primary} Training`;
      } else if (energyDelta >= 20) {
        actionLabel = 'Rest / Recreation';
      } else if (cur.mood > prev.mood) {
        actionLabel = 'Recreation';
      }
    }

    const prevSkills = new Set(prev?.skillIds ?? []);
    const gainedSkills = (cur.skillIds ?? [])
      .filter((id) => prev !== null && !prevSkills.has(id))
      .map((id) => catalog.skills.get(id)?.name ?? `Skill ${id}`);

    const eventTitles = (cur.eventStoryIds ?? []).map(
      (sid) => catalog.eventTitles?.get(sid) ?? `Event #${sid}`
    );

    logs.push({
      turn: cur.turn,
      calendarLabel: formatCareerCalendar(cur.turn, scenarioId).label.replace(' (Pre-Debut)', ''),
      actionLabel,
      statDeltas,
      totalStatDelta,
      spDelta,
      energyDelta,
      fanDelta,
      eventTitles,
      gainedSkills
    });
  }

  return logs.reverse();
}

function deriveGrandMastersSpiritId(
  color: GrandMastersColor,
  slotHint?: number | string | null
): number {
  const base = color === 'red' ? 0 : color === 'blue' ? 8 : 16;
  if (typeof slotHint === 'number' && slotHint >= 0 && slotHint <= 4) {
    return base + slotHint + 1;
  }
  if (typeof slotHint === 'string') {
    const key = slotHint.trim().toLowerCase();
    if (key === 'speed' || key === 'spd') return base + 1;
    if (key === 'stamina' || key === 'sta') return base + 2;
    if (key === 'power' || key === 'pwr') return base + 3;
    if (key === 'guts' || key === 'gut') return base + 4;
    if (key === 'wit' || key === 'wiz' || key === 'wisdom') return base + 5;
    if (key === 'hint' || key === 'sp' || key === 'skillpoints' || key === 'skill_points') {
      return base + 6;
    }
  }
  return base + 6;
}

function getVenusCommandArray(venusSet: Record<string, unknown> | null): unknown[] {
  if (!venusSet) return [];
  if (Array.isArray(venusSet.venus_chara_command_info_array)) {
    return venusSet.venus_chara_command_info_array;
  }
  if (Array.isArray(venusSet.venus_spirit_info_array)) {
    return venusSet.venus_spirit_info_array;
  }
  if (Array.isArray(venusSet.command_info_array)) {
    return venusSet.command_info_array;
  }
  return [];
}

function buildFacilityScenarioNotes(
  scenarioId: number,
  overlay: PacketOverlay | null,
  facilities: CareerFacilityColumn[],
  assetCtx?: {
    companionHttpOrigin?: string;
    cachedVenusAssets?: ReadonlySet<string>;
  }
): void {
  const data = overlay?.data ?? null;
  const common = overlay?.common ?? null;

  if (scenarioId === 1) {
    for (const col of facilities) {
      if (col.partners.some((p) => p.resolvedCharaId === 2001 || p.id === 2001)) {
        col.scenarioNote = 'Meek';
        col.scenarioTone = 'accent';
      }
    }
    return;
  }

  if (scenarioId === 2) {
    const teamSet = getScenarioDataset(data, common, 'team_data_set');
    const cmds = Array.isArray(teamSet?.command_info_array) ? teamSet.command_info_array : [];
    for (const cmd of cmds) {
      if (!isRecord(cmd)) continue;
      const facIdx = COMMAND_ID_TO_FACILITY_INDEX[asInt(cmd.command_id)];
      if (facIdx === undefined) continue;
      const col = facilities[facIdx];
      if (!col) continue;
      const bursts = Array.isArray(cmd.soul_event_partner_array)
        ? cmd.soul_event_partner_array.length
        : Math.max(0, asInt(cmd.soul_event_state));
      const trainings = Array.isArray(cmd.guide_event_partner_array)
        ? cmd.guide_event_partner_array.length
        : Array.isArray(cmd.guide_chara_id_array)
          ? cmd.guide_chara_id_array.length
          : 0;
      col.aoharuBurstCount = bursts;
      col.aoharuSpiritCount = trainings;
      if (bursts > 0) {
        col.scenarioNote = `Burst x${bursts}`;
        col.scenarioTone = 'warning';
      } else if (trainings > 0) {
        col.scenarioNote = `Spirit x${trainings}`;
        col.scenarioTone = 'accent';
      }
    }
    return;
  }

  if (scenarioId === 3) {
    const liveSet = getScenarioDataset(data, common, 'live_data_set');
    const cmds = Array.isArray(liveSet?.command_info_array) ? liveSet.command_info_array : [];
    const tokenShort: Record<number, string> = { 1: 'Da', 2: 'Pa', 3: 'Vo', 4: 'Vi', 5: 'Me' };
    const tokenKeyByType: Record<number, GrandLiveTokenEntry['key']> = {
      1: 'dance',
      2: 'passion',
      3: 'vocal',
      4: 'visual',
      5: 'mental'
    };
    for (const cmd of cmds) {
      if (!isRecord(cmd)) continue;
      const facIdx = COMMAND_ID_TO_FACILITY_INDEX[asInt(cmd.command_id)];
      if (facIdx === undefined) continue;
      const col = facilities[facIdx];
      if (!col) continue;
      const perf = Array.isArray(cmd.performance_inc_dec_info_array)
        ? cmd.performance_inc_dec_info_array
        : [];
      const parts: string[] = [];
      const tokens: Array<{ key: GrandLiveTokenEntry['key']; delta: number }> = [];
      for (const p of perf) {
        if (!isRecord(p)) continue;
        const pType = asInt(p.performance_type);
        const k = tokenShort[pType];
        const key = tokenKeyByType[pType];
        const v = asInt(p.value);
        if (k && key && v > 0) {
          parts.push(`${k}+${v}`);
          tokens.push({ key, delta: v });
        }
      }
      if (parts.length > 0) {
        col.scenarioNote = parts.slice(0, 2).join(' ');
        col.scenarioTone = 'accent';
        col.glTokens = tokens.slice(0, 2);
      }
    }
    return;
  }

  if (scenarioId === 5) {
    const venusSet = getScenarioDataset(data, common, 'venus_data_set');
    const spiritCmds = getVenusCommandArray(venusSet);
    const origin = assetCtx?.companionHttpOrigin;
    const cachedVenus = assetCtx?.cachedVenusAssets;
    for (const entry of spiritCmds) {
      if (!isRecord(entry)) continue;
      const facIdx = COMMAND_ID_TO_FACILITY_INDEX[asInt(entry.command_id)];
      if (facIdx === undefined) continue;
      const col = facilities[facIdx];
      if (!col) continue;
      const color = decodeGrandMastersColor(entry);
      if (color === 'empty') continue;
      const doubled =
        asInt(entry.is_boost) > 0 || asInt(entry.is_double) > 0 || asInt(entry.spirit_num) >= 2;
      const rawSpiritId = asInt(entry.spirit_id);
      const spiritId = rawSpiritId > 0 ? rawSpiritId : deriveGrandMastersSpiritId(color, facIdx);
      const label = color === 'red' ? 'Red' : color === 'blue' ? 'Blue' : 'Yel';
      col.scenarioNote = doubled ? `${label} x2` : label;
      col.scenarioTone = doubled ? 'warning' : 'accent';
      col.gmShardColor = color;
      col.gmShardDoubled = doubled;
      col.gmShardSpiritId = spiritId;
      col.gmShardImage = venusAssetUrl(`fragment_${spiritId}`, origin, cachedVenus);
    }
    return;
  }

  if (scenarioId === 7) {
    const sportSet = getScenarioDataset(data, common, 'sport_data_set');
    const cmds = Array.isArray(sportSet?.command_info_array) ? sportSet.command_info_array : [];
    const rankByCmd = new Map<number, number>();
    if (Array.isArray(sportSet?.training_array)) {
      for (const item of sportSet.training_array) {
        if (!isRecord(item)) continue;
        rankByCmd.set(asInt(item.command_id), asInt(item.sport_rank));
      }
    }
    for (const cmd of cmds) {
      if (!isRecord(cmd)) continue;
      const commandId = asInt(cmd.command_id);
      const facIdx = COMMAND_ID_TO_FACILITY_INDEX[commandId];
      if (facIdx === undefined) continue;
      const col = facilities[facIdx];
      if (!col) continue;
      const colorCode =
        commandId >= 2100 && commandId < 2400 ? Math.floor((commandId - 2000) / 100) : 0;
      const colorLabel =
        colorCode === 1 ? 'Blu' : colorCode === 2 ? 'Red' : colorCode === 3 ? 'Yel' : '';
      const colorKey: 'blue' | 'red' | 'yellow' | null =
        colorCode === 1 ? 'blue' : colorCode === 2 ? 'red' : colorCode === 3 ? 'yellow' : null;
      const rank = rankByCmd.get(commandId);
      if (colorLabel && colorKey) {
        col.scenarioNote = rank !== undefined ? `${colorLabel} ${rank}` : colorLabel;
        col.scenarioTone = 'accent';
        col.uafSport = { color: colorKey, commandId, rank };
      }
    }
  }
}

function venusAssetUrl(
  key: string | undefined,
  origin: string | undefined,
  cachedVenusAssets: ReadonlySet<string> | undefined
): string | undefined {
  if (!key || !origin || !cachedVenusAssets?.has(key)) return undefined;
  return `${origin.replace(/\/+$/, '')}/api/assets/venus/${key}`;
}

const GM_GODDESS_NAME: Record<GrandMastersColor, string> = {
  red: 'Darley',
  blue: 'Godolphin',
  yellow: 'Byerley'
};

function evaluateGrandMastersSlots(
  slotColors: readonly (GrandMastersColor | 'empty')[]
): Pick<
  GrandMastersDuelState,
  | 'slot1'
  | 'slot5'
  | 'filledCount'
  | 'remainingSlots'
  | 'layer2'
  | 'layer3'
  | 'apex'
  | 'status'
  | 'winner'
  | 'slot1Count'
  | 'slot5Count'
  | 'summary'
  | 'goddessNotes'
> {
  return evaluateGmSlots(slotColors);
}

const GM_ACTION_COMMAND_LABELS: Record<number, GrandMastersActionShard['label']> = {
  301: 'Rest',
  401: 'Rec',
  701: 'Rec',
  801: 'Race',
  901: 'Race'
};

function extractGrandMastersActionShards(
  venusSet: Record<string, unknown> | null,
  origin?: string,
  cachedVenus?: ReadonlySet<string>
): GrandMastersActionShard[] {
  if (!venusSet) return [];
  const spiritCmds = getVenusCommandArray(venusSet);
  const byLabel = new Map<GrandMastersActionShard['label'], GrandMastersActionShard>();
  for (const entry of spiritCmds) {
    if (!isRecord(entry)) continue;
    const cmdId = asInt(entry.command_id);
    const cmdType = asInt(entry.command_type);
    const label: GrandMastersActionShard['label'] | undefined =
      GM_ACTION_COMMAND_LABELS[cmdId] ??
      (cmdType === 7
        ? 'Rest'
        : cmdType === 3
          ? 'Rec'
          : cmdType === 4 || cmdType === 8
            ? 'Race'
            : undefined);
    if (!label) continue;
    const color = decodeGrandMastersColor(entry);
    if (color === 'empty') continue;
    const doubled =
      asInt(entry.is_boost) > 0 || asInt(entry.is_double) > 0 || asInt(entry.spirit_num) >= 2;
    const rawSpiritId = asInt(entry.spirit_id);
    const spiritId = rawSpiritId > 0 ? rawSpiritId : deriveGrandMastersSpiritId(color, 'hint');
    if (!byLabel.has(label)) {
      byLabel.set(label, {
        label,
        color,
        spiritId,
        image: venusAssetUrl(`fragment_${spiritId}`, origin, cachedVenus),
        doubled
      });
    }
  }
  const order: readonly GrandMastersActionShard['label'][] = ['Rest', 'Rec', 'Race'];
  return order
    .map((label) => byLabel.get(label))
    .filter((item): item is GrandMastersActionShard => Boolean(item));
}

export function computeGrandMastersDuel(params: {
  fragments: readonly GrandMastersFragmentSlot[];
  facilities?: readonly CareerFacilityColumn[];
  actionShards?: readonly GrandMastersActionShard[];
  turn: number;
  companionHttpOrigin?: string;
  cachedVenusAssets?: ReadonlySet<string>;
  strategy?: GmStrategyPlan;
}): GrandMastersDuelState {
  const baseColors = params.fragments.map((f) => f.color);
  const current = evaluateGrandMastersSlots(baseColors);

  const nextRace = GM_RACES.find((r) => r.turn >= params.turn) ?? null;

  const actionShards = [...(params.actionShards ?? [])];
  const turnOptions: GrandMastersDuelOption[] = [];
  const pushOption = (
    label: string,
    facilityIndex: number | null,
    addedColor: GrandMastersColor,
    doubled: boolean,
    spiritId?: number,
    image?: string
  ) => {
    const addCount: 1 | 2 = doubled && current.remainingSlots >= 2 ? 2 : 1;
    const simulated = [...baseColors];
    let added = 0;
    const filledIndices: number[] = [];
    for (let i = 0; i < 8 && added < addCount; i += 1) {
      if (simulated[i] === 'empty') {
        simulated[i] = addedColor;
        filledIndices.push(i);
        added += 1;
      }
    }
    const next = evaluateGrandMastersSlots(simulated);
    const outcomeTone: GrandMastersDuelOption['outcomeTone'] =
      next.apex === 'tie' ? 'tie' : next.apex !== 'empty' ? next.apex : (next.slot1 ?? 'neutral');
    let fit: GrandMastersDuelOption['fit'] = 'neutral';
    const strat = params.strategy;
    if (strat && !strat.targetEliminatedOnTablet) {
      const target = strat.targetColor;
      const hitAnchor = filledIndices.includes(0) || filledIndices.includes(4);
      const eliminatesTarget =
        !current.goddessNotes[target].eliminated && next.goddessNotes[target].eliminated;
      const guaranteesTarget =
        next.status === 'guaranteed' &&
        next.winner === target &&
        !(current.status === 'guaranteed' && current.winner === target);
      const fixesCoinFlip =
        current.status === 'coin_flip' && next.winner === target && next.status !== 'coin_flip';
      const hurtsLead =
        current.winner === target &&
        current.status === 'leading' &&
        (next.status === 'coin_flip' || next.winner !== target);
      if (guaranteesTarget || fixesCoinFlip || (hitAnchor && addedColor === target)) {
        fit = 'target';
      } else if (
        eliminatesTarget ||
        hurtsLead ||
        (hitAnchor && addedColor !== target && strat.targetUrgency === 'critical')
      ) {
        fit = 'risk';
      } else if (addedColor === target) {
        fit = 'target';
      }
    }
    turnOptions.push({
      label,
      facilityIndex,
      addedColor,
      spiritId,
      image,
      count: addCount,
      outcomeLabel: next.summary,
      outcomeTone,
      fit
    });
  };

  if (current.remainingSlots > 0) {
    for (const fac of params.facilities ?? []) {
      if (!fac.gmShardColor) continue;
      pushOption(
        fac.shortLabel,
        fac.facilityIndex,
        fac.gmShardColor,
        Boolean(fac.gmShardDoubled),
        fac.gmShardSpiritId,
        fac.gmShardImage
      );
    }
    for (const act of actionShards) {
      pushOption(act.label, null, act.color, act.doubled, act.spiritId, act.image);
    }
  }

  const spiritUrlForSlot = (
    slotIdx: number,
    color: GrandMastersColor | 'empty'
  ): string | undefined => {
    if (color === 'empty') return undefined;
    const spiritId = params.fragments[slotIdx]?.spiritId;
    if (!spiritId || spiritId <= 0) return undefined;
    return venusAssetUrl(
      `spirit_${spiritId}`,
      params.companionHttpOrigin,
      params.cachedVenusAssets
    );
  };

  const layer2Images: [
    string | undefined,
    string | undefined,
    string | undefined,
    string | undefined
  ] = [
    spiritUrlForSlot(0, current.layer2[0]),
    spiritUrlForSlot(2, current.layer2[1]),
    spiritUrlForSlot(4, current.layer2[2]),
    spiritUrlForSlot(6, current.layer2[3])
  ];
  const layer3Images: [string | undefined, string | undefined] = [
    spiritUrlForSlot(0, current.layer3[0]),
    spiritUrlForSlot(4, current.layer3[1])
  ];
  const apexCharaId =
    current.apex === 'red'
      ? 9040
      : current.apex === 'blue'
        ? 9041
        : current.apex === 'yellow'
          ? 9042
          : 0;
  const apexImage =
    apexCharaId > 0
      ? (venusAssetUrl(
          `venus_${apexCharaId}`,
          params.companionHttpOrigin,
          params.cachedVenusAssets
        ) ??
        venusAssetUrl(
          `venus_icon_${apexCharaId}`,
          params.companionHttpOrigin,
          params.cachedVenusAssets
        ))
      : undefined;

  return {
    ...current,
    layer2Images: layer2Images.some(Boolean) ? layer2Images : undefined,
    layer3Images: layer3Images.some(Boolean) ? layer3Images : undefined,
    apexImage,
    nextRaceLabel: nextRace?.shortLabel ?? null,
    nextRaceTurnsUntil: nextRace ? nextRace.turn - params.turn : null,
    actionShards,
    turnOptions,
    ...(params.strategy ? { strategy: params.strategy.summary } : {})
  };
}

export function computeAkikawaFanFest(params: {
  scenarioId: number;
  turn: number;
  bond: number;
  fans: number;
  rawAptitudes: LiveCareerViewModel['rawAptitudes'];
}): CareerAkikawaFanFest {
  const applicable = params.scenarioId !== 6;
  const turfGrade = params.rawAptitudes?.ground[0] ?? 'A';
  const dirtGrade = params.rawAptitudes?.ground[1] ?? 'G';
  const isStrong = (g: AptitudeGradeValue) => g === 'A' || g === 'S';
  const isDirt = isStrong(dirtGrade) && !isStrong(turfGrade);
  const fanTarget = isDirt ? 60000 : 70000;
  const bondTarget = 60;
  const done = params.turn > 54;
  const ready = applicable && !done && params.bond >= bondTarget && params.fans >= fanTarget;
  return {
    applicable,
    bond: params.bond,
    bondTarget,
    fans: params.fans,
    fanTarget,
    isDirt,
    ready,
    done
  };
}

export function computeRunCounters(params: {
  turnHistory: readonly TurnHistoryEntry[];
  cardId: number;
  scenarioId: number;
  currentTurn: number;
  totalRaces: number;
  currentFacilities: readonly CareerFacilityColumn[];
}): CareerRunCounters {
  const entries = params.turnHistory
    .filter(
      (entry) =>
        entry.cardId === params.cardId &&
        entry.scenarioId === params.scenarioId &&
        entry.turn <= params.currentTurn
    )
    .sort((a, b) => a.turn - b.turn);

  let rests = 0;
  let recreations = 0;
  let historyRaces = 0;
  let failed = 0;
  let atRisk = 0;
  let rainbows = 0;
  let lastRainbowTurn: number | null = null;

  for (let i = 1; i < entries.length; i += 1) {
    const prev = entries[i - 1]!;
    const cur = entries[i]!;
    const deltas: [number, number, number, number, number] = [
      cur.stats[0] - prev.stats[0],
      cur.stats[1] - prev.stats[1],
      cur.stats[2] - prev.stats[2],
      cur.stats[3] - prev.stats[3],
      cur.stats[4] - prev.stats[4]
    ];
    const statGain = deltas[0] + deltas[1] + deltas[2] + deltas[3] + deltas[4];
    const fanGain = cur.fans - prev.fans;
    const energyGain = cur.energy - prev.energy;
    const moodGain = cur.mood - prev.mood;
    const anyStatDrop = deltas.some((d) => d <= -5);

    if (cur.raceResult || fanGain > 50) {
      historyRaces += 1;
    } else if (anyStatDrop && moodGain <= 0) {
      failed += 1;
    } else if (statGain <= 0 && energyGain >= 20 && moodGain <= 0) {
      rests += 1;
    } else if (statGain <= 0 && moodGain > 0) {
      recreations += 1;
    } else if (statGain > 0) {
      const trainedFac = inferTrainedFacilityFromHistoryPair(prev, cur);
      if (
        trainedFac !== null &&
        prev.offeredFailRates &&
        (prev.offeredFailRates[trainedFac] ?? 0) >= 25
      ) {
        atRisk += 1;
      }
      const exactRainbow =
        trainedFac !== null && prev.offeredRainbowFlags
          ? Boolean(prev.offeredRainbowFlags[trainedFac])
          : statGain >= 38;
      if (exactRainbow) {
        rainbows += 1;
        lastRainbowTurn = prev.turn;
      }
    }
  }

  const hasCurrentRainbow = params.currentFacilities.some((f) => f.rainbowCount > 0);
  const turnsSinceRainbow = hasCurrentRainbow
    ? 0
    : lastRainbowTurn !== null
      ? Math.max(0, params.currentTurn - lastRainbowTurn)
      : entries.length > 0
        ? Math.max(0, params.currentTurn - entries[0]!.turn)
        : 0;

  return {
    rests,
    recreations,
    races: Math.max(params.totalRaces, historyRaces),
    failed,
    atRisk,
    rainbows,
    turnsSinceRainbow
  };
}

function buildScenarioTracker(
  scenarioId: number,
  scenarioName: string,
  turnNumber: number,
  turn: LiveTrainingTurnPayload | null,
  overlay: PacketOverlay | null,
  extras?: {
    akikawaBond: number;
    happyMeekFacility: string | null;
    facilityLevels: [number, number, number, number, number];
    milestones: readonly CareerTimelineMilestone[];
    scenarioSchedules?: MasterScenarioSchedules;
    companionHttpOrigin?: string;
    cachedVenusAssets?: ReadonlySet<string>;
    facilities?: readonly CareerFacilityColumn[];
    energy?: number;
    maxEnergy?: number;
    mood?: number;
    raceBonusPct?: number;
    deckPartners?: readonly CareerDeckPartner[];
    hasNegativeCondition?: boolean;
  }
): ScenarioTrackerData | null {
  const memState = turn?.scenario?.state ?? null;
  const pktData = overlay?.data ?? null;
  const pktCommon = overlay?.common ?? null;

  if (scenarioId === 1) {
    const goals = (extras?.milestones ?? []).filter(
      (m) => m.kind === 'goal' || m.kind === 'debut' || m.kind === 'fans'
    );
    const completedGoals = goals.filter((m) => m.completed).length;
    const nextGoal = goals.find((m) => !m.completed) ?? null;
    return {
      kind: 'ura',
      akikawaBond: extras?.akikawaBond ?? 0,
      akikawaTarget: 60,
      happyMeekPresent: Boolean(extras?.happyMeekFacility),
      happyMeekFacility: extras?.happyMeekFacility ?? null,
      facilityLevels: extras?.facilityLevels ?? [1, 1, 1, 1, 1],
      completedGoals,
      totalGoals: goals.length,
      nextGoalLabel: nextGoal ? nextGoal.label : null
    };
  }

  if (scenarioId === 2) {
    const teamSet = getScenarioDataset(pktData, pktCommon, 'team_data_set');
    const cmds = Array.isArray(teamSet?.command_info_array) ? teamSet.command_info_array : [];
    let spiritExplosionCount = 0;
    let spiritTrainingCount = 0;
    for (const cmd of cmds) {
      if (!isRecord(cmd)) continue;
      if (Array.isArray(cmd.soul_event_partner_array)) {
        spiritExplosionCount += cmd.soul_event_partner_array.length;
      }
      if (Array.isArray(cmd.guide_event_partner_array)) {
        spiritTrainingCount += cmd.guide_event_partner_array.length;
      }
    }
    const schedule = extras?.scenarioSchedules?.aoharu.length
      ? extras.scenarioSchedules.aoharu
      : [24, 36, 48, 60, 72];
    const nextCupTurn = schedule.find((t) => t >= turnNumber) ?? null;
    const rawRank = asOptionalInt(
      isRecord(teamSet?.team_data) ? teamSet.team_data.team_rank : teamSet?.team_rank
    );
    const rankLabels = ['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S'];
    return {
      kind: 'aoharu',
      teamRank: rawRank !== null ? (rankLabels[rawRank - 1] ?? `R${rawRank}`) : null,
      spiritTrainingCount,
      spiritExplosionCount,
      nextCupTurn,
      turnsUntilCup: nextCupTurn !== null ? Math.max(0, nextCupTurn - turnNumber) : null
    };
  }

  if (scenarioId === 4 || memState?.scenario === 'trackblazer') {
    const rawItems = Array.isArray(memState?.items) ? memState.items : [];
    const items: TrackblazerShopEntry[] = rawItems.filter(isRecord).map((item) => ({
      itemId: asInt(item.item_id),
      name: typeof item.name === 'string' && item.name ? item.name : `Item ${asInt(item.item_id)}`,
      effect: typeof item.effect === 'string' ? item.effect : '',
      worth: typeof item.worth === 'string' ? item.worth : null,
      coins: asInt(item.coin_num),
      originalCoins: asInt(item.original_coin_num),
      bought: asInt(item.bought),
      limit: asInt(item.limit, 1),
      turnsLeft: asInt(item.turns_left)
    }));
    const rawOwned = Array.isArray(memState?.owned) ? memState.owned : [];
    const owned: TrackblazerOwnedEntry[] = rawOwned.filter(isRecord).map((item) => ({
      itemId: asInt(item.item_id),
      name: typeof item.name === 'string' && item.name ? item.name : `Item ${asInt(item.item_id)}`,
      effect: typeof item.effect === 'string' ? item.effect : '',
      count: asInt(item.count, 1)
    }));
    const freeSet = getScenarioDataset(pktData, pktCommon, 'free_data_set');
    return {
      kind: 'trackblazer',
      coins: asInt(memState?.coins, asInt(freeSet?.coin_num)),
      saleValue: asInt(memState?.sale_value),
      winPoints: asInt(memState?.win_points, asInt(freeSet?.win_points)),
      items,
      owned
    };
  }

  if (scenarioId === 5 || memState?.type === 'grand_masters') {
    const runObj = isRecord(memState?.run) ? memState.run : null;
    const origin = extras?.companionHttpOrigin;
    const cachedVenus = extras?.cachedVenusAssets;
    const fragments: GrandMastersFragmentSlot[] = Array.from({ length: 8 }, (_, index) => ({
      index,
      color: 'empty',
      label: `Slot ${index + 1}: Empty`
    }));

    const venusSet = getScenarioDataset(pktData, pktCommon, 'venus_data_set');
    const hasPacketSpiritSlots = Array.isArray(venusSet?.spirit_info_array);
    const packetSpiritSlots = hasPacketSpiritSlots
      ? (venusSet.spirit_info_array as unknown[]).filter(isRecord)
      : [];
    const hasObservedMemorySlots = Array.isArray(memState?.observed_slots);
    const observedMemorySlots = hasObservedMemorySlots
      ? (memState.observed_slots as unknown[]).filter(isRecord)
      : [];

    const applyRawSlots = (slots: Record<string, unknown>[], zeroBased?: boolean) => {
      const useZeroBased = zeroBased ?? slots.some((slot) => asInt(slot.spirit_num, -1) === 0);
      for (const slot of slots) {
        const rawNum = asInt(slot.spirit_num, -1);
        const idx = useZeroBased ? rawNum : rawNum - 1;
        if (idx < 0 || idx >= 8) continue;
        const color = decodeGrandMastersColor(slot);
        const spiritId = asInt(slot.spirit_id);
        if (color !== 'empty' || spiritId > 0) {
          const spriteKey = spiritId > 0 ? `fragment_${spiritId}` : undefined;
          fragments[idx] = {
            index: idx,
            color: color !== 'empty' ? color : 'empty',
            label: `Slot ${idx + 1}: ${(color !== 'empty' ? color : 'fragment').toUpperCase()}`,
            spiritId: spiritId > 0 ? spiritId : undefined,
            spriteKey,
            image: venusAssetUrl(spriteKey, origin, cachedVenus)
          };
        }
      }
    };

    if (hasPacketSpiritSlots) {
      applyRawSlots(packetSpiritSlots, false);
    } else if (hasObservedMemorySlots) {
      applyRawSlots(observedMemorySlots, true);
    } else if (Array.isArray(runObj?.pending_slots)) {
      runObj.pending_slots.slice(0, 8).forEach((slot, idx) => {
        if (!isRecord(slot)) return;
        const color = decodeGrandMastersColor(slot);
        const rawSpiritId = asInt(slot.spirit_id);
        const trainingHint = typeof slot.training === 'string' ? slot.training : null;
        if (color !== 'empty') {
          const spiritId =
            rawSpiritId > 0 ? rawSpiritId : deriveGrandMastersSpiritId(color, trainingHint);
          const spriteKey = spiritId > 0 ? `fragment_${spiritId}` : undefined;
          fragments[idx] = {
            index: idx,
            color,
            label: `Slot ${idx + 1}: ${color.toUpperCase()}${trainingHint ? ` (${trainingHint})` : ''}`,
            spiritId: spiritId > 0 ? spiritId : undefined,
            spriteKey,
            image: venusAssetUrl(spriteKey, origin, cachedVenus)
          };
        }
      });
    } else if (Array.isArray(runObj?.bottom_slots)) {
      applyRawSlots(runObj.bottom_slots.filter(isRecord));
    }

    let red = 0;
    let blue = 0;
    let yellow = 0;
    if (Array.isArray(memState?.goddess_levels)) {
      red = asInt(memState.goddess_levels[0]);
      blue = asInt(memState.goddess_levels[1]);
      yellow = asInt(memState.goddess_levels[2]);
    } else if (Array.isArray(runObj?.goddess_levels)) {
      red = asInt(runObj.goddess_levels[0]);
      blue = asInt(runObj.goddess_levels[1]);
      yellow = asInt(runObj.goddess_levels[2]);
    } else if (isRecord(runObj?.goddess_levels)) {
      red = asInt(runObj.goddess_levels.red);
      blue = asInt(runObj.goddess_levels.blue);
      yellow = asInt(runObj.goddess_levels.yellow);
    }

    if (Array.isArray(venusSet?.venus_chara_info_array)) {
      for (const entry of venusSet.venus_chara_info_array) {
        if (!isRecord(entry)) continue;
        const cid = asInt(entry.chara_id);
        const lv = asInt(entry.venus_level);
        if (cid === 9040 || cid === 1) red = lv;
        if (cid === 9041 || cid === 2) blue = lv;
        if (cid === 9042 || cid === 3) yellow = lv;
      }
    }

    const goddessRedImg =
      venusAssetUrl('venus_icon_9040', origin, cachedVenus) ??
      venusAssetUrl('venus_level_9040', origin, cachedVenus) ??
      venusAssetUrl('venus_9040', origin, cachedVenus);
    const goddessBlueImg =
      venusAssetUrl('venus_icon_9041', origin, cachedVenus) ??
      venusAssetUrl('venus_level_9041', origin, cachedVenus) ??
      venusAssetUrl('venus_9041', origin, cachedVenus);
    const goddessYellowImg =
      venusAssetUrl('venus_icon_9042', origin, cachedVenus) ??
      venusAssetUrl('venus_level_9042', origin, cachedVenus) ??
      venusAssetUrl('venus_9042', origin, cachedVenus);
    const goddessImages =
      goddessRedImg || goddessBlueImg || goddessYellowImg
        ? { red: goddessRedImg, blue: goddessBlueImg, yellow: goddessYellowImg }
        : undefined;

    const hasActiveWisdom = Boolean(
      overlay?.activeGoddessIds.has(9040) ||
      overlay?.activeGoddessIds.has(9041) ||
      overlay?.activeGoddessIds.has(9042)
    );
    const hasAuthoritativeSlots = hasPacketSpiritSlots || hasObservedMemorySlots;
    const readyToAbsorb =
      !hasActiveWisdom &&
      (hasAuthoritativeSlots
        ? fragments.every((slot) => slot.color !== 'empty')
        : Boolean(memState?.ready_to_absorb) || fragments.every((slot) => slot.color !== 'empty'));

    let activeEffectLabel: string | null = readyToAbsorb ? 'Wisdom Ready' : null;
    if (overlay?.activeGoddessIds.has(9040)) activeEffectLabel = 'Darley Wisdom Active';
    else if (overlay?.activeGoddessIds.has(9041)) activeEffectLabel = 'Godolphin Wisdom Active';
    else if (overlay?.activeGoddessIds.has(9042)) activeEffectLabel = 'Byerley Wisdom Active';

    const actionShards = extractGrandMastersActionShards(venusSet, origin, cachedVenus);
    const ancestorsPartner = (extras?.deckPartners ?? []).find((p) => isAncestorsDeckPartner(p));
    const ancestorsDatesDone = ancestorsPartner?.groupOutingSteps
      ? ancestorsPartner.groupOutingSteps.reduce((sum, step) => sum + step, 0)
      : 0;
    const gmStrategy = planGrandMastersStrategy({
      turn: turnNumber,
      energy: extras?.energy ?? 100,
      maxEnergy: extras?.maxEnergy ?? 100,
      mood: extras?.mood ?? 5,
      goddessLevels: { red, blue, yellow },
      fragments,
      readyToAbsorb,
      activeGoddessColor: activeGoddessColorFromLabelOrIds({
        activeGoddessIds: overlay?.activeGoddessIds,
        activeEffectLabel
      }),
      raceBonusPct: extras?.raceBonusPct ?? 0,
      hasAncestors: Boolean(ancestorsPartner),
      ancestorsDatesDone,
      hasNegativeCondition: Boolean(extras?.hasNegativeCondition),
      actionShards
    });
    const duel = computeGrandMastersDuel({
      fragments,
      facilities: extras?.facilities,
      actionShards,
      turn: turnNumber,
      companionHttpOrigin: origin,
      cachedVenusAssets: cachedVenus,
      strategy: gmStrategy
    });

    return {
      kind: 'grand_masters',
      readyToAbsorb,
      unresolvedSlots: hasPacketSpiritSlots ? 0 : asInt(memState?.unresolved_slots),
      fragments,
      goddessLevels: { red, blue, yellow },
      goddessImages,
      activeEffectLabel,
      duel
    };
  }

  if (scenarioId === 3 || memState?.type === 'grand_live') {
    const cap = Math.max(100, asInt(memState?.cap, 400));
    const liveSet = getScenarioDataset(pktData, pktCommon, 'live_data_set');
    const perfInfo = isRecord(liveSet?.live_performance_info)
      ? liveSet.live_performance_info
      : null;
    const tokens: GrandLiveTokenEntry[] = [
      { key: 'dance', label: 'Dance', value: asInt(memState?.dance, asInt(perfInfo?.dance)), cap },
      {
        key: 'passion',
        label: 'Passion',
        value: asInt(memState?.passion, asInt(perfInfo?.passion)),
        cap
      },
      { key: 'vocal', label: 'Vocal', value: asInt(memState?.vocal, asInt(perfInfo?.vocal)), cap },
      {
        key: 'visual',
        label: 'Visual',
        value: asInt(memState?.visual, asInt(perfInfo?.visual)),
        cap
      },
      {
        key: 'mental',
        label: 'Mental',
        value: asInt(memState?.mental, asInt(perfInfo?.mental)),
        cap
      }
    ];
    const liveSchedule = extras?.scenarioSchedules?.grandLive.length
      ? extras.scenarioSchedules.grandLive
      : [24, 36, 48, 60, 72];
    const nextConcertTurn = liveSchedule.find((t) => t >= turnNumber) ?? null;
    return {
      kind: 'grand_live',
      tokens,
      nextSongLabel: null,
      ownedSongsCount: Array.isArray(liveSet?.master_live_id_array)
        ? liveSet.master_live_id_array.length
        : 0,
      nextConcertTurn
    };
  }

  if (scenarioId === 6) {
    const arcSet = getScenarioDataset(pktData, pktCommon, 'arc_data_set');
    const arcInfo = isRecord(arcSet?.arc_info) ? arcSet.arc_info : null;
    const selectionInfo = isRecord(arcSet?.selection_info) ? arcSet.selection_info : null;
    const selectionRivals = Array.isArray(selectionInfo?.selection_rival_info_array)
      ? selectionInfo.selection_rival_info_array.filter(isRecord)
      : [];
    const rawApproval = asOptionalInt(arcInfo?.approval_rate);
    const expectationGauge = rawApproval !== null ? Math.round(rawApproval) / 10 : null;
    const starGauge = Math.min(
      5,
      Math.max(0, selectionRivals.length || asInt(arcInfo?.potential_level))
    );
    const ssMatchReady = Boolean(
      selectionRivals.length > 0 || (arcInfo && asInt(arcInfo.ss_match_flag) > 0)
    );
    return {
      kind: 'project_larc',
      aptitudePoints: asInt(arcInfo?.global_exp),
      starGauge,
      ssMatchReady,
      expectationGauge
    };
  }

  if (scenarioId === 7) {
    const sportSet = getScenarioDataset(pktData, pktCommon, 'sport_data_set');
    const genres = Array.isArray(sportSet?.training_array) ? sportSet.training_array : [];
    let blue = 0;
    let red = 0;
    let yellow = 0;
    const sportByKey = new Map<string, UafSportCell>();
    for (const item of genres) {
      if (!isRecord(item)) continue;
      const commandId = asInt(item.command_id);
      const decodedColor =
        commandId >= 2100 && commandId < 2400 ? Math.floor((commandId - 2000) / 100) : 0;
      const facIdx = COMMAND_ID_TO_FACILITY_INDEX[commandId];
      if (facIdx === undefined) continue;
      const color = asInt(item.color_id, decodedColor);
      const level = asInt(item.sport_rank);
      const colorName: UafSportCell['color'] | null =
        color === 1 ? 'blue' : color === 2 ? 'red' : color === 3 ? 'yellow' : null;
      if (!colorName) continue;
      const key = `${colorName}-${facIdx}`;
      const existing = sportByKey.get(key);
      if (!existing || level > existing.rank) {
        sportByKey.set(key, { color: colorName, facilityIndex: facIdx, rank: level });
      }
    }
    const sports: UafSportCell[] = [...sportByKey.values()];
    for (const cell of sports) {
      if (cell.color === 'blue') blue += cell.rank;
      else if (cell.color === 'red') red += cell.rank;
      else yellow += cell.rank;
    }
    const activeHeats = Array.isArray(sportSet?.effected_stance_array)
      ? sportSet.effected_stance_array.filter(
          (entry) => isRecord(entry) && asInt(entry.remain_count, 1) > 0
        ).length
      : 0;
    const targetRank =
      turnNumber <= 24
        ? 10
        : turnNumber <= 36
          ? 20
          : turnNumber <= 48
            ? 30
            : turnNumber <= 60
              ? 40
              : 50;
    return {
      kind: 'uaf',
      blueLevel: blue,
      redLevel: red,
      yellowLevel: yellow,
      heatCount: asInt(sportSet?.heat_count, activeHeats),
      targetRank,
      sports: sports.sort(
        (a, b) =>
          ['blue', 'red', 'yellow'].indexOf(a.color) - ['blue', 'red', 'yellow'].indexOf(b.color) ||
          a.facilityIndex - b.facilityIndex
      )
    };
  }

  if (scenarioId > 1) {
    return {
      kind: 'summary',
      scenarioName,
      metrics: [
        { label: 'Scenario ID', value: String(scenarioId) },
        { label: 'Turn', value: String(turnNumber) }
      ]
    };
  }

  return null;
}

function buildAptitudeItems(aptitudes: LiveTrainingTurnPayload['aptitudes']): {
  items: AptitudeItem[];
  raw: LiveCareerViewModel['rawAptitudes'];
} {
  if (!aptitudes) return { items: [], raw: null };
  const ground: [AptitudeGradeValue, AptitudeGradeValue] = [
    aptitudeGrade(aptitudes.ground[0]),
    aptitudeGrade(aptitudes.ground[1])
  ];
  const distance: [AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue] =
    [
      aptitudeGrade(aptitudes.distance[0]),
      aptitudeGrade(aptitudes.distance[1]),
      aptitudeGrade(aptitudes.distance[2]),
      aptitudeGrade(aptitudes.distance[3])
    ];
  const style: [AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue, AptitudeGradeValue] = [
    aptitudeGrade(aptitudes.style[0]),
    aptitudeGrade(aptitudes.style[1]),
    aptitudeGrade(aptitudes.style[2]),
    aptitudeGrade(aptitudes.style[3])
  ];

  const items: AptitudeItem[] = [
    { id: 'ground-turf', label: 'Turf', grade: ground[0], group: 'Track' },
    { id: 'ground-dirt', label: 'Dirt', grade: ground[1], group: 'Track' },
    { id: 'dist-short', label: 'Sprint', grade: distance[0], group: 'Distance' },
    { id: 'dist-mile', label: 'Mile', grade: distance[1], group: 'Distance' },
    { id: 'dist-medium', label: 'Medium', grade: distance[2], group: 'Distance' },
    { id: 'dist-long', label: 'Long', grade: distance[3], group: 'Distance' },
    { id: 'style-front', label: 'Front', grade: style[0], group: 'Style' },
    { id: 'style-pace', label: 'Pace', grade: style[1], group: 'Style' },
    { id: 'style-late', label: 'Late', grade: style[2], group: 'Style' },
    { id: 'style-end', label: 'End', grade: style[3], group: 'Style' }
  ];

  return { items, raw: { distance, style, ground } };
}

const CLICK_UPGRADE_SCENARIOS = new Set([1, 3, 4]);
const TRAININGS_PER_FACILITY_LEVEL = 4;
const MAX_FACILITY_LEVEL = 5;

function isStandardSummerCampTurn(turn: number): boolean {
  return (turn >= 37 && turn <= 40) || (turn >= 61 && turn <= 64);
}

function inferTrainedFacilityFromHistoryPair(
  prev: TurnHistoryEntry,
  next: TurnHistoryEntry
): number | null {
  if (next.turn !== prev.turn + 1) return null;
  if (isStandardSummerCampTurn(prev.turn)) return null;
  if (next.fans > prev.fans + 50) return null;

  const deltas: [number, number, number, number, number] = [
    next.stats[0] - prev.stats[0],
    next.stats[1] - prev.stats[1],
    next.stats[2] - prev.stats[2],
    next.stats[3] - prev.stats[3],
    next.stats[4] - prev.stats[4]
  ];
  if (deltas.some((d) => d < 0) || deltas.every((d) => d === 0)) return null;

  if (prev.offeredGains && prev.offeredGains.length === 5) {
    let bestFac = -1;
    let bestErr = Number.POSITIVE_INFINITY;
    for (let f = 0; f < 5; f += 1) {
      const offer = prev.offeredGains[f]!;
      const offerSum = offer[0] + offer[1] + offer[2] + offer[3] + offer[4];
      if (offerSum <= 0) continue;
      let err = 0;
      let plausible = true;
      for (let k = 0; k < 5; k += 1) {
        if (offer[k]! > 0 && deltas[k]! < Math.max(1, offer[k]! - 3)) {
          plausible = false;
          break;
        }
        err += Math.abs(deltas[k]! - offer[k]!);
      }
      if (plausible && err < bestErr) {
        bestErr = err;
        bestFac = f;
      }
    }
    if (bestFac >= 0 && bestErr <= 18) return bestFac;
  }

  const [dSpd, dSta, dPwr, dGut, dWit] = deltas;
  if (dSpd >= 8 && dPwr > 0 && dSta === 0 && dGut === 0 && dWit === 0) return 0;
  if (dSta >= 8 && dGut > 0 && dSpd === 0 && dPwr === 0 && dWit === 0) return 1;
  if (dPwr >= 8 && dSta > 0 && dSpd === 0 && dGut === 0 && dWit === 0) return 2;
  if (dGut >= 8 && dSpd > 0 && dPwr > 0 && dSta === 0 && dWit === 0) return 3;
  if (dWit >= 6 && dSpd > 0 && dSta === 0 && dPwr === 0 && dGut === 0) return 4;
  return null;
}

export function estimateFacilityUpgradeProgress(params: {
  scenarioId: number;
  turn: number;
  cardId: number;
  currentLevels: readonly (number | null)[];
  turnHistory: readonly TurnHistoryEntry[];
}): Array<{ trainingsToNextLevel: number | null; exact: boolean }> {
  const { scenarioId, turn, cardId, currentLevels, turnHistory } = params;
  const empty = () => ({ trainingsToNextLevel: null as number | null, exact: false });
  if (!CLICK_UPGRADE_SCENARIOS.has(scenarioId)) {
    return [empty(), empty(), empty(), empty(), empty()];
  }

  const sorted = turnHistory
    .filter(
      (entry) =>
        entry.scenarioId === scenarioId &&
        (cardId === 0 || entry.cardId === cardId) &&
        entry.turn <= turn
    )
    .sort((a, b) => a.turn - b.turn);

  const counts = [0, 0, 0, 0, 0];
  const seenLevelUp = [false, false, false, false, false];
  const startedFromTurnOne = turn <= 1 || (sorted.length > 0 && sorted[0]!.turn <= 1);

  for (let i = 0; i + 1 < sorted.length; i += 1) {
    const prev = sorted[i]!;
    const next = sorted[i + 1]!;
    const leveledUpThisTurn = [false, false, false, false, false];
    if (
      prev.facilityLevels &&
      next.facilityLevels &&
      !isStandardSummerCampTurn(prev.turn) &&
      !isStandardSummerCampTurn(next.turn)
    ) {
      for (let f = 0; f < 5; f += 1) {
        if ((next.facilityLevels[f] ?? 0) > (prev.facilityLevels[f] ?? 0)) {
          counts[f] = 0;
          seenLevelUp[f] = true;
          leveledUpThisTurn[f] = true;
        }
      }
    }
    const trained = inferTrainedFacilityFromHistoryPair(prev, next);
    if (trained !== null && !leveledUpThisTurn[trained]) {
      counts[trained] = (counts[trained] ?? 0) + 1;
    }
  }

  const inSummer = isStandardSummerCampTurn(turn);

  return [0, 1, 2, 3, 4].map((f) => {
    const lvl = currentLevels[f] ?? null;
    if (lvl === null) return empty();
    if (inSummer) return empty();
    if (lvl >= MAX_FACILITY_LEVEL) return { trainingsToNextLevel: 0, exact: true };

    const isExact = startedFromTurnOne || Boolean(seenLevelUp[f]);
    const c = counts[f] ?? 0;
    if (isExact) {
      const rem = TRAININGS_PER_FACILITY_LEVEL - (c % TRAININGS_PER_FACILITY_LEVEL);
      return { trainingsToNextLevel: rem, exact: true };
    }
    if (c > 0 && c < TRAININGS_PER_FACILITY_LEVEL) {
      return { trainingsToNextLevel: TRAININGS_PER_FACILITY_LEVEL - c, exact: false };
    }
    return empty();
  });
}

export function buildLiveCareerViewModel(params: {
  turn: LiveTrainingTurnPayload | null;
  packet: LiveCareerPacketPayload | null;
  catalog: CareerGameCatalog;
  benchmarks?: readonly AnalyticsRollupEntry[];
  scenarioBenchmark?: ScenarioBenchmarks | null;
  turnHistory?: readonly TurnHistoryEntry[];
  skillShopOverlay?: LiveSkillShopOverlay | null;
  sparkTargets?: SparkRerollTargets;
  isSample?: boolean;
}): LiveCareerViewModel | null {
  const {
    turn: rawTurn,
    packet,
    catalog: rawCatalog,
    benchmarks = [],
    scenarioBenchmark = null,
    turnHistory = [],
    skillShopOverlay = null,
    sparkTargets,
    isSample = false
  } = params;
  if (!rawTurn && !packet) return null;

  const catalog = isSample ? withSampleCatalogFallbacks(rawCatalog) : rawCatalog;

  const packetIsNewer = Boolean(packet && rawTurn && packet.turn > rawTurn.turn);
  const turn = packetIsNewer ? null : rawTurn;
  const sameTurnPacket = packet && (!turn || packet.turn >= turn.turn) ? packet : null;
  const overlay = extractPacketOverlay(sameTurnPacket);
  const pktChara = overlay?.charaInfo ?? null;

  const turnNumber = turn?.turn ?? sameTurnPacket?.turn ?? packet?.turn ?? 1;
  const cardId =
    turn?.card_id ||
    sameTurnPacket?.card_id ||
    packet?.card_id ||
    asInt(pktChara?.card_id) ||
    skillShopOverlay?.card_id ||
    0;
  const activeShopOverlay =
    !isSample &&
    skillShopOverlay &&
    (skillShopOverlay.card_id === 0 || cardId === 0 || skillShopOverlay.card_id === cardId)
      ? skillShopOverlay
      : null;
  const scenarioId =
    turn?.scenario_id ||
    sameTurnPacket?.scenario_id ||
    packet?.scenario_id ||
    asInt(pktChara?.scenario_id, activeShopOverlay?.scenario_id ?? 1);

  const character = catalog.characters.get(cardId);
  const traineeName = character?.name ?? (cardId > 0 ? `Trainee ${cardId}` : 'Active Trainee');
  const traineeSubtitle = character?.subtitle;
  const traineeImage = cardId > 0 ? umaPortrait(cardId) : undefined;
  const scenarioName = scenarioLabel(scenarioId) ?? `Scenario ${scenarioId}`;
  const scenarioImage = scenarioLogo(scenarioId);
  const { label: calendarLabel, maxTurns } = formatCareerCalendar(turnNumber, scenarioId);

  const stats: [number, number, number, number, number] = activeShopOverlay?.stats ??
    turn?.stats ?? [
      asInt(pktChara?.speed),
      asInt(pktChara?.stamina),
      asInt(pktChara?.power),
      asInt(pktChara?.guts),
      asInt(pktChara?.wiz)
    ];
  const statCaps: [number, number, number, number, number] = [
    turn?.stat_caps[0] || asInt(pktChara?.max_speed, 1200),
    turn?.stat_caps[1] || asInt(pktChara?.max_stamina, 1200),
    turn?.stat_caps[2] || asInt(pktChara?.max_power, 1200),
    turn?.stat_caps[3] || asInt(pktChara?.max_guts, 1200),
    turn?.stat_caps[4] || asInt(pktChara?.max_wiz, 1200)
  ];

  const energy = turn?.energy ?? asInt(pktChara?.vital, 100);
  const maxEnergy = turn?.max_energy || asInt(pktChara?.max_vital, 100);
  const mood = turn?.mood ?? asInt(pktChara?.motivation, 3);
  const skillPoints =
    activeShopOverlay?.skill_points ?? turn?.skill_points ?? asInt(pktChara?.skill_point, 0);
  const fans = turn?.fans ?? packet?.fans ?? asInt(pktChara?.fans, 0);
  const wins = turn?.win_count ?? 0;
  const races = turn?.total_races ?? 0;
  const evaluationValue = turn?.evaluation_value ?? null;

  const conditionIds =
    turn?.conditions ??
    (Array.isArray(pktChara?.chara_effect_id_array)
      ? pktChara.chara_effect_id_array.map((v) => asInt(v)).filter((v) => v > 0)
      : []);
  const conditions = decodeConditions(conditionIds);
  const hasCharming = conditionIds.includes(8);
  const hasHotTopic = conditionIds.includes(9);
  const hasFastLearner = conditionIds.includes(7);

  const gmBlueActive = Boolean(overlay?.activeGoddessIds.has(9041));
  const gmYellowActive = Boolean(overlay?.activeGoddessIds.has(9042));

  const charaNameByBaseId = new Map<number, string>();
  for (const [cid, entry] of catalog.characters) {
    const baseId = Math.floor(cid / 100);
    if (baseId > 0 && !charaNameByBaseId.has(baseId)) {
      charaNameByBaseId.set(baseId, entry.name);
    }
  }

  const deckSlots =
    turn && turn.deck.length > 0
      ? [...turn.deck].sort((a, b) => a.slot - b.slot)
      : (packet?.deck_ids ?? []).slice(0, 6).map((supportCardId, idx) => ({
          slot: idx + 1,
          support_card_id: supportCardId
        }));
  const deckSupportIds = deckSlots.map((slot) => slot.support_card_id).filter((id) => id > 0);

  const evalByCharaId = new Map<
    number,
    { bond: number; trainingFacility: number | null; storyStep: number }
  >();
  for (const ev of turn?.evaluations ?? []) {
    evalByCharaId.set(ev.chara_id, {
      bond: ev.bond,
      trainingFacility: ev.training_facility ?? null,
      storyStep: ev.story_step
    });
  }
  for (const fac of turn?.facilities ?? []) {
    for (const p of fac.partners) {
      if (!evalByCharaId.has(p.chara_id)) {
        evalByCharaId.set(p.chara_id, {
          bond: p.bond,
          trainingFacility: fac.facility,
          storyStep: 0
        });
      }
    }
  }

  const hintByPosition = new Set<number>();
  if (overlay) {
    for (const cmd of overlay.commands.values()) {
      for (const pos of cmd.hintPositions) hintByPosition.add(pos);
    }
  }

  const deckBonuses = computeDeckBonuses({
    deckSlots: deckSlots.map((slot, idx) => {
      const pos = slot.slot >= 1 && slot.slot <= 6 ? slot.slot : idx + 1;
      return {
        slot: pos,
        supportCardId: slot.support_card_id,
        limitBreak: overlay?.limitBreaksBySlot.get(pos) ?? null,
        exp: overlay?.expBySlot.get(pos) ?? null
      };
    }),
    supportCardEffects:
      catalog.supportCardEffects && catalog.supportCardEffects.size > 0
        ? catalog.supportCardEffects
        : isSample
          ? SAMPLE_DECK_EFFECTS
          : undefined,
    supportCardLevels: catalog.supportCardLevels
  });

  const seenEventStoryIds = new Set<number>();
  for (const entry of turnHistory) {
    if (entry.cardId !== cardId || entry.scenarioId !== scenarioId) continue;
    for (const sid of entry.eventStoryIds ?? []) {
      seenEventStoryIds.add(sid);
    }
  }

  const deckPartners: CareerDeckPartner[] = [];
  const partnerBySlot = new Map<number, CareerDeckPartner>();
  const partnerByCharaId = new Map<number, CareerDeckPartner>();

  for (let i = 0; i < deckSlots.length; i += 1) {
    const slot = deckSlots[i]!;
    const position = slot.slot >= 1 && slot.slot <= 6 ? slot.slot : i + 1;
    const cardData = catalog.supportCards.get(slot.support_card_id);
    const cardPassives = deckBonuses.perCard.get(slot.support_card_id);
    const display = cardData ? supportCardDisplay(cardData) : null;
    const typeIcon = cardData ? supportTypeToStatIcon(cardData.type) : null;
    const isFriendOrGroup = typeIcon === 'friend' || typeIcon === 'group';
    const rarityLabel = supportRarityLabel(cardData?.rarity);

    const directEval =
      evalByCharaId.get(position) ??
      evalByCharaId.get(slot.support_card_id) ??
      (overlay?.evaluationMap.has(position)
        ? {
            bond: overlay.evaluationMap.get(position)!,
            trainingFacility: null,
            storyStep: overlay.storyStepMap.get(position) ?? 0
          }
        : undefined);

    const chainIds =
      slot.support_card_id > 0 ? (catalog.supportChains?.get(slot.support_card_id) ?? []) : [];
    const defaultChainTotal = isFriendOrGroup
      ? 5
      : rarityLabel === 'SSR'
        ? 3
        : rarityLabel === 'SR'
          ? 2
          : rarityLabel === 'R'
            ? 0
            : 3;
    const chainTotal = chainIds.length > 0 ? chainIds.length : defaultChainTotal;
    let historyChainSteps = 0;
    for (let cIdx = 0; cIdx < chainIds.length; cIdx += 1) {
      if (seenEventStoryIds.has(chainIds[cIdx]!)) {
        historyChainSteps = Math.max(historyChainSteps, cIdx + 1);
      }
    }
    const rawStoryStep = Math.max(
      directEval?.storyStep ?? 0,
      overlay?.storyStepMap.get(position) ?? 0,
      historyChainSteps
    );
    const chainStep = Math.max(0, Math.min(chainTotal, rawStoryStep));

    const bond = directEval?.bond ?? 0;
    const cutoff = usefulBondCutoff(
      {
        charaId: position,
        supportCardId: slot.support_card_id,
        isFriendOrGroup,
        isSpecialNpc: false
      },
      scenarioId
    );
    const partner: CareerDeckPartner = {
      slot: position,
      supportCardId: slot.support_card_id,
      charaId: position,
      name: display?.character ?? cardData?.name ?? `Support ${slot.support_card_id}`,
      title: display?.title,
      image: slot.support_card_id > 0 ? supportCardHalf(slot.support_card_id) : undefined,
      type: typeIcon,
      rarity: rarityLabel,
      limitBreak: overlay?.limitBreaksBySlot.get(position) ?? null,
      level: cardPassives?.level ?? null,
      raceBonusPct: cardPassives?.raceBonusPct,
      fanBonusPct: cardPassives?.fanBonusPct,
      hintGainPerHit: 1 + (cardPassives?.hintLevelBonus ?? 0),
      bond,
      cutoff,
      trainingBondGain: 0,
      trainingUsefulBondGain: 0,
      reachesCutoff: false,
      unlocksRainbow: false,
      isFriendOrGroup,
      isSpecialNpc: false,
      hasHint: hintByPosition.has(position),
      facilityIndex: directEval?.trainingFacility ?? null,
      isRainbowReady: !isFriendOrGroup && bond >= 80,
      chainStep,
      chainTotal,
      groupOutingSteps: overlay?.groupOutingStepsMap.get(position)
    };
    deckPartners.push(partner);
    partnerBySlot.set(position, partner);
    partnerByCharaId.set(position, partner);
    if (slot.support_card_id > 0) {
      partnerByCharaId.set(slot.support_card_id, partner);
    }
  }

  const activeFacilityPartnerIds = new Set<number>();
  for (const fac of turn?.facilities ?? []) {
    for (const p of fac.partners) activeFacilityPartnerIds.add(p.chara_id);
  }
  if (overlay) {
    for (const cmd of overlay.commands.values()) {
      for (const pos of cmd.partnerPositions) activeFacilityPartnerIds.add(pos);
    }
  }

  const npcIdsToTrack = new Set<number>(Object.keys(SPECIAL_NPCS).map(Number));
  for (const id of evalByCharaId.keys()) {
    if (id >= 100) npcIdsToTrack.add(id);
  }
  for (const id of overlay?.evaluationMap.keys() ?? []) {
    if (id >= 100) npcIdsToTrack.add(id);
  }

  for (const idNum of npcIdsToTrack) {
    const ev = evalByCharaId.get(idNum);
    const pktBond = overlay?.evaluationMap.get(idNum);
    if (!ev && pktBond === undefined) continue;
    const resolved = resolveNpcInfo(idNum, scenarioId, catalog);
    if (!resolved) continue;
    if (deckPartners.some((p) => p.isSpecialNpc && p.name === resolved.name)) {
      continue;
    }
    const bond = ev?.bond ?? pktBond ?? 0;
    const cutoff = usefulBondCutoff(
      {
        charaId: resolved.resolvedCharaId,
        supportCardId: null,
        isFriendOrGroup: false,
        isSpecialNpc: true
      },
      scenarioId
    );
    const npcPartner: CareerDeckPartner = {
      slot: 100 + idNum,
      supportCardId: null,
      charaId: idNum,
      name: resolved.name,
      initials: resolved.initials,
      image: resolved.image,
      type: null,
      limitBreak: null,
      bond,
      cutoff,
      trainingBondGain: 0,
      trainingUsefulBondGain: 0,
      reachesCutoff: false,
      isFriendOrGroup: false,
      isSpecialNpc: true,
      hasHint: hintByPosition.has(idNum),
      facilityIndex: ev?.trainingFacility ?? null,
      isRainbowReady: false,
      chainStep: 0,
      chainTotal: 0
    };
    const isPresentOnFacility =
      npcPartner.facilityIndex !== null ||
      activeFacilityPartnerIds.has(idNum) ||
      activeFacilityPartnerIds.has(resolved.resolvedCharaId);
    const hasRelevantBondOrPresence = bond > 0 || isPresentOnFacility || resolved.isAkikawa;
    if (hasRelevantBondOrPresence) {
      deckPartners.push(npcPartner);
    }
    partnerByCharaId.set(idNum, npcPartner);
    if (resolved.resolvedCharaId !== idNum && !partnerByCharaId.has(resolved.resolvedCharaId)) {
      partnerByCharaId.set(resolved.resolvedCharaId, npcPartner);
    }
  }

  const facilities: CareerFacilityColumn[] = CAREER_STAT_KEYS.map((statKey, facIdx) => {
    const turnFac = turn?.facilities.find((f) => f.facility === facIdx) ?? turn?.facilities[facIdx];
    const pktCmd = overlay?.commands.get(facIdx);

    const turnGainSum = turnFac ? turnFac.gains.reduce((sum, v) => sum + v, 0) : 0;
    const pktGainSum = pktCmd ? pktCmd.gains.reduce((sum, v) => sum + v, 0) : 0;
    const usePacketGains =
      Boolean(pktCmd) &&
      pktGainSum > 0 &&
      (!turnFac || turnGainSum === 0 || (pktCmd!.hasScenarioBonus && pktGainSum > turnGainSum));

    const rawGains: [number, number, number, number, number] = usePacketGains
      ? [...pktCmd!.gains]
      : turnFac
        ? [...turnFac.gains]
        : pktCmd
          ? [...pktCmd.gains]
          : [0, 0, 0, 0, 0];

    const compensatedGains: [number, number, number, number, number] = [
      compensateOvercap(stats[0], rawGains[0]),
      compensateOvercap(stats[1], rawGains[1]),
      compensateOvercap(stats[2], rawGains[2]),
      compensateOvercap(stats[3], rawGains[3]),
      compensateOvercap(stats[4], rawGains[4])
    ];

    const totalRawGain = rawGains.reduce((sum, v) => sum + v, 0) || (turnFac?.total_gain ?? 0);
    const totalCompensatedGain = compensatedGains.reduce((sum, v) => sum + v, 0);

    const partners: CareerPartnerPresence[] = [];
    const seenPartnerIds = new Set<number>();

    const sourcePartners =
      turnFac && turnFac.partners.length > 0
        ? turnFac.partners.map((p) => ({ id: p.chara_id, bond: p.bond }))
        : (pktCmd?.partnerPositions ?? []).map((pos) => ({
            id: pos,
            bond: partnerBySlot.get(pos)?.bond ?? overlay?.evaluationMap.get(pos) ?? 0
          }));

    let rainbowCount = 0;
    let hintCount = 0;
    let totalBondGain = 0;
    let usefulBondGain = 0;
    let bestHintTotalExtra = 0;
    let bestHintUsefulExtra = 0;

    for (const src of sourcePartners) {
      if (seenPartnerIds.has(src.id)) continue;
      seenPartnerIds.add(src.id);

      const known = partnerByCharaId.get(src.id) ?? partnerBySlot.get(src.id);
      const npcInfo = SPECIAL_NPCS[src.id];
      const isSpecialNpc = known ? known.isSpecialNpc : true;
      const isFriendOrGroup = known?.isFriendOrGroup ?? false;
      const bond = src.bond > 0 ? src.bond : (known?.bond ?? 0);
      const hasHint = Boolean(pktCmd?.hintPositions.has(src.id) || known?.hasHint);
      const partnerFac = known ? supportTypeToFacilityIndex(known.type) : null;
      const isRainbow =
        !isSpecialNpc &&
        !isFriendOrGroup &&
        bond >= 80 &&
        (partnerFac === facIdx || gmYellowActive);

      if (isRainbow) rainbowCount += 1;
      if (hasHint) hintCount += 1;

      const cutoff =
        known?.cutoff ??
        usefulBondCutoff(
          {
            charaId: src.id,
            supportCardId: known?.supportCardId ?? null,
            isFriendOrGroup,
            isSpecialNpc
          },
          scenarioId
        );

      const baseDelta = calculatePartnerBondGain({
        bond,
        cutoff,
        isFriendOrGroup,
        isSpecialNpc,
        isAkikawa: Boolean(npcInfo?.isAkikawa),
        hasHint: false,
        hasCharming,
        hasHotTopic
      });
      totalBondGain += baseDelta.total;
      usefulBondGain += baseDelta.useful;

      let partnerTotalGain = baseDelta.total;
      let partnerUsefulGain = baseDelta.useful;

      if (hasHint) {
        const withHintDelta = calculatePartnerBondGain({
          bond,
          cutoff,
          isFriendOrGroup,
          isSpecialNpc,
          isAkikawa: Boolean(npcInfo?.isAkikawa),
          hasHint: true,
          hasCharming,
          hasHotTopic
        });
        const extraTotal = Math.max(0, withHintDelta.total - baseDelta.total);
        const extraUseful = Math.max(0, withHintDelta.useful - baseDelta.useful);
        partnerTotalGain = withHintDelta.total;
        partnerUsefulGain = withHintDelta.useful;
        if (gmBlueActive) {
          totalBondGain += extraTotal;
          usefulBondGain += extraUseful;
        } else {
          if (extraTotal > bestHintTotalExtra) bestHintTotalExtra = extraTotal;
          if (extraUseful > bestHintUsefulExtra) bestHintUsefulExtra = extraUseful;
        }
      }

      const reachesCutoff = cutoff > 0 && bond < cutoff && bond + partnerTotalGain >= cutoff;
      const unlocksRainbow =
        !isSpecialNpc && !isFriendOrGroup && bond < 80 && bond + partnerTotalGain >= 80;
      const isRainbowReady = !isSpecialNpc && !isFriendOrGroup && bond >= 80;

      if (known) {
        if (known.facilityIndex === null) {
          known.facilityIndex = facIdx;
        }
        known.trainingBondGain = partnerTotalGain;
        known.trainingUsefulBondGain = partnerUsefulGain;
        known.reachesCutoff = reachesCutoff;
        known.unlocksRainbow = unlocksRainbow;
      }

      const resolvedNpc = isSpecialNpc ? resolveNpcInfo(src.id, scenarioId, catalog) : null;
      const fallbackCharaName =
        src.id > 1000
          ? (catalog.charaNames?.get(src.id) ?? charaNameByBaseId.get(src.id))
          : undefined;
      const partnerName =
        known?.name ?? resolvedNpc?.name ?? fallbackCharaName ?? `Partner ${src.id}`;
      partners.push({
        id: src.id,
        resolvedCharaId: resolvedNpc?.resolvedCharaId ?? src.id,
        name: partnerName,
        initials: known?.initials ?? resolvedNpc?.initials ?? initialsForName(partnerName),
        image: known?.image ?? resolvedNpc?.image,
        typeIcon: known?.type ?? undefined,
        bond,
        bondGain: partnerTotalGain,
        usefulBondGain: partnerUsefulGain,
        reachesCutoff,
        unlocksRainbow,
        isRainbowReady,
        isRainbow,
        hasHint,
        isSpecialNpc
      });
    }

    if (!gmBlueActive) {
      totalBondGain += bestHintTotalExtra;
      usefulBondGain += bestHintUsefulExtra;
    }

    const level =
      turnFac?.level ?? pktCmd?.level ?? overlay?.trainingLevelsByFacility.get(facIdx) ?? null;
    const failRate = turnFac?.fail_rate ?? pktCmd?.failRate ?? null;
    const energyDelta = pktCmd?.energyDelta ?? DEFAULT_ENERGY_BY_FACILITY[facIdx] ?? null;
    const energyRatio =
      energyDelta !== null && energyDelta < 0
        ? Math.round((totalCompensatedGain / Math.abs(energyDelta)) * 100) / 100
        : null;
    const skillPointGain = pktCmd?.skillPointGain ?? (totalRawGain > 0 ? 2 : null);

    const evScore = scoreFacilityEv({
      totalCompensatedGain,
      skillPointGain: skillPointGain ?? 0,
      usefulBondGain,
      rainbowCount,
      hintCount,
      energyDelta,
      failRate,
      turn: turnNumber
    });

    return {
      id: statKey,
      facilityIndex: facIdx,
      statKey,
      label: CAREER_STAT_LABELS[statKey].full,
      shortLabel: CAREER_STAT_LABELS[statKey].short,
      icon: statKey,
      level,
      currentStat: stats[facIdx] ?? null,
      statCap: statCaps[facIdx] ?? null,
      rawGains,
      compensatedGains,
      totalRawGain,
      totalCompensatedGain,
      skillPointGain,
      energyDelta,
      energyRatio,
      failRate,
      rainbowCount,
      hintCount,
      totalBondGain,
      usefulBondGain,
      evScore,
      isRecommended: false,
      partners
    };
  });

  const upgradeProgress = estimateFacilityUpgradeProgress({
    scenarioId,
    turn: turnNumber,
    cardId,
    currentLevels: facilities.map((col) => col.level),
    turnHistory
  });
  for (let i = 0; i < 5 && i < facilities.length; i += 1) {
    const prog = upgradeProgress[i];
    if (prog) {
      facilities[i]!.trainingsToNextLevel = prog.trainingsToNextLevel;
      facilities[i]!.trainingsToNextLevelExact = prog.exact;
    }
  }

  if (overlay?.ssMatchCommand) {
    const ss = overlay.ssMatchCommand;
    const comp: [number, number, number, number, number] = [
      compensateOvercap(stats[0], ss.gains[0]),
      compensateOvercap(stats[1], ss.gains[1]),
      compensateOvercap(stats[2], ss.gains[2]),
      compensateOvercap(stats[3], ss.gains[3]),
      compensateOvercap(stats[4], ss.gains[4])
    ];
    const totalRawGain = ss.gains.reduce((s, v) => s + v, 0);
    const totalCompensatedGain = comp.reduce((s, v) => s + v, 0);
    const ssEnergyRatio =
      ss.energyDelta !== null && ss.energyDelta < 0
        ? Math.round((totalCompensatedGain / Math.abs(ss.energyDelta)) * 100) / 100
        : null;
    facilities.push({
      id: 'ss-match',
      facilityIndex: 5,
      statKey: 'ss',
      label: 'SS Match',
      shortLabel: 'SS',
      level: null,
      currentStat: null,
      statCap: null,
      rawGains: ss.gains,
      compensatedGains: comp,
      totalRawGain,
      totalCompensatedGain,
      skillPointGain: ss.skillPointGain,
      energyDelta: ss.energyDelta,
      energyRatio: ssEnergyRatio,
      failRate: ss.failRate ?? 0,
      rainbowCount: 0,
      hintCount: ss.hintPositions.size,
      totalBondGain: 0,
      usefulBondGain: 0,
      evScore: scoreFacilityEv({
        totalCompensatedGain,
        skillPointGain: ss.skillPointGain ?? 0,
        usefulBondGain: 0,
        rainbowCount: 0,
        hintCount: ss.hintPositions.size,
        energyDelta: ss.energyDelta,
        failRate: ss.failRate ?? 0,
        turn: turnNumber
      }),
      isRecommended: false,
      partners: []
    });
  }

  let bestFacility: CareerFacilityColumn | null = null;
  for (const col of facilities) {
    if (!bestFacility || col.evScore > bestFacility.evScore) {
      bestFacility = col;
    }
  }
  if (bestFacility && bestFacility.evScore > 0) {
    bestFacility.isRecommended = true;
  }

  const rawSkills =
    activeShopOverlay && activeShopOverlay.skills.length > 0
      ? activeShopOverlay.skills
      : (turn?.skills ??
        (Array.isArray(pktChara?.skill_array)
          ? pktChara.skill_array
              .filter(isRecord)
              .map((s) => ({ skill_id: asInt(s.skill_id), level: asInt(s.level, 1) }))
              .filter((s) => s.skill_id > 0)
          : []));

  const skillsMap = catalog.skills as Map<number, SkillData>;
  const learnedSkills: CareerSkillBadgeData[] = rawSkills.map((entry) => {
    const resolved = resolveEncodedSkill(skillsMap, entry.skill_id);
    const info = resolved.skill ?? catalog.skills.get(entry.skill_id);
    const inherited = resolved.inherited || (entry.skill_id >= 900000 && entry.skill_id < 1000000);
    return {
      skillId: entry.skill_id,
      name: info?.name || `Skill ${entry.skill_id}`,
      icon: skillIcon(info?.icon),
      level: Math.max(1, entry.level),
      rarity: skillRarity(info, inherited)
    };
  });

  const learnedSet = new Set(learnedSkills.map((s) => s.skillId));
  const learnedMaxRarityByGroup = new Map<number, number>();
  const learnedMaxRateByGroupRarity = new Map<string, number>();
  const skillGroupOf = (id: number, info: SkillData | undefined): number => {
    if (info?.groupId && info.groupId > 0) return info.groupId;
    if (info && id >= 200000 && id < 300000) return Math.floor(id / 10);
    return 0;
  };
  for (const sk of learnedSkills) {
    const info = resolveEncodedSkill(skillsMap, sk.skillId).skill ?? catalog.skills.get(sk.skillId);
    if (!info) continue;
    const g = skillGroupOf(sk.skillId, info);
    if (g <= 0 || info.rarity <= 0) continue;
    learnedMaxRarityByGroup.set(g, Math.max(learnedMaxRarityByGroup.get(g) ?? 0, info.rarity));
    if (info.groupRate && info.groupRate > 0) {
      const key = `${g}:${info.rarity}`;
      learnedMaxRateByGroupRarity.set(
        key,
        Math.max(learnedMaxRateByGroupRarity.get(key) ?? 0, info.groupRate)
      );
    }
  }

  const isSupersededByLearned = (skillId: number, info: SkillData | undefined): boolean => {
    const groupId = skillGroupOf(skillId, info);
    const baseRarityNum = info?.rarity ?? 0;
    if (groupId <= 0 || baseRarityNum <= 0) return false;
    if ((learnedMaxRarityByGroup.get(groupId) ?? 0) > baseRarityNum) return true;
    const chain = catalog.skillsByGroup?.get(`${groupId}:${baseRarityNum}`);
    const chainIdx = chain ? chain.indexOf(skillId) : -1;
    const higherInChain = chain && chainIdx >= 0 ? chain.slice(chainIdx + 1) : [];
    if (
      Boolean(info?.groupRate && info.groupRate > 0) &&
      (learnedMaxRateByGroupRarity.get(`${groupId}:${baseRarityNum}`) ?? 0) > (info?.groupRate ?? 0)
    ) {
      return true;
    }
    return higherInChain.some((id) => learnedSet.has(id));
  };

  const seenHints = new Set<number>();
  const skillHints: CareerSkillHintData[] = [];
  const effectiveSkillTips: RawSkillTipEntry[] =
    activeShopOverlay &&
    (activeShopOverlay.skill_points !== null || activeShopOverlay.skill_tips.length > 0)
      ? activeShopOverlay.skill_tips.map((tip) => ({
          skillId: null,
          groupId: tip.group_id,
          rarity: tip.rarity > 0 ? tip.rarity : null,
          level: tip.level
        }))
      : (overlay?.skillTips ?? []);
  for (const tip of effectiveSkillTips) {
    const resolvedId = resolveSkillTipId(tip, catalog.skills, learnedSet, catalog.skillsByGroup);
    if (!resolvedId || learnedSet.has(resolvedId) || seenHints.has(resolvedId)) continue;
    const resolved = resolveEncodedSkill(skillsMap, resolvedId);
    const info = resolved.skill ?? catalog.skills.get(resolvedId);
    if (isSupersededByLearned(resolvedId, info)) continue;
    seenHints.add(resolvedId);
    const inherited = resolved.inherited || (resolvedId >= 900000 && resolvedId < 1000000);
    skillHints.push({
      skillId: resolvedId,
      name: info?.name || `Skill ${resolvedId}`,
      icon: skillIcon(info?.icon),
      hintLevel: tip.level,
      rarity: skillRarity(info, inherited),
      skillData: info
    });
  }

  const hintLevelBySkillId = new Map<number, number>();
  for (const h of skillHints) {
    hintLevelBySkillId.set(
      h.skillId,
      Math.max(hintLevelBySkillId.get(h.skillId) ?? 0, h.hintLevel)
    );
  }

  const resolvedHintSkillsMap =
    catalog.supportCardHintSkills && catalog.supportCardHintSkills.size > 0
      ? catalog.supportCardHintSkills
      : isSample
        ? SAMPLE_SUPPORT_HINT_SKILLS
        : undefined;

  const eventSkillsBySupportCard = collectDeckEventSkills({
    deckPartners,
    storyMeta: catalog.storyMeta,
    supportChains: catalog.supportChains,
    eventTitles: catalog.eventTitles,
    eventEffectsCache: catalog.eventEffectsCache,
    isSample
  });

  const makeHintPoolSkill = (
    skillId: number,
    sourceKind: 'training' | 'event',
    extra?: {
      eventHintDelta?: number;
      eventTitle?: string;
      sourceCardName?: string;
      sourceCardImage?: string;
      sourceSlot?: number;
    }
  ): CareerHintPoolSkill => {
    const baseResolved = resolveEncodedSkill(skillsMap, skillId);
    const baseInfo = baseResolved.skill ?? catalog.skills.get(skillId);
    const groupId = skillGroupOf(skillId, baseInfo);
    const baseRarityNum = baseInfo?.rarity ?? 0;
    const learnedHigherRarity =
      groupId > 0 &&
      baseRarityNum > 0 &&
      (learnedMaxRarityByGroup.get(groupId) ?? 0) > baseRarityNum;
    const chain =
      groupId > 0 && baseRarityNum > 0
        ? catalog.skillsByGroup?.get(`${groupId}:${baseRarityNum}`)
        : undefined;
    const chainIdx = chain ? chain.indexOf(skillId) : -1;
    const higherInChain = chain && chainIdx >= 0 ? chain.slice(chainIdx + 1) : [];
    const learnedHigherSameRarity =
      (groupId > 0 &&
        baseRarityNum > 0 &&
        Boolean(baseInfo?.groupRate && baseInfo.groupRate > 0) &&
        (learnedMaxRateByGroupRarity.get(`${groupId}:${baseRarityNum}`) ?? 0) >
          (baseInfo?.groupRate ?? 0)) ||
      higherInChain.some((id) => learnedSet.has(id));

    let effectiveSkillId = skillId;
    let isOwned = learnedSet.has(skillId) || learnedHigherRarity || learnedHigherSameRarity;

    if (
      sourceKind === 'training' &&
      learnedSet.has(skillId) &&
      !learnedHigherRarity &&
      !learnedHigherSameRarity &&
      higherInChain.length > 0
    ) {
      const nextUpgradeId = higherInChain.find((id) => !learnedSet.has(id));
      if (nextUpgradeId !== undefined) {
        effectiveSkillId = nextUpgradeId;
        isOwned = false;
      }
    }

    const resolved =
      effectiveSkillId === skillId
        ? baseResolved
        : resolveEncodedSkill(skillsMap, effectiveSkillId);
    const info = resolved.skill ?? catalog.skills.get(effectiveSkillId);
    const inherited =
      resolved.inherited || (effectiveSkillId >= 900000 && effectiveSkillId < 1000000);
    const currentHintLevel = hintLevelBySkillId.get(effectiveSkillId) ?? 0;
    return {
      skillId: effectiveSkillId,
      name: info?.name || `Skill ${effectiveSkillId}`,
      icon: skillIcon(info?.icon),
      rarity: skillRarity(info, inherited),
      currentHintLevel,
      isOwned,
      isMaxed: isOwned || currentHintLevel >= 5,
      sourceKind,
      eventHintDelta: extra?.eventHintDelta,
      eventTitle: extra?.eventTitle,
      sourceCardName: extra?.sourceCardName,
      sourceCardImage: extra?.sourceCardImage,
      sourceSlot: extra?.sourceSlot
    };
  };

  const partnerHintPools: CareerPartnerHintPool[] = [];
  const eventSkillPool: CareerHintPoolSkill[] = [];
  const seenEventPoolKeys = new Set<string>();
  const maxedBySlot = new Map<number, boolean>();
  const maxedByCardId = new Map<number, boolean>();

  for (const partner of deckPartners) {
    if (partner.isSpecialNpc || !partner.supportCardId) continue;
    const rawTrainingIds = resolvedHintSkillsMap?.get(partner.supportCardId) ?? [];
    const trainingSkills = rawTrainingIds.map((sid) => makeHintPoolSkill(sid, 'training'));
    const shortName = partner.name.split(/\s+/)[0] ?? partner.name;
    const rawEvents = eventSkillsBySupportCard.get(partner.supportCardId) ?? [];
    const eventSkills = rawEvents.map((ev) =>
      makeHintPoolSkill(ev.skillId, 'event', {
        eventHintDelta: ev.hintDelta,
        eventTitle: ev.eventTitle,
        sourceCardName: partner.name,
        sourceCardImage: partner.image,
        sourceSlot: partner.slot
      })
    );
    for (const evSkill of eventSkills) {
      const key = `${partner.slot}:${evSkill.skillId}`;
      if (!seenEventPoolKeys.has(key)) {
        seenEventPoolKeys.add(key);
        eventSkillPool.push(evSkill);
      }
    }
    const openTrainingCount = trainingSkills.filter((sk) => !sk.isMaxed).length;
    const allTrainingMaxed = trainingSkills.length > 0 && openTrainingCount === 0;
    partner.allHintsMaxed = allTrainingMaxed;
    maxedBySlot.set(partner.slot, allTrainingMaxed);
    maxedByCardId.set(partner.supportCardId, allTrainingMaxed);

    partnerHintPools.push({
      slot: partner.slot,
      supportCardId: partner.supportCardId,
      name: partner.name,
      shortName,
      image: partner.image,
      facilityIndex: partner.facilityIndex,
      hasHintNow: partner.hasHint,
      hintGainPerHit: partner.hintGainPerHit ?? 1,
      trainingSkills,
      eventSkills,
      openTrainingCount,
      allTrainingMaxed
    });
  }

  for (const fac of facilities) {
    for (const p of fac.partners) {
      const maxed = maxedBySlot.get(p.id) ?? maxedByCardId.get(p.id);
      if (maxed !== undefined) {
        p.allHintsMaxed = maxed;
      }
    }
  }

  const rawReservedRaces =
    turn && turn.reserved_races.length > 0 ? turn.reserved_races : (overlay?.reservedRaces ?? []);

  const routeGoals = resolveTraineeRouteGoals(cardId, scenarioId, maxTurns, catalog);

  const raceProgramByLowerName = new Map<string, RaceProgramEntry>();
  for (const program of catalog.racePrograms.values()) {
    const key = program.name.trim().toLowerCase();
    if (key && !raceProgramByLowerName.has(key)) {
      raceProgramByLowerName.set(key, program);
    }
  }

  const reservedEntries: CareerScheduledRace[] = rawReservedRaces
    .map((reserved) => {
      const program = catalog.racePrograms.get(reserved.program_id);
      const yearIndex = Math.max(1, Math.min(3, reserved.year || 1)) - 1;
      const yearLabel =
        yearIndex === 0 ? 'Junior Year' : yearIndex === 1 ? 'Classic Year' : 'Senior Year';
      const raceTurn = program ? yearIndex * 24 + (program.month - 1) * 2 + program.half : null;
      const turnsUntil = raceTurn !== null ? raceTurn - turnNumber : null;
      const needFanCount = program?.needFanCount ?? null;
      const fanDeficit = needFanCount !== null ? Math.max(0, needFanCount - fans) : 0;

      const rewardEstimate = computeRaceRewardEstimate({
        grade: program?.grade ?? 'G1',
        isGoal: false,
        baseFans: program?.fanCount ?? null,
        raceBonusPct: deckBonuses.raceBonusPct,
        fanBonusPct: deckBonuses.fanBonusPct,
        ground: program?.ground ?? null,
        hasG1Spark: Boolean(program?.hasG1Spark)
      });

      return {
        programId: reserved.program_id,
        turn: raceTurn,
        turnsUntil,
        yearLabel,
        scheduleLabel: program?.turnLabel ?? `Program ${reserved.program_id}`,
        badge: program ?? {
          id: String(reserved.program_id),
          name: `Race ${reserved.program_id}`,
          shortName: `Race ${reserved.program_id}`,
          grade: 'G1'
        },
        needFanCount,
        fanDeficit,
        isGoal: false,
        rewardEstimate,
        distanceMeters: program?.distance ?? null,
        groundLabel: (program?.ground === 1 ? 'Turf' : program?.ground === 2 ? 'Dirt' : null) as
          'Turf' | 'Dirt' | null
      };
    })
    .filter((entry) => entry.turnsUntil === null || entry.turnsUntil >= 0);

  const goalScheduleEntries: CareerScheduledRace[] = [];
  for (const goal of routeGoals) {
    const turnsUntil = goal.turn - turnNumber;
    if (turnsUntil < 0) continue;
    const { yearLabel, scheduleLabel } = turnCalendarParts(goal.turn, scenarioId);

    if (goal.conditionType === 1) {
      const isDebut = goal.turn <= 12;
      const isFinale = goal.turn >= 73;
      const finaleStage: 'qualifiers' | 'semifinals' | 'finals' | null = isFinale
        ? goal.turn <= 74
          ? 'qualifiers'
          : goal.turn <= 76
            ? 'semifinals'
            : 'finals'
        : null;
      const name =
        goal.raceName ||
        (isDebut
          ? 'Junior Make Debut'
          : isFinale
            ? goal.turn === 74
              ? 'URA Qualifiers'
              : goal.turn === 76
                ? 'URA Semifinals'
                : 'URA Finals'
            : 'Goal Race');
      const matchedProgram =
        (goal.conditionId > 0 ? catalog.racePrograms.get(goal.conditionId) : undefined) ??
        raceProgramByLowerName.get(name.trim().toLowerCase());
      const needFanCount = matchedProgram?.needFanCount ?? null;
      const fanDeficit = needFanCount !== null ? Math.max(0, needFanCount - fans) : 0;
      const goalRequirement =
        goal.value1 === 1
          ? '1st'
          : goal.value1 > 1
            ? `Top ${goal.value1}`
            : isDebut
              ? 'Run'
              : 'Goal';
      const grade: RaceGrade = matchedProgram?.grade ?? raceGradeFromNumber(goal.grade);
      const image =
        goal.thumbnailId && goal.thumbnailId > 0
          ? raceBanner(goal.thumbnailId)
          : matchedProgram?.image;
      const rewardEstimate = computeRaceRewardEstimate({
        grade,
        isGoal: true,
        isDebut,
        finaleStage,
        baseFans: matchedProgram?.fanCount ?? null,
        raceBonusPct: deckBonuses.raceBonusPct,
        fanBonusPct: deckBonuses.fanBonusPct,
        ground: matchedProgram?.ground ?? null,
        hasG1Spark: Boolean(matchedProgram?.hasG1Spark)
      });

      goalScheduleEntries.push({
        programId: matchedProgram?.programId ?? goal.conditionId,
        turn: goal.turn,
        turnsUntil,
        yearLabel,
        scheduleLabel,
        badge: matchedProgram
          ? { ...matchedProgram, name, image: image ?? matchedProgram.image }
          : {
              id: `goal-${goal.turn}-${goal.conditionId}`,
              name,
              shortName: isDebut ? 'Make Debut' : name.replace(/\s*\([^)]*\)/g, ''),
              grade,
              image
            },
        needFanCount,
        fanDeficit,
        isGoal: true,
        goalRequirement,
        rewardEstimate,
        distanceMeters: matchedProgram?.distance ?? null,
        groundLabel:
          matchedProgram?.ground === 1 ? 'Turf' : matchedProgram?.ground === 2 ? 'Dirt' : null
      });
    } else if (goal.conditionType === 3) {
      const fanDeficit = Math.max(0, goal.value1 - fans);
      goalScheduleEntries.push({
        programId: -10000 - goal.turn,
        turn: goal.turn,
        turnsUntil,
        yearLabel,
        scheduleLabel,
        badge: {
          id: `fan-goal-${goal.turn}`,
          name: `${goal.value1.toLocaleString('en-US')} Fans Goal`,
          shortName: `${goal.value1.toLocaleString('en-US')} Fans`,
          grade: 'OP'
        },
        needFanCount: goal.value1,
        fanDeficit,
        isGoal: true,
        goalRequirement: `${goal.value1.toLocaleString('en-US')} fans`
      });
    } else if (goal.conditionType === 2) {
      const gLabel = goal.conditionId === 100 ? 'G1' : goal.conditionId === 200 ? 'G2' : 'Graded';
      const grade: RaceGrade = gLabel === 'G1' || gLabel === 'G2' ? gLabel : 'OP';
      goalScheduleEntries.push({
        programId: -20000 - goal.turn,
        turn: goal.turn,
        turnsUntil,
        yearLabel,
        scheduleLabel,
        badge: {
          id: `multi-goal-${goal.turn}`,
          name: `${goal.value2}x ${gLabel} Top ${goal.value1}`,
          shortName: `${goal.value2}x ${gLabel}`,
          grade
        },
        needFanCount: null,
        fanDeficit: 0,
        isGoal: true,
        goalRequirement: `Top ${goal.value1}`
      });
    }
  }

  const mergedSchedule: CareerScheduledRace[] = [...goalScheduleEntries];
  for (const reserved of reservedEntries) {
    const normalizedName = reserved.badge.name.trim().toLowerCase();
    const existingGoal = mergedSchedule.find(
      (entry) =>
        entry.isGoal &&
        entry.turn !== null &&
        reserved.turn !== null &&
        entry.turn === reserved.turn &&
        entry.badge.name.trim().toLowerCase() === normalizedName
    );
    if (existingGoal) {
      if (existingGoal.needFanCount === null && reserved.needFanCount !== null) {
        existingGoal.needFanCount = reserved.needFanCount;
        existingGoal.fanDeficit = reserved.fanDeficit;
      }
      continue;
    }
    mergedSchedule.push(reserved);
  }

  const scheduledRaces: CareerScheduledRace[] = mergedSchedule.sort(
    (a, b) =>
      (a.turnsUntil ?? 999) - (b.turnsUntil ?? 999) ||
      Number(Boolean(b.isGoal)) - Number(Boolean(a.isGoal))
  );

  buildFacilityScenarioNotes(scenarioId, overlay, facilities, {
    companionHttpOrigin: catalog.companionHttpOrigin,
    cachedVenusAssets: catalog.cachedVenusAssets
  });

  const milestones = buildScenarioMilestones({
    cardId,
    scenarioId,
    turnNumber,
    maxTurns,
    fans,
    routeGoals,
    scheduledRaces,
    catalog
  });
  const turnLog = buildTurnLog(turnHistory, cardId, scenarioId, catalog);

  const akikawaPartner = deckPartners.find(
    (p) => p.isSpecialNpc && (p.charaId === 102 || p.charaId === 9002 || /akikawa/i.test(p.name))
  );
  const otonashiPartner = deckPartners.find(
    (p) =>
      p.isSpecialNpc &&
      (p.charaId === 103 || p.charaId === 9003 || /etsuko|otonashi|reporter/i.test(p.name))
  );
  const meekFac = facilities.find((col) =>
    col.partners.some((p) => p.resolvedCharaId === 2001 || p.id === 2001)
  );
  const facilityLevels: [number, number, number, number, number] = [
    facilities[0]?.level ?? 1,
    facilities[1]?.level ?? 1,
    facilities[2]?.level ?? 1,
    facilities[3]?.level ?? 1,
    facilities[4]?.level ?? 1
  ];

  const { items: aptitudes, raw: rawAptitudes } = buildAptitudeItems(
    turn?.aptitudes ?? overlay?.aptitudes ?? null
  );

  const nextFanDeficit = scheduledRaces.find((r) => r.fanDeficit > 0)?.fanDeficit ?? 0;
  const hasCourseData =
    catalog.racePrograms.size > 0 &&
    [...catalog.racePrograms.values()].some((p) => Boolean(p.distance && p.ground));
  const effectiveRacePrograms =
    hasCourseData || (!isSample && catalog.racePrograms.size > 0)
      ? catalog.racePrograms
      : isSample
        ? SAMPLE_RACE_PROGRAMS
        : catalog.racePrograms;
  const todayRaces = findCurrentTurnOptionalRaces({
    turn: turnNumber,
    fans,
    rawAptitudes,
    racePrograms: effectiveRacePrograms,
    raceBonusPct: deckBonuses.raceBonusPct,
    fanBonusPct: deckBonuses.fanBonusPct,
    nextFanDeficit
  });
  const bestRaceToday =
    todayRaces.find((r) => r.eligible && r.aptitudeFit !== 'mismatch') ??
    todayRaces.find((r) => r.eligible) ??
    null;
  const goalRaceToday =
    scheduledRaces.find((r) => r.isGoal && r.turnsUntil === 0 && Boolean(r.rewardEstimate)) ?? null;
  const consecutiveRaces = countConsecutiveRecentRaces({
    turn: turnNumber,
    cardId,
    scenarioId,
    turnHistory
  });

  const computedLearnedSkillScore = learnedSkills.reduce((sum, sk) => {
    if (sk.rarity === 'unique-main') {
      const star = turn?.star ?? 3;
      return sum + sk.level * (star >= 3 ? 170 : 120);
    }
    const resolved = resolveEncodedSkill(skillsMap, sk.skillId);
    const skillData = resolved.skill ?? catalog.skills.get(sk.skillId);
    const baseRating =
      skillData?.gradeValue !== undefined && skillData.gradeValue !== 0
        ? skillData.gradeValue
        : estimateBaseSkillRating(sk.rarity, sk.name);
    const { multiplier } = skillAptitudeAssessment(skillData, rawAptitudes);
    return sum + Math.round(baseRating * multiplier);
  }, 0);
  const computedTotalRating = computeBaseStatRating(stats) + computedLearnedSkillScore;
  const ratingFloor =
    activeShopOverlay && computedTotalRating > 0
      ? Math.max(evaluationValue ?? 0, computedTotalRating)
      : evaluationValue && evaluationValue > 0
        ? evaluationValue
        : computedTotalRating;

  const sparkReadiness = computeLiveSparkReadiness({
    stats,
    rawAptitudes,
    learnedSkillIds: learnedSkills.map((s) => s.skillId),
    skillsCatalog: catalog.skills,
    winSaddleIds:
      overlay && overlay.winSaddleIds.length > 0
        ? overlay.winSaddleIds
        : isSample
          ? [10, 14, 15, 27]
          : [],
    g1SaddleGroups: catalog.g1SaddleGroups,
    scenarioId,
    skillHints,
    targets: sparkTargets ?? storedSparkTargetsToRerollTargets(loadStoredSparkTargets()),
    rankScore: ratingFloor,
    turn: turnNumber,
    maxTurns
  });

  const hasNegativeCondition = conditions.some((c) => c.tone === 'danger' || c.tone === 'warning');
  const akikawaBondValue = akikawaPartner?.bond ?? overlay?.evaluationMap.get(102) ?? 0;
  const akikawaFanFest = computeAkikawaFanFest({
    scenarioId,
    turn: turnNumber,
    bond: akikawaBondValue,
    fans,
    rawAptitudes
  });
  const runCounters = computeRunCounters({
    turnHistory,
    cardId,
    scenarioId,
    currentTurn: turnNumber,
    totalRaces: races,
    currentFacilities: facilities
  });
  const nextInspirationTurn = [31, 55].find((t) => t >= turnNumber) ?? null;
  const nextInspirationTurnsUntil =
    nextInspirationTurn !== null ? nextInspirationTurn - turnNumber : null;

  const scenarioTracker = buildScenarioTracker(
    scenarioId,
    scenarioName,
    turnNumber,
    turn,
    overlay,
    {
      akikawaBond: akikawaBondValue,
      happyMeekFacility: meekFac?.shortLabel ?? null,
      facilityLevels,
      milestones,
      scenarioSchedules: catalog.scenarioSchedules,
      companionHttpOrigin: catalog.companionHttpOrigin,
      cachedVenusAssets: catalog.cachedVenusAssets,
      facilities,
      energy,
      maxEnergy,
      mood,
      raceBonusPct: deckBonuses.raceBonusPct,
      deckPartners,
      hasNegativeCondition
    }
  );

  if (scenarioTracker?.kind === 'grand_masters') {
    const ancestorsPartner = deckPartners.find((p) => isAncestorsDeckPartner(p));
    const ancestorsDatesDone = ancestorsPartner?.groupOutingSteps
      ? ancestorsPartner.groupOutingSteps.reduce((sum, step) => sum + step, 0)
      : 0;
    const gmStrategy = planGrandMastersStrategy({
      turn: turnNumber,
      energy,
      maxEnergy,
      mood,
      goddessLevels: scenarioTracker.goddessLevels,
      fragments: scenarioTracker.fragments,
      readyToAbsorb: scenarioTracker.readyToAbsorb,
      activeGoddessColor: activeGoddessColorFromLabelOrIds({
        activeGoddessIds: overlay?.activeGoddessIds,
        activeEffectLabel: scenarioTracker.activeEffectLabel
      }),
      raceBonusPct: deckBonuses.raceBonusPct,
      hasAncestors: Boolean(ancestorsPartner),
      ancestorsDatesDone,
      hasNegativeCondition,
      actionShards: scenarioTracker.duel?.actionShards
    });

    for (const col of facilities) {
      if (col.facilityIndex < 0 || col.facilityIndex > 4) continue;
      const gmEval = evaluateGmFacilityDecision({
        column: col,
        strategy: gmStrategy,
        fragments: scenarioTracker.fragments,
        readyToAbsorb: scenarioTracker.readyToAbsorb,
        deckPartners,
        stats,
        statCaps
      });
      if (gmEval.evDelta !== 0) {
        col.evScore = Math.max(0, Math.round((col.evScore + gmEval.evDelta) * 10) / 10);
      }
      if (gmEval.blueBonus && gmStrategy.activeColor === 'blue') {
        if (gmEval.blueBonus.extraSp > 0) col.gmBonusSp = gmEval.blueBonus.extraSp;
        if (gmEval.blueBonus.totalExtraStats > 0) {
          col.gmBonusStats = gmEval.blueBonus.extraStats;
          col.gmBonusTotalStats = gmEval.blueBonus.totalExtraStats;
        }
        if (gmEval.blueBonus.guaranteesAncestors) {
          col.gmAncestorsGuaranteed = true;
        }
      }
      if (gmEval.yellowOffTypeCount > 0 && gmStrategy.activeColor === 'yellow') {
        col.gmYellowOffTypeCount = gmEval.yellowOffTypeCount;
      }
      if (gmEval.verdictTag) {
        col.gmVerdictTag = gmEval.verdictTag;
        col.gmVerdictTone = gmEval.verdictTone;
      }
      if (gmEval.tooltipDetail) {
        col.gmTooltipDetail = gmEval.tooltipDetail;
      }
    }

    for (const col of facilities) {
      col.isRecommended = false;
    }
    let gmBest: CareerFacilityColumn | null = null;
    for (const col of facilities) {
      if (!gmBest || col.evScore > gmBest.evScore) {
        gmBest = col;
      }
    }
    if (gmBest && gmBest.evScore > 0) {
      gmBest.isRecommended = true;
    }
  }

  const prevHistoryEntry = [...turnHistory]
    .reverse()
    .find(
      (entry) =>
        entry.cardId === cardId && entry.scenarioId === scenarioId && entry.turn < turnNumber
    );
  const turnDelta: CareerTurnDelta | null = prevHistoryEntry
    ? {
        previousTurn: prevHistoryEntry.turn,
        stats: [
          stats[0] - prevHistoryEntry.stats[0],
          stats[1] - prevHistoryEntry.stats[1],
          stats[2] - prevHistoryEntry.stats[2],
          stats[3] - prevHistoryEntry.stats[3],
          stats[4] - prevHistoryEntry.stats[4]
        ],
        totalStats:
          stats.reduce((sum, v) => sum + v, 0) -
          prevHistoryEntry.stats.reduce((sum, v) => sum + v, 0),
        skillPoints: skillPoints - prevHistoryEntry.skillPoints,
        energy: energy - prevHistoryEntry.energy,
        fans: fans - prevHistoryEntry.fans
      }
    : null;

  const endingBonus = computeCareerEndingBonusEstimate({
    scenarioId,
    turn: turnNumber,
    maxTurns,
    raceBonusPct: deckBonuses.raceBonusPct,
    akikawaBond: akikawaBondValue,
    otonashiBond: otonashiPartner?.bond ?? overlay?.evaluationMap.get(103) ?? null
  });

  const statBars = buildStatBars({
    stats,
    statCaps,
    deltas: turnDelta?.stats ?? null,
    endingBonusRaw: endingBonus.rawPerStat,
    turn: turnNumber,
    maxTurns
  });

  const advisories = computeScenarioAdvisories({
    turn: turnNumber,
    energy,
    maxEnergy,
    mood,
    scenarioTracker,
    nextRaceFanDeficit: scheduledRaces[0]?.fanDeficit ?? 0,
    nextRaceTurnsUntil: scheduledRaces[0]?.turnsUntil ?? null,
    hasFastLearner,
    hasCharming,
    raceBonusPct: deckBonuses.raceBonusPct,
    deckPartners,
    hasNegativeCondition
  });

  const totalStats = stats.reduce((sum, v) => sum + v, 0);
  const statsPerTurn = totalStats / Math.max(1, turnNumber);
  const projectedFinalStats = Math.round(statsPerTurn * maxTurns);
  const spPerTurn = Math.round((skillPoints / Math.max(1, turnNumber)) * 10) / 10;
  const livePaceJudge = judgeLiveRunPace({
    turn: turnNumber,
    maxTurns,
    totalStats,
    scenarioId,
    scenarioBenchmark
  });

  const userScenarioRollup = benchmarks.find((entry) => entry.scenario_id === scenarioId) ?? null;
  const benchmarkAvgScore = userScenarioRollup
    ? Math.round(userScenarioRollup.avg_rank_score)
    : null;
  const benchmarkBestScore = userScenarioRollup
    ? Math.round(userScenarioRollup.best_rank_score)
    : null;
  const deltaVsAvg =
    ratingFloor > 0 && benchmarkAvgScore !== null ? ratingFloor - benchmarkAvgScore : null;

  return {
    turn: turnNumber,
    maxTurns,
    calendarLabel,
    cardId,
    traineeName,
    traineeSubtitle,
    traineeImage,
    scenarioId,
    scenarioName,
    scenarioImage,
    energy,
    maxEnergy,
    mood,
    skillPoints,
    fans,
    wins,
    races,
    evaluationValue,
    ratingFloor,
    stats,
    statCaps,
    statBars,
    endingBonus,
    turnDelta,
    conditions,
    hasCharming,
    hasHotTopic,
    hasFastLearner,
    hasNegativeCondition,
    aptitudes,
    rawAptitudes,
    selectedRunningStyle: overlay?.selectedRunningStyle ?? null,
    facilities,
    deckPartners,
    deckSupportIds,
    deckBonuses,
    akikawaFanFest,
    runCounters,
    nextInspirationTurnsUntil,
    learnedSkills,
    skillHints,
    partnerHintPools,
    eventSkillPool,
    scheduledRaces,
    todayRaces,
    bestRaceToday,
    goalRaceToday,
    consecutiveRaces,
    sparkReadiness,
    milestones,
    turnLog,
    scenarioTracker,
    advisories,
    pace: {
      totalStats,
      statsPerTurn: Math.round(statsPerTurn * 10) / 10,
      projectedFinalStats,
      spPerTurn,
      estimatedScore: ratingFloor,
      benchmarkAvgScore,
      benchmarkBestScore,
      benchmarkRuns: userScenarioRollup?.run_count ?? 0,
      deltaVsAvg,
      recommendedFacility: bestFacility
    },
    livePaceJudge,
    gameToraUrl: buildGameToraEventHelperUrl(cardId, scenarioId, deckSupportIds),
    isSample
  };
}

export function bestRunningStyle(model: LiveCareerViewModel): RunningStyle {
  if (model.selectedRunningStyle === 1 || model.selectedRunningStyle === 5) return 'Nige';
  if (model.selectedRunningStyle === 2) return 'Senko';
  if (model.selectedRunningStyle === 3) return 'Sashi';
  if (model.selectedRunningStyle === 4) return 'Oikomi';
  if (!model.rawAptitudes) return 'Senko';
  const order = 'SABCDEFG';
  let bestIdx = 1;
  let bestRank = 99;
  for (let i = 0; i < 4; i += 1) {
    const rank = order.indexOf(model.rawAptitudes.style[i] ?? 'G');
    if (rank >= 0 && rank < bestRank) {
      bestRank = rank;
      bestIdx = i;
    }
  }
  return RUNNING_STYLES[bestIdx] ?? 'Senko';
}

export function buildCareerSimulatorUma(
  model: LiveCareerViewModel,
  runningStyleOverride?: RunningStyle
): SimulatorUma {
  const trainee = createTrainee({
    speed: String(Math.max(1, model.stats[0])),
    stamina: String(Math.max(1, model.stats[1])),
    power: String(Math.max(1, model.stats[2])),
    guts: String(Math.max(1, model.stats[3])),
    wisdom: String(Math.max(1, model.stats[4])),
    motivation: String(Math.max(1, Math.min(5, model.mood || 3))),
    runningStyle: runningStyleOverride ?? bestRunningStyle(model),
    distanceAptitudes: model.rawAptitudes ? [...model.rawAptitudes.distance] : ['A', 'A', 'A', 'A'],
    styleAptitudes: model.rawAptitudes ? [...model.rawAptitudes.style] : ['A', 'A', 'A', 'A'],
    groundAptitudes: model.rawAptitudes ? [...model.rawAptitudes.ground] : ['A', 'G']
  });

  return {
    ...createSimulatorUma(model.traineeName),
    cardId: model.cardId > 0 ? model.cardId : undefined,
    fanCount: model.fans,
    source: `Companion Turn ${model.turn}`,
    trainee,
    skills: model.learnedSkills.map((skill) => ({
      skillId: skill.skillId,
      level: skill.level
    }))
  };
}

export function buildCareerSimulatorHandoff(model: LiveCareerViewModel): SimulatorHandoff {
  return {
    version: 1,
    umas: [buildCareerSimulatorUma(model)],
    courseId: 10606,
    conditions: { ground: '1', weather: '1', season: '1' },
    seed: Math.floor(Date.now() % 2147483647),
    gateOrder: 'randomized',
    origin: `Companion Career Helper (${model.traineeName}, Turn ${model.turn})`
  };
}

export interface CareerOptimizerBuildOptions {
  runningStyle?: RunningStyle;
  courseId?: number;
  mode?: OptimizeMode;
  ttGoal?: OptimizeTtGoal;
  tracks?: readonly number[];
  racedef?: BuildCodeRace;
  debuffs?: { count: string | number; percent: string | number };
  lockedSkillIds?: ReadonlySet<number>;
  skippedSkillIds?: ReadonlySet<number>;
}

export function buildCareerBuildCodePayload(
  model: LiveCareerViewModel,
  options?: CareerOptimizerBuildOptions
): BuildCode {
  const uma = buildCareerSimulatorUma(model, options?.runningStyle);
  const ownedIds = new Set(model.learnedSkills.map((skill) => skill.skillId));
  const skippedIds = options?.skippedSkillIds;
  const lockedIds = options?.lockedSkillIds;
  const hintLevels: Record<string, number> = {};
  const chartSkills: string[] = [];
  const offers: Array<{ skillId: number; hint: number; locked?: boolean }> = [];
  for (const hint of model.skillHints) {
    if (ownedIds.has(hint.skillId) || skippedIds?.has(hint.skillId)) continue;
    const key = String(hint.skillId);
    if (chartSkills.includes(key)) continue;
    chartSkills.push(key);
    hintLevels[key] = hint.hintLevel;
    offers.push({
      skillId: hint.skillId,
      hint: hint.hintLevel,
      ...(lockedIds?.has(hint.skillId) ? { locked: true } : {})
    });
  }

  const mode: OptimizeMode = options?.mode ?? 'cm';
  const isTeamTrials = mode !== 'cm';
  const ttGoal: OptimizeTtGoal = options?.ttGoal ?? 'points';
  const cleanTracks =
    isTeamTrials && options?.tracks?.length
      ? [...new Set(options.tracks.filter((id) => Number.isInteger(id) && id > 0))]
      : undefined;
  const debuffs = {
    count: String(Math.max(0, Number(options?.debuffs?.count ?? 0) || 0)),
    percent: String(Math.max(0, Number(options?.debuffs?.percent ?? 2) || 0))
  };

  return {
    version: BUILD_CODE_VERSION,
    courseId: options?.courseId ?? 10606,
    ...(options?.racedef ? { racedef: options.racedef } : {}),
    mode,
    ...(isTeamTrials ? { ttGoal } : {}),
    ...(cleanTracks?.length ? { tracks: cleanTracks } : {}),
    uma1: buildCodeRunner(uma, undefined, {
      sp: model.skillPoints,
      fastLearner: model.hasFastLearner
    }),
    ...(chartSkills.length > 0 ? { chartSkills, hintLevels } : {}),
    page: {
      tab: 'build',
      setup: {
        offers,
        budget: String(model.skillPoints),
        fastLearner: model.hasFastLearner,
        mode,
        ttGoal,
        tracks: cleanTracks?.length ? { [mode as TeamTrialsMode]: cleanTracks } : {},
        debuffs,
        uma
      }
    }
  };
}

export async function buildCareerOptimizerUrl(
  model: LiveCareerViewModel,
  options?: CareerOptimizerBuildOptions
): Promise<string> {
  const encoded = await encodeBuildCode(buildCareerBuildCodePayload(model, options));
  return `/simulator/skills?build=${encodeURIComponent(encoded)}`;
}

export function buildCareerCmMetaUrl(traineeName: string): string {
  const clean = traineeName.trim();
  if (!clean || /^Trainee \d+$/.test(clean)) return '/competitive/cm-data?tab=archetypes';
  return `/competitive/cm-data?tab=archetypes&q=${encodeURIComponent(clean)}`;
}

const SAMPLE_SUPPORT_CARD_FALLBACKS: readonly SupportCardData[] = [
  {
    id: '30028',
    name: 'Kitasan Black',
    rarity: 3,
    type: 'speed',
    release_date: '',
    cardName: 'Kitasan Black',
    cardTitle: 'Fire at My Heels'
  },
  {
    id: '30025',
    name: 'Special Week',
    rarity: 3,
    type: 'speed',
    release_date: '',
    cardName: 'Special Week',
    cardTitle: 'The Setting Sun and Rising Stars'
  },
  {
    id: '30016',
    name: 'Super Creek',
    rarity: 3,
    type: 'stamina',
    release_date: '',
    cardName: 'Super Creek',
    cardTitle: 'Piece of Mind'
  },
  {
    id: '30005',
    name: 'Vodka',
    rarity: 3,
    type: 'power',
    release_date: '',
    cardName: 'Vodka',
    cardTitle: 'Wild Rider'
  },
  {
    id: '30010',
    name: 'Fine Motion',
    rarity: 3,
    type: 'wisdom',
    release_date: '',
    cardName: 'Fine Motion',
    cardTitle: 'Wave of Gratitude'
  },
  {
    id: '30054',
    name: 'Nice Nature',
    rarity: 3,
    type: 'wisdom',
    release_date: '',
    cardName: 'Nice Nature',
    cardTitle: 'Daring to Dream'
  }
];

const SAMPLE_SKILL_FALLBACKS: ReadonlyArray<readonly [number, string, number, number]> = [
  [100061, 'Triumphant Pulse', 5, 20013],
  [200012, 'Right-Handed ○', 1, 10011],
  [200032, 'Tokyo Racecourse ○', 1, 10021],
  [200122, 'Kokura Racecourse ○', 1, 10021],
  [200132, 'Standard Distance ○', 1, 10021],
  [200152, 'Firm Conditions ○', 1, 10031],
  [200162, 'Wet Conditions ○', 1, 10031],
  [200192, 'Fall Runner ○', 1, 10011],
  [200232, 'Rainy Days ○', 1, 10041],
  [200262, 'Outer Post Proficiency ○', 1, 10011],
  [200331, 'Professor of Curvature', 2, 20012],
  [200332, 'Corner Adept ○', 1, 20011],
  [200342, 'Corner Acceleration ○', 1, 20041],
  [200351, 'Swinging Maestro', 2, 20022],
  [200352, 'Corner Recovery ○', 1, 20021],
  [200362, 'Straightaway Adept', 1, 20011],
  [200372, 'Straightaway Acceleration', 1, 20041],
  [200381, 'Breath of Fresh Air', 2, 20022],
  [200382, 'Straightaway Recovery', 1, 20021],
  [200432, 'Focus', 1, 20061],
  [200442, 'Lay Low', 1, 20021],
  [200462, 'Ramp Up', 1, 20011],
  [200492, 'Nimble Navigator', 1, 20041],
  [200502, 'Go with the Flow', 1, 20051],
  [200512, 'Homestretch Haste', 1, 20011],
  [200532, 'Early Lead', 1, 20041],
  [200581, 'Speed Star', 2, 20012],
  [200601, 'On Your Left!', 2, 20042],
  [200602, 'Slick Surge', 1, 20041],
  [200612, 'Outer Swell', 1, 20011],
  [200702, 'Updrafters', 1, 20041],
  [200732, 'Steadfast', 1, 20011],
  [200762, 'Extra Tank', 1, 20021],
  [200881, 'Hesitant Pace Chasers', 1, 30011],
  [200911, 'Hesitant Late Surgers', 1, 30011],
  [201032, 'Mile Straightaways ○', 1, 20011],
  [201102, 'Medium Straightaways ○', 1, 20011],
  [201162, 'Murmur', 1, 30051],
  [201182, 'Long Corners ○', 1, 20011],
  [201242, 'Front Runner Straightaways ○', 1, 20011],
  [201262, 'Dodging Danger', 1, 20051],
  [201351, 'Gourmand', 2, 20022],
  [201352, 'Hydrate', 1, 20021],
  [201422, 'A Small Breather', 1, 20021],
  [201442, 'Sharp Gaze', 1, 30051],
  [201542, 'Late Surger Savvy ○', 1, 10051],
  [201651, 'Slipstream', 1, 20011]
];

export function withSampleCatalogFallbacks(catalog: CareerGameCatalog): CareerGameCatalog {
  const supportCards = new Map(catalog.supportCards);
  for (const card of SAMPLE_SUPPORT_CARD_FALLBACKS) {
    const id = Number(card.id);
    if (!supportCards.has(id)) {
      supportCards.set(id, card);
    }
  }
  const skills = new Map(catalog.skills);
  for (const [id, name, rarity, iconId] of SAMPLE_SKILL_FALLBACKS) {
    if (!skills.has(id)) {
      skills.set(id, {
        skill_id: id,
        name,
        rarity,
        icon: `utx_ico_skill_${iconId}`
      });
    }
  }
  return {
    ...catalog,
    supportCards,
    skills
  };
}

const SAMPLE_SUPPORT_HINT_SKILLS: ReadonlyMap<number, number[]> = new Map([
  [30028, [200332, 200352, 200382, 200432, 200762, 201182, 201242, 201262]],
  [30025, [200162, 200232, 200512, 200612, 200732, 201352, 201542]],
  [30016, [200152, 200352, 200462, 200512, 200881]],
  [30005, [200032, 200362, 200372, 200382, 200512, 200602, 200702, 201032, 201102]],
  [30010, [200012, 200192, 200262, 200372, 200492]],
  [30054, [200122, 200342, 200442, 200502, 200911, 201162, 201422, 201442]]
]);

const SAMPLE_SUPPORT_EVENT_SKILLS: ReadonlyMap<
  number,
  Array<{ skillId: number; hintDelta: number; eventTitle: string }>
> = new Map([
  [30028, [{ skillId: 200331, hintDelta: 1, eventTitle: 'Chain 3' }]],
  [30025, [{ skillId: 201351, hintDelta: 1, eventTitle: 'Chain 3' }]],
  [30016, [{ skillId: 200351, hintDelta: 1, eventTitle: 'Chain 3' }]],
  [30005, [{ skillId: 200381, hintDelta: 1, eventTitle: 'Chain 3' }]],
  [30010, [{ skillId: 200581, hintDelta: 1, eventTitle: 'Chain 3' }]],
  [30054, [{ skillId: 200601, hintDelta: 1, eventTitle: 'Chain 3' }]]
]);

function collectDeckEventSkills(params: {
  deckPartners: readonly CareerDeckPartner[];
  storyMeta?: ReadonlyMap<number, MasterStoryMetaEntry>;
  supportChains?: ReadonlyMap<number, number[]>;
  eventTitles?: ReadonlyMap<number, string>;
  eventEffectsCache?: ReadonlyMap<number, ChoiceRewardOptionPayload[]>;
  isSample: boolean;
}): Map<number, Array<{ skillId: number; hintDelta: number; eventTitle?: string }>> {
  const result = new Map<
    number,
    Array<{ skillId: number; hintDelta: number; eventTitle?: string }>
  >();
  const deckCardIds = new Set<number>();
  for (const partner of params.deckPartners) {
    if (!partner.isSpecialNpc && partner.supportCardId) {
      deckCardIds.add(partner.supportCardId);
    }
  }
  if (deckCardIds.size === 0) return result;

  const pushEntry = (
    cardId: number,
    skillId: number,
    hintDelta: number,
    eventTitle?: string
  ): void => {
    if (skillId <= 0) return;
    const bucket = result.get(cardId) ?? [];
    const existing = bucket.find((item) => item.skillId === skillId);
    if (existing) {
      if (hintDelta > existing.hintDelta) existing.hintDelta = hintDelta;
      return;
    }
    bucket.push({ skillId, hintDelta, eventTitle });
    result.set(cardId, bucket);
  };

  if (params.eventEffectsCache && params.eventEffectsCache.size > 0) {
    const storyToCard = new Map<number, number>();
    for (const [cardId, steps] of params.supportChains ?? []) {
      if (!deckCardIds.has(cardId)) continue;
      for (const sid of steps) storyToCard.set(sid, cardId);
    }
    for (const [storyId, meta] of params.storyMeta ?? []) {
      if (meta.supportCardId > 0 && deckCardIds.has(meta.supportCardId)) {
        storyToCard.set(storyId, meta.supportCardId);
      }
    }

    for (const [storyId, choices] of params.eventEffectsCache) {
      const cardId = storyToCard.get(storyId);
      if (!cardId) continue;
      const title = params.eventTitles?.get(storyId);
      for (const choice of choices) {
        for (const branch of choice.branches) {
          for (const gain of branch.gains) {
            if (gain.display_id === 6) {
              pushEntry(cardId, gain.effect_value_0, Math.max(1, gain.effect_value_1 || 1), title);
            } else if (gain.display_id === 7) {
              pushEntry(cardId, gain.effect_value_0, 0, title);
            } else if (gain.display_id === 31 || gain.display_id === 32) {
              if (gain.effect_value_1 > 0) {
                pushEntry(cardId, gain.effect_value_1, 1, title);
              }
              if (gain.display_id === 32 && gain.effect_value_2 > 0) {
                pushEntry(cardId, gain.effect_value_2, 1, title);
              }
            }
          }
        }
      }
    }
  }

  if (params.isSample && result.size === 0) {
    for (const cardId of deckCardIds) {
      const fallback = SAMPLE_SUPPORT_EVENT_SKILLS.get(cardId);
      if (!fallback) continue;
      for (const item of fallback) {
        pushEntry(cardId, item.skillId, item.hintDelta, item.eventTitle);
      }
    }
  }

  return result;
}

const SAMPLE_DECK_EFFECTS: ReadonlyMap<number, MasterSupportCardEffects> = new Map([
  [
    30028,
    {
      supportCardId: 30028,
      rarity: 3,
      effects: [
        { effectType: 15, values: [-1, -1, -1, -1, -1, -1, -1, -1, 5, 5, 5] },
        { effectType: 16, values: [-1, -1, -1, -1, -1, -1, -1, -1, 15, 15, 15] },
        { effectType: 17, values: [-1, -1, -1, 1, -1, 1, 1, -1, -1, 2, -1] }
      ],
      uniqueEffect: null
    }
  ],
  [
    30025,
    {
      supportCardId: 30025,
      rarity: 3,
      effects: [
        { effectType: 15, values: [5, 5, 5, 5, 5, 10, 10, 10, 10, 10, 10] },
        { effectType: 16, values: [10, 10, 10, 10, 15, 15, 15, 15, 20, 20, 20] },
        { effectType: 17, values: [-1, -1, 1, 1, 1, 1, 1, 1, 2, 2, 2] }
      ],
      uniqueEffect: null
    }
  ],
  [
    30016,
    {
      supportCardId: 30016,
      rarity: 3,
      effects: [
        { effectType: 15, values: [5, 5, 5, 5, 5, 5, 5, 10, 10, 10, 10] },
        { effectType: 16, values: [10, 10, 10, 10, 10, 15, 15, 15, 20, 20, 20] },
        { effectType: 17, values: [-1, -1, -1, 1, 1, 1, 1, 1, 1, 1, 2] }
      ],
      uniqueEffect: null
    }
  ],
  [
    30005,
    {
      supportCardId: 30005,
      rarity: 3,
      effects: [
        { effectType: 15, values: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5] },
        { effectType: 16, values: [10, 10, 10, 10, 10, 10, 10, 10, 15, 15, 15] },
        { effectType: 17, values: [-1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3] }
      ],
      uniqueEffect: null
    }
  ],
  [
    30010,
    {
      supportCardId: 30010,
      rarity: 3,
      effects: [
        { effectType: 15, values: [5, 5, 5, 5, 5, 10, 10, 10, 10, 10, 10] },
        { effectType: 16, values: [10, 10, 10, 10, 15, 15, 15, 15, 20, 20, 20] },
        { effectType: 17, values: [-1, -1, -1, -1, -1, 1, 1, 1, 1, 1, 1] }
      ],
      uniqueEffect: null
    }
  ],
  [
    30054,
    {
      supportCardId: 30054,
      rarity: 3,
      effects: [
        { effectType: 15, values: [5, 5, 5, 5, 5, 5, 5, 5, 10, 10, 10] },
        { effectType: 16, values: [5, 5, 5, 5, 10, 10, 10, 10, 15, 15, 15] },
        { effectType: 17, values: [-1, -1, -1, 1, 1, 1, 1, 1, 1, 2, 2] }
      ],
      uniqueEffect: null
    }
  ]
]);

const SAMPLE_RACE_PROGRAMS: ReadonlyMap<number, RaceProgramEntry> = new Map([
  [
    1020,
    {
      id: '1020',
      programId: 1020,
      raceInstanceId: 1020,
      name: 'Takarazuka Kinen',
      shortName: 'Takarazuka Kinen',
      grade: 'G1',
      month: 6,
      half: 2,
      turnLabel: 'Jun Late',
      years: ['classic', 'senior'],
      needFanCount: 20000,
      distance: 2200,
      ground: 1,
      fanCount: 15000,
      hasG1Spark: true
    }
  ],
  [
    1021,
    {
      id: '1021',
      programId: 1021,
      raceInstanceId: 1021,
      name: 'Teio Sho',
      shortName: 'Teio Sho',
      grade: 'G1',
      month: 6,
      half: 2,
      turnLabel: 'Jun Late',
      years: ['classic', 'senior'],
      needFanCount: 10000,
      distance: 2000,
      ground: 2,
      fanCount: 12000,
      hasG1Spark: true
    }
  ],
  [
    1022,
    {
      id: '1022',
      programId: 1022,
      raceInstanceId: 1022,
      name: 'Yonago Stakes',
      shortName: 'Yonago Stakes',
      grade: 'OP',
      month: 6,
      half: 2,
      turnLabel: 'Jun Late',
      years: ['classic', 'senior'],
      needFanCount: 2500,
      distance: 1600,
      ground: 1,
      fanCount: 2400
    }
  ]
]);

export const SAMPLE_CAREER_TURN: LiveTrainingTurnPayload = {
  capture_id: 'sample-turn-36',
  turn: 36,
  month: 6,
  card_id: 100601,
  scenario_id: 5,
  energy: 64,
  max_energy: 100,
  mood: 5,
  skill_points: 540,
  fans: 48200,
  evaluation_value: 14680,
  total_races: 5,
  win_count: 5,
  star: 4,
  stats: [782, 540, 694, 412, 628],
  stat_caps: [1600, 1200, 1400, 1200, 1300],
  conditions: [8, 7],
  aptitudes: {
    distance: [3, 7, 7, 6],
    style: [3, 7, 7, 4],
    ground: [7, 6]
  },
  scenario: {
    id: 5,
    state: {
      type: 'grand_masters',
      ready_to_absorb: false,
      unresolved_slots: 0,
      run: {
        pending_slots: [
          { color: 'Red', training: 'Speed', source: 'Training', turn: 31 },
          { color: 'Blue', training: 'Stamina', source: 'Training', turn: 32 },
          { color: 'Red', training: 'Speed', source: 'Training', turn: 33 },
          { color: 'Yellow', training: 'Wit', source: 'Training', turn: 34 },
          { color: 'Blue', training: 'Power', source: 'Training', turn: 35 },
          { color: 'Red', training: 'Speed', source: 'Training', turn: 36 }
        ],
        goddess_levels: [2, 1, 1]
      }
    }
  },
  facilities: [
    {
      facility: 0,
      level: 4,
      fail_rate: 0,
      gains: [44, 0, 18, 0, 0],
      total_gain: 62,
      partners: [
        { chara_id: 1, bond: 95 },
        { chara_id: 2, bond: 85 }
      ]
    },
    {
      facility: 1,
      level: 2,
      fail_rate: 0,
      gains: [0, 22, 0, 8, 0],
      total_gain: 30,
      partners: [{ chara_id: 3, bond: 72 }]
    },
    {
      facility: 2,
      level: 3,
      fail_rate: 0,
      gains: [0, 10, 28, 0, 0],
      total_gain: 38,
      partners: [
        { chara_id: 4, bond: 68 },
        { chara_id: 102, bond: 54 }
      ]
    },
    {
      facility: 3,
      level: 1,
      fail_rate: 4,
      gains: [6, 0, 6, 17, 0],
      total_gain: 29,
      partners: []
    },
    {
      facility: 4,
      level: 3,
      fail_rate: 0,
      gains: [10, 0, 0, 0, 29],
      total_gain: 39,
      partners: [
        { chara_id: 5, bond: 84 },
        { chara_id: 6, bond: 62 }
      ]
    }
  ],
  bond_pressures: [0.4, 0.25, 0.5, 0, 0.35],
  evaluations: [
    { chara_id: 1, bond: 95, training_facility: 0, story_step: 2, is_appear: true },
    { chara_id: 2, bond: 85, training_facility: 0, story_step: 3, is_appear: true },
    { chara_id: 3, bond: 72, training_facility: 1, story_step: 1, is_appear: true },
    { chara_id: 4, bond: 68, training_facility: 2, story_step: 0, is_appear: true },
    { chara_id: 5, bond: 84, training_facility: 4, story_step: 2, is_appear: true },
    { chara_id: 6, bond: 62, training_facility: 4, story_step: 1, is_appear: true },
    { chara_id: 102, bond: 54, training_facility: 2, story_step: 0, is_appear: true }
  ],
  deck: [
    { slot: 1, support_card_id: 30028 },
    { slot: 2, support_card_id: 30025 },
    { slot: 3, support_card_id: 30016 },
    { slot: 4, support_card_id: 30005 },
    { slot: 5, support_card_id: 30010 },
    { slot: 6, support_card_id: 30054 }
  ],
  skills: [
    { skill_id: 100061, level: 3 },
    { skill_id: 200532, level: 1 },
    { skill_id: 201651, level: 1 }
  ],
  reserved_races: [{ year: 2, program_id: 74 }]
};

export const SAMPLE_CAREER_PACKET: LiveCareerPacketPayload = {
  capture_id: 'sample-turn-36',
  turn: 36,
  card_id: 100601,
  scenario_id: 5,
  fans: 48200,
  deck_ids: [30028, 30025, 30016, 30005, 30010, 30054],
  kind: 'home',
  career_static: {
    schema: 'cygames.single_mode.static.v1',
    chara_info: {
      support_card_array: [
        { position: 1, support_card_id: 30028, limit_break_count: 4 },
        { position: 2, support_card_id: 30025, limit_break_count: 4 },
        { position: 3, support_card_id: 30016, limit_break_count: 3 },
        { position: 4, support_card_id: 30005, limit_break_count: 4 },
        { position: 5, support_card_id: 30010, limit_break_count: 4 },
        { position: 6, support_card_id: 30054, limit_break_count: 2 }
      ]
    }
  },
  data: {
    chara_info: {
      win_saddle_id_array: [10, 14, 15, 27],
      skill_tips_array: [
        { skill_id: 200332, level: 3 },
        { skill_id: 200352, level: 2 },
        { skill_id: 200132, level: 4 }
      ]
    },
    home_info: {
      command_info_array: [
        {
          command_type: 1,
          command_id: 101,
          level: 4,
          failure_rate: 0,
          training_partner_array: [1, 2],
          tips_event_partner_array: [1],
          params_inc_dec_info_array: [
            { target_type: 1, value: 44 },
            { target_type: 3, value: 18 },
            { target_type: 10, value: -23 },
            { target_type: 30, value: 8 }
          ]
        },
        {
          command_type: 1,
          command_id: 105,
          level: 2,
          failure_rate: 0,
          training_partner_array: [3],
          tips_event_partner_array: [],
          params_inc_dec_info_array: [
            { target_type: 2, value: 22 },
            { target_type: 4, value: 8 },
            { target_type: 10, value: -19 },
            { target_type: 30, value: 4 }
          ]
        },
        {
          command_type: 1,
          command_id: 102,
          level: 3,
          failure_rate: 0,
          training_partner_array: [4, 102],
          tips_event_partner_array: [],
          params_inc_dec_info_array: [
            { target_type: 2, value: 10 },
            { target_type: 3, value: 28 },
            { target_type: 10, value: -20 },
            { target_type: 30, value: 5 }
          ]
        },
        {
          command_type: 1,
          command_id: 103,
          level: 1,
          failure_rate: 4,
          training_partner_array: [],
          tips_event_partner_array: [],
          params_inc_dec_info_array: [
            { target_type: 1, value: 6 },
            { target_type: 3, value: 6 },
            { target_type: 4, value: 17 },
            { target_type: 10, value: -22 },
            { target_type: 30, value: 2 }
          ]
        },
        {
          command_type: 1,
          command_id: 106,
          level: 3,
          failure_rate: 0,
          training_partner_array: [5, 6],
          tips_event_partner_array: [5],
          params_inc_dec_info_array: [
            { target_type: 1, value: 10 },
            { target_type: 5, value: 29 },
            { target_type: 10, value: 5 },
            { target_type: 30, value: 11 }
          ]
        }
      ]
    },
    venus_data_set: {
      venus_chara_command_info_array: [
        { command_id: 101, spirit_id: 1, color: 'red', is_boost: 1 },
        { command_id: 105, spirit_id: 10, color: 'blue', is_boost: 0 },
        { command_id: 102, spirit_id: 11, color: 'blue', is_boost: 1 },
        { command_id: 103, spirit_id: 20, color: 'yellow', is_boost: 0 },
        { command_id: 106, spirit_id: 5, color: 'red', is_boost: 0 },
        { command_id: 301, spirit_id: 22, color: 'yellow', is_boost: 0 },
        { command_id: 401, spirit_id: 14, color: 'blue', is_boost: 0 },
        { command_id: 801, spirit_id: 6, color: 'red', is_boost: 0 }
      ]
    }
  }
};
