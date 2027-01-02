import type { StatIcon, SupportRarity } from '@/lib/game-assets/art-links';
import type { CareerRaceRewardEstimate } from '@/pages/companion/career/career-race';
import type { TrainingEv } from '@/pages/companion/career/training-ev';
import type { RaceBadgeData } from './race-types';

export type CareerStatKey = 'speed' | 'stamina' | 'power' | 'guts' | 'wit';

export const CAREER_STAT_KEYS: readonly CareerStatKey[] = [
  'speed',
  'stamina',
  'power',
  'guts',
  'wit'
];

export const CAREER_STAT_LABELS: Record<CareerStatKey, { full: string; short: string }> = {
  speed: { full: 'Speed', short: 'SPD' },
  stamina: { full: 'Stamina', short: 'STA' },
  power: { full: 'Power', short: 'PWR' },
  guts: { full: 'Guts', short: 'GUT' },
  wit: { full: 'Wit', short: 'WIT' }
};

export interface CareerConditionBadge {
  id: number;
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
}

export interface CareerPartnerPresence {
  id: number;
  resolvedCharaId?: number;
  name: string;
  initials?: string;
  image?: string;
  typeIcon?: StatIcon;
  bond: number;
  bondGain: number;
  usefulBondGain: number;
  reachesCutoff: boolean;
  unlocksRainbow?: boolean;
  isRainbowReady?: boolean;
  isRainbow: boolean;
  hasHint: boolean;
  allHintsMaxed?: boolean;
  isSpecialNpc: boolean;
}

export interface CareerFacilityColumn extends TrainingEv {
  id: string;
  facilityIndex: number;
  statKey: CareerStatKey | 'ss';
  label: string;
  shortLabel: string;
  icon?: StatIcon;
  level: number | null;
  trainingsToNextLevel?: number | null;
  trainingsToNextLevelExact?: boolean;
  currentStat: number | null;
  statCap: number | null;
  rawGains: [number, number, number, number, number];
  compensatedGains: [number, number, number, number, number];
  totalRawGain: number;
  totalCompensatedGain: number;
  skillPointGain: number | null;
  energyDelta: number | null;
  energyRatio: number | null;
  failRate: number | null;
  rainbowCount: number;
  hintCount: number;
  totalBondGain: number;
  usefulBondGain: number;
  isRecommended: boolean;
  partners: CareerPartnerPresence[];
  scenarioNote?: string;
  scenarioTone?: 'accent' | 'warning' | 'success' | 'neutral';
  gmShardColor?: GrandMastersColor;
  gmShardDoubled?: boolean;
  gmShardSpiritId?: number;
  gmShardImage?: string;
  gmBonusSp?: number;
  gmBonusStats?: [number, number, number, number, number];
  gmBonusTotalStats?: number;
  gmAncestorsGuaranteed?: boolean;
  gmYellowOffTypeCount?: number;
  gmVerdictTag?: string;
  gmVerdictTone?: 'success' | 'accent' | 'warning' | 'danger' | 'neutral';
  gmTooltipDetail?: string;
  glTokens?: Array<{ key: GrandLiveTokenEntry['key']; delta: number }>;
  uafSport?: { color: 'blue' | 'red' | 'yellow'; commandId: number; rank?: number };
  aoharuBurstCount?: number;
  aoharuSpiritCount?: number;
}

export interface CareerDeckPartner {
  slot: number;
  supportCardId: number | null;
  charaId: number;
  name: string;
  initials?: string;
  title?: string;
  image?: string;
  type: StatIcon | null;
  rarity?: SupportRarity;
  limitBreak: number | null;
  level?: number | null;
  raceBonusPct?: number;
  fanBonusPct?: number;
  bond: number;
  cutoff: number;
  trainingBondGain: number;
  trainingUsefulBondGain: number;
  reachesCutoff: boolean;
  unlocksRainbow?: boolean;
  isFriendOrGroup: boolean;
  isSpecialNpc: boolean;
  hasHint: boolean;
  allHintsMaxed?: boolean;
  hintGainPerHit?: number;
  facilityIndex: number | null;
  isRainbowReady: boolean;
  chainStep?: number;
  chainTotal?: number;
  chainEnded?: boolean;
  groupOutingSteps?: number[];
}

export interface CareerHintPoolSkill {
  skillId: number;
  name: string;
  icon?: string;
  rarity: 'normal' | 'gold' | 'evolved' | 'special' | 'unique-inherited' | 'unique-main';
  currentHintLevel: number;
  isOwned: boolean;
  isMaxed: boolean;
  sourceKind: 'training' | 'event';
  eventHintDelta?: number;
  eventTitle?: string;
  sourceCardName?: string;
  sourceCardImage?: string;
  sourceSlot?: number;
}

export interface CareerPartnerHintPool {
  slot: number;
  supportCardId: number;
  name: string;
  shortName: string;
  image?: string;
  facilityIndex: number | null;
  hasHintNow: boolean;
  hintGainPerHit: number;
  trainingSkills: CareerHintPoolSkill[];
  eventSkills: CareerHintPoolSkill[];
  openTrainingCount: number;
  allTrainingMaxed: boolean;
}

export interface CareerAkikawaFanFest {
  applicable: boolean;
  bond: number;
  bondTarget: number;
  fans: number;
  fanTarget: number;
  isDirt: boolean;
  ready: boolean;
  done: boolean;
}

export interface CareerRunCounters {
  rests: number;
  recreations: number;
  races: number;
  failed: number;
  atRisk: number;
  rainbows: number;
  turnsSinceRainbow: number;
}

export interface CareerLivePaceJudge {
  parsePct: number;
  tier: 'gold' | 'pink' | 'orange' | 'purple' | 'blue' | 'green' | 'gray';
  verdict: string;
  detail: string;
  medianStatsAtTurn: number;
  p90StatsAtTurn: number;
  deltaVsMedian: number;
  sampleRuns: number;
}

export interface CareerScheduledRace {
  programId: number;
  turn: number | null;
  turnsUntil: number | null;
  yearLabel: string;
  scheduleLabel: string;
  badge: RaceBadgeData;
  needFanCount: number | null;
  fanDeficit: number;
  isGoal?: boolean;
  isPlanned?: boolean;
  goalRequirement?: string;
  rewardEstimate?: CareerRaceRewardEstimate | null;
  distanceMeters?: number | null;
  groundLabel?: 'Turf' | 'Dirt' | null;
}

export interface CareerTimelineMilestone {
  id: string;
  isRace: boolean;
  turn: number;
  endTurn?: number;
  kind: 'debut' | 'goal' | 'fans' | 'summer' | 'scenario' | 'finale' | 'reserved';
  label: string;
  shortLabel: string;
  detail?: string;
  grade?: string;
  completed: boolean;
  isCurrent: boolean;
  turnsUntil: number;
  fanDeficit?: number;
}

export interface CareerTurnLogEntry {
  turn: number;
  calendarLabel: string;
  actionLabel: string;
  statDeltas: [number, number, number, number, number];
  totalStatDelta: number;
  spDelta: number;
  energyDelta: number;
  fanDelta: number;
  eventTitles: string[];
  gainedSkills: string[];
}

export interface TrackblazerShopEntry {
  itemId: number;
  name: string;
  effect: string;
  worth: string | null;
  coins: number;
  originalCoins: number;
  bought: number;
  limit: number;
  turnsLeft: number;
}

export interface TrackblazerOwnedEntry {
  itemId: number;
  name: string;
  effect: string;
  count: number;
}

export type GrandMastersColor = 'red' | 'blue' | 'yellow';

export interface GrandMastersFragmentSlot {
  index: number;
  color: GrandMastersColor | 'empty';
  label: string;
  spiritId?: number;
  spriteKey?: string;
  image?: string;
}

export interface GrandMastersDuelOption {
  label: string;
  facilityIndex: number | null;
  addedColor: GrandMastersColor;
  spiritId?: number;
  image?: string;
  count: 1 | 2;
  outcomeLabel: string;
  outcomeTone: GrandMastersColor | 'tie' | 'neutral';
  fit?: 'target' | 'risk' | 'neutral';
}

export interface GrandMastersActionHint {
  badge: string;
  note: string;
  tone: 'success' | 'warning' | 'accent';
}

export interface GrandMastersStrategySummary {
  targetColor: GrandMastersColor;
  targetUrgency: 'critical' | 'recommended' | 'flexible';
  targetLabel: string;
  targetReason: string;
  burstDirective: 'burst_now' | 'hold_for_race' | 'spend_energy_first' | 'none';
  burstReason: string | null;
  trainingBonusPct: number;
  redEnergyDiscountPct: number;
  blueHintRatePct: number;
  yellowEventEffectPct: number;
  nextRaceGateStatus: string | null;
  nextRaceRedPreview: string | null;
  goldSkillNote: string | null;
  advisories: Array<{ tone: 'info' | 'warning' | 'success'; text: string }>;
  actionHints: {
    rest?: GrandMastersActionHint;
    rec?: GrandMastersActionHint;
    race?: GrandMastersActionHint;
  };
}

export interface GrandMastersActionShard {
  label: 'Rest' | 'Rec' | 'Race';
  color: GrandMastersColor;
  spiritId?: number;
  image?: string;
  doubled: boolean;
}

export interface GrandMastersDuelState {
  slot1: GrandMastersColor | null;
  slot5: GrandMastersColor | null;
  filledCount: number;
  remainingSlots: number;
  layer2: [
    GrandMastersColor | 'empty',
    GrandMastersColor | 'empty',
    GrandMastersColor | 'empty',
    GrandMastersColor | 'empty'
  ];
  layer2Images?: [string | undefined, string | undefined, string | undefined, string | undefined];
  layer3: [GrandMastersColor | 'empty', GrandMastersColor | 'empty'];
  layer3Images?: [string | undefined, string | undefined];
  apex: GrandMastersColor | 'tie' | 'empty';
  apexImage?: string;
  status: 'open' | 'needs_slot5' | 'guaranteed' | 'leading' | 'coin_flip' | 'resolved';
  winner: GrandMastersColor | null;
  slot1Count: number;
  slot5Count: number;
  summary: string;
  goddessNotes: Record<GrandMastersColor, { status: string; eliminated: boolean }>;
  nextRaceLabel: string | null;
  nextRaceTurnsUntil: number | null;
  actionShards: GrandMastersActionShard[];
  turnOptions: GrandMastersDuelOption[];
  strategy?: GrandMastersStrategySummary;
}

export interface GrandLiveTokenEntry {
  key: 'dance' | 'passion' | 'vocal' | 'visual' | 'mental';
  label: string;
  value: number;
  cap: number;
}

export interface UafSportCell {
  color: 'blue' | 'red' | 'yellow';
  facilityIndex: number;
  rank: number;
}

export type ScenarioTrackerData =
  | {
      kind: 'ura';
      akikawaBond: number;
      akikawaTarget: number;
      happyMeekPresent: boolean;
      happyMeekFacility: string | null;
      facilityLevels: [number, number, number, number, number];
      completedGoals: number;
      totalGoals: number;
      nextGoalLabel: string | null;
    }
  | {
      kind: 'aoharu';
      teamRank: string | null;
      spiritTrainingCount: number;
      spiritExplosionCount: number;
      nextCupTurn: number | null;
      turnsUntilCup: number | null;
    }
  | {
      kind: 'trackblazer';
      coins: number;
      saleValue: number;
      winPoints: number;
      items: TrackblazerShopEntry[];
      owned: TrackblazerOwnedEntry[];
    }
  | {
      kind: 'grand_masters';
      readyToAbsorb: boolean;
      unresolvedSlots: number;
      fragments: GrandMastersFragmentSlot[];
      resolvedWisdomColor?: GrandMastersColor | null;
      goddessLevels: { red: number; blue: number; yellow: number };
      goddessImages?: { red?: string; blue?: string; yellow?: string };
      activeEffectLabel: string | null;
      duel?: GrandMastersDuelState;
    }
  | {
      kind: 'grand_live';
      tokens: GrandLiveTokenEntry[];
      nextSongLabel: string | null;
      ownedSongsCount: number;
      nextConcertTurn?: number | null;
    }
  | {
      kind: 'project_larc';
      aptitudePoints: number;
      starGauge: number;
      ssMatchReady: boolean;
      expectationGauge: number | null;
    }
  | {
      kind: 'uaf';
      blueLevel: number;
      redLevel: number;
      yellowLevel: number;
      heatCount: number;
      targetRank?: number;
      sports?: UafSportCell[];
    }
  | {
      kind: 'summary';
      scenarioName: string;
      metrics: Array<{ label: string; value: string }>;
    };
