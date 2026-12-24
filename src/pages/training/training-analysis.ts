import { trainerDisplayName } from '@/lib/profile/trainer-name';
import { readTraineeLevel } from '@/lib/game-data/cards/trainee-upgrades';
import scenarioCaps from './report/scenario/global-caps.json';
import { readFactors } from './report/sparks';
import { readGainRecord, type GainRecord } from './report/gains/gain-records';
import { facilityCommands } from './report/scenario/commands';
import {
  scenarioDatasets,
  readScenario,
  friendship,
  type ScenarioSnapshot
} from './report/scenario/snapshot';
import type { TrainingCatalog } from '@/lib/game-data/training-catalog';
import { statSupports, type StatSupport } from './report/placement-luck';
import { computeBaseStatRating } from '@/lib/game-data/stat-rating';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { TrainingRunDetail } from '@/pages/companion/companion-repository';
import { DEFAULT_CHARA_GOAL_SCHEDULES } from './trainee-schedules';
import type {
  DeckCardSlot,
  DeckPerformanceRow,
  PercentileBand,
  ScenarioBenchmarks,
  SupportCardAnalyticsRow,
  TrainingRunFeedRow
} from './training-types';

/**
 * Resolves either a 6-digit skill_id (e.g. 200332 / 200331) or a 5-digit Cygames skill group_id
 * (e.g. 20033 from skill_tips_array) against the skills catalog.
 */
export function resolveHintSkill(
  skills: ReadonlyMap<number, SkillData>,
  id: number
): SkillData | undefined {
  if (!Number.isFinite(id) || id <= 0) return undefined;
  const direct = skills.get(id);
  if (direct) return direct;
  if (id < 100_000) {
    return (
      skills.get(id * 10 + 2) ??
      skills.get(id * 10 + 1) ??
      skills.get(id * 10 + 4) ??
      skills.get(id * 10)
    );
  }
  return undefined;
}

/**
 * Matches a list of hinted skill IDs (which may be 6-digit skill_ids or legacy 5-digit group_ids)
 * against a selected filter skill_id.
 */
export function matchesHintSkill(hintedIds: readonly number[], filterSkillId: number): boolean {
  if (hintedIds.includes(filterSkillId)) return true;
  if (filterSkillId >= 100_000) {
    const groupId = Math.floor(filterSkillId / 10);
    if (hintedIds.includes(groupId)) return true;
  } else {
    return hintedIds.some((id) => id >= 100_000 && Math.floor(id / 10) === filterSkillId);
  }
  return false;
}

/** Stable canonical key for comparing decks across user runs and R2 aggregates. */
export function canonicalDeckSignature(deckCards: readonly DeckCardSlot[]): string {
  return [...deckCards]
    .filter((c) => c.card_id > 0)
    .sort((a, b) => a.card_id - b.card_id || a.limit_break - b.limit_break)
    .map((c) => `${c.card_id}:${Math.max(0, Math.min(4, c.limit_break))}`)
    .join(',');
}

/** Short deterministic hex fingerprint for synthetic local deck hashes (no collisions on shared first card). */
export function shortDeckHash(deckCards: readonly DeckCardSlot[]): string {
  const sig = canonicalDeckSignature(deckCards);
  if (!sig) return '';
  let h1 = 0x811c9dc5;
  for (let i = 0; i < sig.length; i += 1) {
    h1 ^= sig.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0');
}

export interface ParseTierInfo {
  label: string;
  tier: 'gold' | 'pink' | 'orange' | 'purple' | 'blue' | 'green' | 'gray';
  color: string;
  bg: string;
}

export function supportCardTypeToIndex(type: string | number): number {
  if (typeof type === 'number' && Number.isFinite(type)) return type;
  switch (String(type).trim().toLowerCase()) {
    case 'speed':
      return 0;
    case 'stamina':
      return 1;
    case 'power':
      return 2;
    case 'guts':
      return 3;
    case 'wit':
    case 'wiz':
    case 'intelligence':
    case 'wisdom':
      return 4;
    case 'friend':
    case 'pal':
      return 5;
    case 'group':
      return 6;
    default:
      return -1;
  }
}

export function getParseTier(parsePct: number): ParseTierInfo {
  const p = Math.max(0, Math.min(100, Math.round(parsePct)));
  if (p >= 100) {
    return {
      label: 'Rank 1',
      tier: 'gold',
      color: 'var(--parse-gold)',
      bg: 'var(--parse-gold-bg)'
    };
  }
  if (p >= 99) {
    return {
      label: 'Mythic',
      tier: 'pink',
      color: 'var(--parse-pink)',
      bg: 'var(--parse-pink-bg)'
    };
  }
  if (p >= 95) {
    return {
      label: 'Legendary',
      tier: 'orange',
      color: 'var(--parse-orange)',
      bg: 'var(--parse-orange-bg)'
    };
  }
  if (p >= 75) {
    return {
      label: 'Epic',
      tier: 'purple',
      color: 'var(--parse-purple)',
      bg: 'var(--parse-purple-bg)'
    };
  }
  if (p >= 50) {
    return {
      label: 'Rare',
      tier: 'blue',
      color: 'var(--parse-blue)',
      bg: 'var(--parse-blue-bg)'
    };
  }
  if (p >= 25) {
    return {
      label: 'Uncommon',
      tier: 'green',
      color: 'var(--parse-green)',
      bg: 'var(--parse-green-bg)'
    };
  }
  return {
    label: 'Common',
    tier: 'gray',
    color: 'var(--parse-gray)',
    bg: 'var(--parse-gray-bg)'
  };
}

/** Interpolates a 0..100 percentile parse from scenario p10..p99 benchmarks. */
export function interpolatePercentile(value: number, band: PercentileBand | undefined): number {
  if (!band || band.p50 <= 0) return 50;
  const anchors: ReadonlyArray<[number, number]> = [
    [band.p10 * 0.85, 0],
    [band.p10, 10],
    [band.p25, 25],
    [band.p50, 50],
    [band.p75, 75],
    [band.p90, 90],
    [band.p95, 95],
    [band.p99, 99],
    [band.p99 * 1.05, 100]
  ];
  if (value <= anchors[0]![0]) return 1;
  for (let i = 1; i < anchors.length; i += 1) {
    const [x0, y0] = anchors[i - 1]!;
    const [x1, y1] = anchors[i]!;
    if (value <= x1) {
      if (x1 <= x0) return y1;
      const frac = (value - x0) / (x1 - x0);
      return Math.round((y0 + frac * (y1 - y0)) * 10) / 10;
    }
  }
  return 100;
}

export type CardFilterLogic = 'and' | 'or';

export interface DeckAndRunFilters {
  scenarioId: number | null;
  search: string;
  includeCards: number[];
  excludeCards: number[];
  cardLogic: CardFilterLogic;
  includeTrainees: number[];
  excludeTrainees: number[];
  skillId: number | null;
  exactTypes: Partial<Record<0 | 1 | 2 | 3 | 4 | 5 | 6, number>>;
  racesMin: number | null;
  racesMax: number | null;
  runMode: 'all' | 'manual' | 'independent';
  onlyMine: boolean;
  canBuild: boolean;
}

export function defaultDeckAndRunFilters(): DeckAndRunFilters {
  return {
    scenarioId: null,
    search: '',
    includeCards: [],
    excludeCards: [],
    cardLogic: 'and',
    includeTrainees: [],
    excludeTrainees: [],
    skillId: null,
    exactTypes: {},
    racesMin: null,
    racesMax: null,
    runMode: 'all',
    onlyMine: false,
    canBuild: false
  };
}

/**
 * Exact limit-break-aware deck buildability check:
 * At least 5 of the 6 deck cards must be owned in the user's synced support roster at >= required LB;
 * the remaining 1 card can be borrowed from a friend.
 */
export function canBuildDeck(
  deckCards: readonly DeckCardSlot[],
  ownedRoster: ReadonlyMap<number, number>
): boolean {
  if (deckCards.length === 0 || ownedRoster.size === 0) return false;
  let missingCount = 0;
  for (const slot of deckCards) {
    const ownedLb = ownedRoster.get(slot.card_id);
    if (ownedLb === undefined || ownedLb < slot.limit_break) {
      missingCount += 1;
      if (missingCount > 1) return false;
    }
  }
  return true;
}

function matchesCardSet(
  cardIds: readonly number[],
  includeCards: readonly number[],
  excludeCards: readonly number[],
  logic: CardFilterLogic
): boolean {
  for (const ex of excludeCards) {
    if (cardIds.includes(ex)) return false;
  }
  if (includeCards.length === 0) return true;
  if (logic === 'or') {
    return includeCards.some((id) => cardIds.includes(id));
  }
  return includeCards.every((id) => cardIds.includes(id));
}

export function filterDecks(
  decks: readonly DeckPerformanceRow[],
  filters: DeckAndRunFilters,
  ownedRoster: ReadonlyMap<number, number>,
  nameLookup?: {
    cardName?: (cardId: number) => string;
    traineeName?: (cardId: number) => string;
  }
): DeckPerformanceRow[] {
  const q = filters.search.trim().toLowerCase();
  return decks.filter((deck) => {
    if (filters.scenarioId !== null && !deck.scenarios.includes(filters.scenarioId)) return false;
    if (filters.onlyMine && !deck.has_mine) return false;
    if (filters.canBuild && !canBuildDeck(deck.cards, ownedRoster)) return false;
    if (filters.runMode === 'manual' && deck.manual_runs <= 0) return false;
    if (filters.runMode === 'independent' && deck.independent_runs <= 0) return false;

    const deckCardIds = deck.cards.map((c) => c.card_id);
    if (
      !matchesCardSet(deckCardIds, filters.includeCards, filters.excludeCards, filters.cardLogic)
    ) {
      return false;
    }

    if (
      filters.includeTrainees.length > 0 &&
      !filters.includeTrainees.some((t) => deck.trainees.includes(t))
    ) {
      return false;
    }
    if (
      filters.excludeTrainees.length > 0 &&
      deck.trainees.length > 0 &&
      deck.trainees.every((t) => filters.excludeTrainees.includes(t))
    ) {
      return false;
    }

    if (filters.skillId !== null && !matchesHintSkill(deck.hinted_skill_ids, filters.skillId)) {
      return false;
    }

    for (const [idxStr, expected] of Object.entries(filters.exactTypes)) {
      if (expected === undefined || Number.isNaN(expected)) continue;
      const idx = Number(idxStr);
      if ((deck.type_counts[idx] ?? 0) !== expected) return false;
    }

    if (filters.racesMin !== null && deck.avg_races < filters.racesMin) return false;
    if (filters.racesMax !== null && deck.avg_races > filters.racesMax) return false;

    if (q) {
      const cardNames = deckCardIds.map((id) => nameLookup?.cardName?.(id) ?? String(id)).join(' ');
      const traineeNames = deck.trainees
        .map((id) => nameLookup?.traineeName?.(id) ?? String(id))
        .join(' ');
      const hay = `${deck.deck_hash} ${deck.type_label} ${cardNames} ${traineeNames}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function feedPlayerName(run: Pick<TrainingRunFeedRow, 'player_label' | 'is_mine'>) {
  return run.is_mine ? 'You' : trainerDisplayName(run.player_label, null, 'Anonymous');
}

export function filterRuns(
  runs: readonly TrainingRunFeedRow[],
  filters: DeckAndRunFilters,
  nameLookup?: {
    traineeName?: (cardId: number) => string;
    cardName?: (cardId: number) => string;
  }
): TrainingRunFeedRow[] {
  const q = filters.search.trim().toLowerCase();
  return runs.filter((run) => {
    if (filters.scenarioId !== null && run.scenario_id !== filters.scenarioId) return false;
    if (filters.onlyMine && !run.is_mine) return false;
    if (filters.runMode !== 'all' && run.run_mode !== filters.runMode) return false;

    const deckCardIds = run.deck_cards.map((c) => c.card_id);
    if (
      !matchesCardSet(deckCardIds, filters.includeCards, filters.excludeCards, filters.cardLogic)
    ) {
      return false;
    }
    if (filters.includeTrainees.length > 0 && !filters.includeTrainees.includes(run.card_id)) {
      return false;
    }
    if (filters.excludeTrainees.includes(run.card_id)) return false;

    if (filters.racesMin !== null && run.races_run < filters.racesMin) return false;
    if (filters.racesMax !== null && run.races_run > filters.racesMax) return false;

    if (q) {
      const trainee = nameLookup?.traineeName?.(run.card_id) ?? String(run.card_id);
      const cards = deckCardIds.map((id) => nameLookup?.cardName?.(id) ?? String(id)).join(' ');
      const hay = `${feedPlayerName(run)} ${run.deck_hash} ${trainee} ${cards}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export interface SupportCardFilters {
  scenarioId: number | null;
  cardType: string;
  limitBreak: number; // -1 = all, 0..4 = specific LB
  skillId: number | null;
  racesMin: number | null;
  racesMax: number | null;
  onlyMine: boolean;
  search: string;
}

export function filterSupportCards(
  rows: readonly SupportCardAnalyticsRow[],
  filters: SupportCardFilters,
  ownedRoster: ReadonlyMap<number, number>,
  cardNameLookup?: (cardId: number) => string
): SupportCardAnalyticsRow[] {
  const q = filters.search.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.scenarioId !== null && row.scenario_id !== filters.scenarioId) return false;
    if (row.limit_break !== filters.limitBreak) return false;
    if (filters.cardType !== 'all' && row.card_type !== filters.cardType) return false;
    if (filters.onlyMine) {
      const ownedLb = ownedRoster.get(row.support_card_id);
      if (ownedLb === undefined) return false;
      if (filters.limitBreak >= 0 && ownedLb < filters.limitBreak) return false;
    }
    if (
      filters.skillId !== null &&
      !matchesHintSkill(
        row.hint_rates.map((h) => h.skill_id),
        filters.skillId
      )
    ) {
      return false;
    }
    if (filters.racesMin !== null && row.avg_races < filters.racesMin) return false;
    if (filters.racesMax !== null && row.avg_races > filters.racesMax) return false;
    if (q) {
      const name = (
        cardNameLookup?.(row.support_card_id) ?? String(row.support_card_id)
      ).toLowerCase();
      if (!name.includes(q) && !String(row.support_card_id).includes(q)) return false;
    }
    return true;
  });
}

export interface AnalyzedOfferedPartner {
  slotIdx: number | null;
  targetId: number;
  cardId: number | null;
  bond: number;
  isRainbow: boolean;
  hasHint: boolean;
}

export interface AnalyzedOfferedFacility {
  level: number | null;
  facility: number;
  gains: [number, number, number, number, number];
  spGain: number;
  energyDelta: number | null;
  failRate: number | null;
  partnersRecorded: boolean;
  hintsRecorded?: boolean;
  partners: AnalyzedOfferedPartner[];
  isChosen: boolean;
  isRainbow: boolean;
}

interface RecordedFields {
  hints: boolean;
  mood: boolean;
  fans: boolean;
  skills: boolean;
  conditions: boolean;
  stats: boolean;
  sp: boolean;
  energy: boolean;
}

export interface AnalyzedTurnRow {
  gainRecord: GainRecord;
  learned: AnalyzedLearnedSkill[];
  conditions: number[];
  bonds: ReadonlyMap<number, number>;
  statCaps: number[] | null;
  evaluation: number | null;
  races: number | null;
  wins: number | null;
  outcome: boolean | null;
  scenario: ScenarioSnapshot | null;
  recorded: RecordedFields;
  inferred: boolean;
  turn: number;
  phase: 'Junior' | 'Classic' | 'Senior' | 'Finals';
  calendarLabel: string;
  isSummerCamp: boolean;
  stats: [number, number, number, number, number];
  deltas: [number, number, number, number, number];
  totalStatGain: number;
  statSum: number;
  scoreEst: number;
  skillPoints: number;
  spDelta: number;
  energy: number;
  maxEnergy: number;
  energyDelta: number;
  mood: number;
  fans: number;
  fanDelta: number;
  orangeBonds: number;
  action: 'training' | 'rest' | 'race' | 'recreation' | 'infirmary' | 'unknown';
  facility: number | null;
  isRainbow: boolean;
  failRate: number | null;
  failed: boolean;
  hintsGained: AnalyzedHintEvent[];
  offeredFacilities: AnalyzedOfferedFacility[];
  raceName: string | null;
}

export interface AnalyzedRaceEntry {
  turn: number;
  calendarLabel: string;
  phase: 'Junior' | 'Classic' | 'Senior' | 'Finals';
  raceName: string;
  fanGain: number;
  totalFans: number;
  statGain: number;
}

export interface RunActionCounts {
  speed: number;
  stamina: number;
  power: number;
  guts: number;
  wit: number;
  race: number;
  rest: number;
  recreation: number;
  infirmary: number;
  rainbow: number;
  failed: number;
}

export interface RunLuckSummary {
  verdict: string;
  parseHeadline: string;
  rainbowRatePct: number;
  trainingTurns: number;
  medianOrangeTurn: number | null;
  riskyClicksSurvived: number;
  luckScore: number | null;
}

export interface AnalyzedLearnedSkill {
  skillId: number;
  level: number;
}

export interface AnalyzedHintEvent {
  gain: number | null;
  level: number | null;
  turn: number;
  calendarLabel: string;
  skillId: number;
}

export interface AnalyzedParentSummary {
  potentialLevel: number | undefined;
  positionId: number | null;
  cardId: number;
  blueStars: number;
  pinkStars: number;
  greenStars: number;
  blueStat: string | null;
  pinkType: string | null;
  greenId: number;
  whites: ReturnType<typeof readFactors>['whites'];
  whiteCount: number | null;
  rankScore: number | null;
  isBorrowed: boolean;
}

export interface AnalyzedSparksSummary {
  blueStat: string | null;
  blueStars: number;
  pinkType: string | null;
  pinkStars: number;
  greenStars: number;
  whiteCount: number;
  total3Star: number;
}

export interface AnalyzedPhaseSummary {
  phase: 'Junior' | 'Classic' | 'Senior' | 'Finals';
  turns: number;
  trainings: number;
  rests: number;
  races: number;
  recreations: number;
  rainbows: number;
  failures: number;
  avgStatGain: number;
}

export interface AnalyzedCardSummary {
  cardId: number;
  limitBreak: number;
  appearances: number;
  rainbows: number;
  bondAtTurn24: number | null;
  turnToOrange: number | null;
  attributedStatSum: number;
}

export interface CoachingInsight {
  tone: 'success' | 'info' | 'warning' | 'danger';
  category: string;
  title: string;
  detail: string;
}

export interface RunAnalysisReport {
  potentialLevel: number | undefined;
  runId: string;
  cardId: number;
  scenarioId: number;
  runMode: string;
  completedAt: string | null;
  playerLabel: string | null;
  turnCount: number;
  maxTurns: number;
  rankScore: number;
  parsePct: number;
  parseTier: ParseTierInfo;
  finalStats: [number, number, number, number, number];
  statCaps: [number, number, number, number, number];
  statSum: number;
  unspentSp: number;
  racesRun: number;
  fans: number;
  deck: DeckCardSlot[];
  placementCards: StatSupport[];
  turns: AnalyzedTurnRow[];
  phases: AnalyzedPhaseSummary[];
  cards: AnalyzedCardSummary[];
  races: AnalyzedRaceEntry[];
  actionCounts: RunActionCounts;
  luck: RunLuckSummary;
  learnedSkills: AnalyzedLearnedSkill[];
  allHints: AnalyzedHintEvent[];
  parents: AnalyzedParentSummary[];
  sparks: AnalyzedSparksSummary | null;
  totalRainbows: number;
  totalFailures: number;
  riskyClicks: number;
  wastedEnergyTurns: number;
  insights: CoachingInsight[];
  deltaVsP50Score: number | null;
  deltaVsP90Score: number | null;
  deltaVsP50StatSum: number | null;
  deltaVsP90StatSum: number | null;
}

function resolveTipSkillId(tip: Record<string, unknown>): number {
  const direct = num(tip.skill_id);
  if (direct > 0) return direct;
  const groupId = num(tip.group_id);
  if (groupId <= 0) return 0;
  if (groupId >= 100_000) return groupId;
  const rarity = num(tip.rarity);
  return rarity === 2 || groupId >= 90_000 ? groupId * 10 + 1 : groupId * 10 + 2;
}

function hintLevels(raw: unknown) {
  if (!Array.isArray(raw)) return null;

  const levels = new Map<number, number | null>();
  for (const item of raw) {
    const tip = asRec(item);
    if (!tip) continue;

    const id = resolveTipSkillId(tip);
    if (!Number.isSafeInteger(id) || id <= 0) continue;

    const level = tip.level;
    if (typeof level === 'number' && Number.isSafeInteger(level) && level > 0) {
      levels.set(id, Math.max(level, levels.get(id) ?? 0));
    } else if (!levels.has(id)) {
      levels.set(id, null);
    }
  }

  return levels;
}

export function hintLabel(hint: AnalyzedHintEvent) {
  if (hint.gain === null) return '';
  if (hint.gain === hint.level) return '+' + hint.gain;
  return '+' + hint.gain + ' (Lv' + hint.level + ')';
}

export function extractDeckWithLimitBreaks(
  rawDeck: unknown,
  summaryMetrics?: unknown,
  turnLog?: unknown
): DeckCardSlot[] {
  const deck = capturedDeck(rawDeck, summaryMetrics, turnLog);
  const recorded = parseDeckSlots(asRec(summaryMetrics)?.deck_limit_breaks);
  if (!recorded.length) return deck;

  // Match by card ID because the server can return a partial list in a different order.
  for (const slot of deck) {
    const match = recorded.find((card) => card.card_id === slot.card_id);
    if (!match || match.assumedLimitBreak) continue;

    slot.limit_break = match.limit_break;
    delete slot.assumedLimitBreak;
  }

  return deck;
}

function capturedDeck(rawDeck: unknown, summaryMetrics: unknown, turnLog: unknown) {
  const base = parseDeckSlots(rawDeck);
  const positioned: Array<{ pos: number; slot: DeckCardSlot }> = [];

  const collectSupportArray = (container: Record<string, unknown> | null): boolean => {
    if (!container) return false;
    const careerStatic = asRec(container.career_static);
    const staticChara = asRec(careerStatic?.chara_info);
    const home = asRec(container.home);
    const common = asRec(home?.single_mode_load_common) ?? home;
    const homeChara = asRec(common?.chara_info);
    const directChara = asRec(container.chara_info);
    const arr =
      (Array.isArray(staticChara?.support_card_array) && staticChara.support_card_array) ||
      (Array.isArray(homeChara?.support_card_array) && homeChara.support_card_array) ||
      (Array.isArray(directChara?.support_card_array) && directChara.support_card_array) ||
      null;
    if (!arr) return false;
    for (const item of arr) {
      const rec = asRec(item);
      if (!rec) continue;
      const slot = readDeckSlot(rec);
      if (slot) positioned.push({ pos: num(rec.position ?? rec.slot, 99), slot });
    }
    return positioned.length > 0;
  };

  if (!collectSupportArray(asRec(summaryMetrics))) {
    const rawTurns = extractRawTurnList(turnLog);
    for (const item of rawTurns) {
      const rec = asRec(item);
      const payload = asRec(rec?.payload) ?? rec;
      if (collectSupportArray(payload)) break;
    }
  }

  if (positioned.length === 0) return base;
  positioned.sort((a, b) => a.pos - b.pos);
  const hasCompletePositions =
    base.length === positioned.length &&
    positioned.every((card) => card.pos !== 99) &&
    base.every((card) => positioned.some(({ slot }) => slot.card_id === card.card_id));
  const ordered = !base.length || hasCompletePositions ? positioned.map((item) => item.slot) : base;

  return ordered.map((slot) => {
    const stored = base.find((item) => item.card_id === slot.card_id);
    const captured = positioned.find((item) => item.slot.card_id === slot.card_id)?.slot;
    if (!stored || !captured) return slot;

    const result = { ...stored, ...captured };
    if (captured.assumedLimitBreak && !stored.assumedLimitBreak)
      result.limit_break = stored.limit_break;
    if (!captured.assumedLimitBreak || !stored.assumedLimitBreak) delete result.assumedLimitBreak;
    return result;
  });
}

function phaseOfTurn(turn: number): 'Junior' | 'Classic' | 'Senior' | 'Finals' {
  if (turn <= 24) return 'Junior';
  if (turn <= 48) return 'Classic';
  if (turn <= 72) return 'Senior';
  return 'Finals';
}

function resolveTurnRaceName(
  goal: string | undefined,
  scenarioId: number,
  turn: number,
  explicitName: string | null
): string {
  if (explicitName) return explicitName;
  if (goal) return goal;
  if (turn <= 12) return 'Make Debut';
  if (turn >= 73) {
    if (scenarioId === 4) return `Climax Race ${Math.ceil((turn - 72) / 2)}`;
    if (turn <= 74) return 'Finale Qualifiers';
    if (turn <= 76) return 'Finale Semifinals';
    return 'Finale Finals';
  }
  return `Optional Race (T${turn})`;
}

export function asRec(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function num(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.trunc(val) : fallback;
}

function readDeckSlot(item: unknown): DeckCardSlot | null {
  const rec = asRec(item);
  const id = rec?.support_card_id ?? rec?.card_id ?? rec?.id ?? item;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return null;

  const lb = rec?.limit_break_count ?? rec?.limit_break ?? rec?.lb;
  const known = typeof lb === 'number' && Number.isInteger(lb) && lb >= 0 && lb <= 4;
  const slot: DeckCardSlot = { card_id: id, limit_break: known ? lb : 4 };
  if (!known) slot.assumedLimitBreak = true;
  const level = num(rec?.level ?? rec?.lv);
  const exp = num(rec?.exp, -1);
  if (level > 0 && level <= 50) slot.level = level;
  if (exp >= 0) slot.exp = exp;
  return slot;
}

function parseDeckSlots(rawDeck: unknown): DeckCardSlot[] {
  if (!Array.isArray(rawDeck)) return [];
  return rawDeck.flatMap((item) => readDeckSlot(item) ?? []);
}

function learnedSkillsFrom(value: unknown): AnalyzedLearnedSkill[] {
  if (!Array.isArray(value)) return [];

  const skills: AnalyzedLearnedSkill[] = [];
  for (const entry of value) {
    const skill = asRec(entry);
    const skillId = num(skill?.skill_id);
    if (skillId > 0) skills.push({ skillId, level: Math.max(1, num(skill?.level, 1)) });
  }

  return skills;
}

function parseFinalStats(raw: unknown): [number, number, number, number, number] {
  if (Array.isArray(raw)) {
    return [num(raw[0]), num(raw[1]), num(raw[2]), num(raw[3]), num(raw[4])];
  }
  const rec = asRec(raw);
  if (!rec) return [0, 0, 0, 0, 0];
  return [num(rec.speed), num(rec.stamina), num(rec.power), num(rec.guts), num(rec.wit ?? rec.wiz)];
}

export function extractRawTurnList(turnLog: unknown): unknown[] {
  if (Array.isArray(turnLog)) return turnLog;
  const rec = asRec(turnLog);
  if (!rec) return [];
  if (Array.isArray(rec.turns)) return rec.turns;
  const payload = asRec(rec.payload);
  if (payload && Array.isArray(payload.turns)) return payload.turns;
  return [];
}

export function analyzeTrainingRun(
  run: TrainingRunDetail,
  benchmark: ScenarioBenchmarks | null,
  cardTypeByCardId?: ReadonlyMap<number, number>,
  catalog?: TrainingCatalog
): RunAnalysisReport {
  const deck = extractDeckWithLimitBreaks(run.deck, run.summary_metrics, run.turn_log);
  const data = run.region === 'jp' ? catalog?.jp : catalog?.global;
  const specialty = (id: number) => data?.cards.get(id)?.facility ?? cardTypeByCardId?.get(id);
  const cardId = run.card_id ?? 0;
  const goals = catalog?.goals.get(cardId) ?? catalog?.goals.get(Math.floor(cardId / 100));
  const finalStats = parseFinalStats(run.final_stats);
  const baseCaps =
    run.region === 'global'
      ? scenarioCaps.find((scenario) => scenario.id === run.scenario_id)?.limits
      : undefined;
  const summaryRec = asRec(run.summary_metrics) ?? {};
  const rawTurns = extractRawTurnList(run.turn_log);

  interface RawParsedTurn {
    gainRecord: GainRecord;
    scenario: ScenarioSnapshot | null;
    recorded: RecordedFields;
    turn: number;
    stats: [number, number, number, number, number];
    statCaps: [number, number, number, number, number] | null;
    sp: number;
    energy: number;
    maxEnergy: number;
    mood: number;
    fans: number;
    totalRaces: number | null;
    wins: number | null;
    outcome: boolean | null;
    conditions: number[];
    evalVal: number | null;
    explicitAction: string | null;
    raceName: string | null;
    bonds: Map<number, number>;
    facilities: Array<{
      facility: number;
      gains: [number, number, number, number, number];
      spGain: number;
      energyDelta: number | null;
      failRate: number | null;
      partnersRecorded: boolean;
      partners: number[];
      level?: number;
      hintsRecorded: boolean;
      hintPartners: Set<number>;
    }>;
    tips: ReadonlyMap<number, number | null> | null;
    learnedSkills: AnalyzedLearnedSkill[];
  }

  const parsed: RawParsedTurn[] = [];
  for (const item of rawTurns) {
    const rec = asRec(item);
    if (!rec) continue;
    const payload = asRec(rec.payload) ?? rec;
    const home = asRec(payload.home);
    if (home) {
      const common = asRec(home.single_mode_load_common) ?? home;
      const chara = asRec(common.chara_info);
      if (!chara) continue;
      const turn = num(chara.turn ?? rec.turn, -1);
      if (turn < 1) continue;
      const bonds = new Map<number, number>();
      if (Array.isArray(chara.evaluation_info_array)) {
        for (const ev of chara.evaluation_info_array) {
          const er = asRec(ev);
          if (er) {
            const targetId = num(er.target_id ?? er.training_partner_id);
            if (targetId > 0 && Number.isFinite(er.evaluation))
              bonds.set(targetId, num(er.evaluation));
          }
        }
      }
      const conditions = Array.isArray(chara.chara_effect_id_array)
        ? chara.chara_effect_id_array.map((v) => num(v)).filter((v) => v > 0)
        : [];
      const tips = hintLevels(chara.skill_tips_array);
      const learnedSkills = learnedSkillsFrom(chara.skill_array);
      const maxSpd = num(chara.max_speed);
      const maxSta = num(chara.max_stamina);
      const maxPow = num(chara.max_power);
      const maxGut = num(chara.max_guts);
      const maxWit = num(chara.max_wiz ?? chara.max_wit);
      const statCaps: [number, number, number, number, number] | null =
        maxSpd > 0 || maxSta > 0 || maxPow > 0 || maxGut > 0 || maxWit > 0
          ? [maxSpd, maxSta, maxPow, maxGut, maxWit]
          : null;
      const facMap = new Map<number, RawParsedTurn['facilities'][number]>();
      const homeInfo = asRec(home.home_info) ?? asRec(common.home_info);
      if (homeInfo && Array.isArray(homeInfo.command_info_array)) {
        for (const cmd of homeInfo.command_info_array) {
          const cr = asRec(cmd);
          if (!cr) continue;
          const fac = facilityCommands[num(cr.command_id)];
          if (fac === undefined) continue;
          const gains: [number, number, number, number, number] = [0, 0, 0, 0, 0];
          let spGain = 0;
          let energyDelta: number | null = null;
          if (Array.isArray(cr.params_inc_dec_info_array)) {
            for (const p of cr.params_inc_dec_info_array) {
              const pr = asRec(p);
              if (!pr) continue;
              const tt = num(pr.target_type);
              const val = num(pr.value);
              if (tt >= 1 && tt <= 5) {
                const idx = tt - 1;
                gains[idx] = (gains[idx] ?? 0) + val;
              } else if (tt === 30) {
                spGain += val;
              } else if (tt === 10) {
                energyDelta = (energyDelta ?? 0) + val;
              }
            }
          }
          const partners = Array.isArray(cr.training_partner_array)
            ? cr.training_partner_array.map((v) => num(v)).filter((v) => v > 0)
            : [];
          const hintPartners = new Set<number>(
            Array.isArray(cr.tips_event_partner_array)
              ? cr.tips_event_partner_array.map((v) => num(v)).filter((v) => v > 0)
              : []
          );
          facMap.set(fac, {
            facility: fac,
            gains,
            spGain,
            energyDelta,
            failRate: typeof cr.failure_rate === 'number' ? Math.trunc(cr.failure_rate) : null,
            partnersRecorded: Array.isArray(cr.training_partner_array),
            hintsRecorded: Array.isArray(cr.tips_event_partner_array),
            partners,
            hintPartners
          });
        }
      }
      for (const dsKey of scenarioDatasets) {
        const ds = asRec(home[dsKey]) ?? asRec(common[dsKey]) ?? asRec(payload[dsKey]);
        if (!ds || !Array.isArray(ds.command_info_array)) continue;
        for (const cmd of ds.command_info_array) {
          const cr = asRec(cmd);
          if (!cr) continue;
          const fac = facilityCommands[num(cr.command_id)];
          if (fac === undefined) continue;
          let entry = facMap.get(fac);
          if (!entry) {
            entry = {
              facility: fac,
              gains: [0, 0, 0, 0, 0],
              spGain: 0,
              energyDelta: null,
              failRate: typeof cr.failure_rate === 'number' ? Math.trunc(cr.failure_rate) : null,
              partnersRecorded: Array.isArray(cr.training_partner_array),
              hintsRecorded: Array.isArray(cr.tips_event_partner_array),
              partners: Array.isArray(cr.training_partner_array)
                ? cr.training_partner_array.map((v) => num(v)).filter((v) => v > 0)
                : [],
              hintPartners: new Set<number>()
            };
            facMap.set(fac, entry);
          }
          if (Array.isArray(cr.params_inc_dec_info_array)) {
            for (const p of cr.params_inc_dec_info_array) {
              const pr = asRec(p);
              if (!pr) continue;
              const tt = num(pr.target_type);
              const val = num(pr.value);
              if (tt >= 1 && tt <= 5) {
                const idx = tt - 1;
                entry.gains[idx] = (entry.gains[idx] ?? 0) + val;
              } else if (tt === 30) {
                entry.spGain += val;
              } else if (tt === 10) {
                entry.energyDelta = (entry.energyDelta ?? 0) + val;
              }
            }
          }
          if (Array.isArray(cr.tips_event_partner_array)) {
            for (const hp of cr.tips_event_partner_array) {
              const id = num(hp);
              if (id > 0) entry.hintPartners.add(id);
            }
          }
        }
      }
      const facilities = [...facMap.values()];
      const raceName =
        typeof payload.race_name === 'string' && payload.race_name.trim()
          ? payload.race_name.trim()
          : null;
      parsed.push({
        turn,
        gainRecord: readGainRecord(rec, payload),
        scenario: readScenario(run.scenario_id, facilities, home, common, payload),
        recorded: {
          stats: [
            chara.speed,
            chara.stamina,
            chara.power,
            chara.guts,
            chara.wiz ?? chara.wit
          ].every(Number.isFinite),
          sp: Number.isFinite(chara.skill_point),
          energy: Number.isFinite(chara.vital),
          mood: Number.isFinite(chara.motivation),
          fans: Number.isFinite(chara.fans),
          skills: Array.isArray(chara.skill_array),
          hints: tips !== null,
          conditions: Array.isArray(chara.chara_effect_id_array)
        },
        stats: [
          num(chara.speed),
          num(chara.stamina),
          num(chara.power),
          num(chara.guts),
          num(chara.wiz ?? chara.wit)
        ],
        statCaps,
        sp: num(chara.skill_point),
        energy: num(chara.vital),
        maxEnergy: Math.max(100, num(chara.max_vital, 100)),
        mood: num(chara.motivation, 3),
        fans: num(chara.fans),
        wins: typeof chara.win_count === 'number' ? chara.win_count : null,
        outcome: typeof payload.training_failed === 'boolean' ? payload.training_failed : null,
        totalRaces: typeof chara.total_races === 'number' ? Math.trunc(chara.total_races) : null,
        conditions,
        evalVal:
          typeof chara.evaluation_value === 'number' ? Math.trunc(chara.evaluation_value) : null,
        explicitAction: typeof payload.action === 'string' ? payload.action : null,
        raceName,
        bonds,
        facilities,
        tips,
        learnedSkills
      });
    } else {
      const turn = num(payload.turn ?? rec.turn, -1);
      if (turn < 1) continue;
      const stats = Array.isArray(payload.stats)
        ? parseFinalStats(payload.stats)
        : parseFinalStats(payload);
      const bonds = new Map<number, number>();
      if (Array.isArray(payload.evaluations)) {
        for (const ev of payload.evaluations) {
          const er = asRec(ev);
          if (er && Number.isFinite(er.bond)) bonds.set(num(er.chara_id), num(er.bond));
        }
      }
      const facilities: RawParsedTurn['facilities'] = [];
      if (Array.isArray(payload.facilities)) {
        for (const f of payload.facilities) {
          const fr = asRec(f);
          if (!fr) continue;
          const fac = num(fr.facility, -1);
          if (fac < 0 || fac > 4) continue;
          const gains = parseFinalStats(fr.gains);
          const partners = Array.isArray(fr.partners)
            ? fr.partners.map((p) => num(asRec(p)?.chara_id)).filter((v) => v > 0)
            : [];
          if (Array.isArray(fr.partners))
            for (const p of fr.partners) {
              const partner = asRec(p);
              if (
                partner &&
                typeof partner.bond === 'number' &&
                typeof partner.chara_id === 'number' &&
                !bonds.has(partner.chara_id)
              )
                bonds.set(partner.chara_id, partner.bond);
            }
          facilities.push({
            facility: fac,
            level: typeof fr.level === 'number' ? fr.level : undefined,
            gains,
            spGain: num(fr.sp_gain ?? fr.skill_points),
            energyDelta: typeof fr.energy_delta === 'number' ? Math.trunc(fr.energy_delta) : null,
            failRate: typeof fr.fail_rate === 'number' ? Math.trunc(fr.fail_rate) : null,
            partnersRecorded: Array.isArray(fr.partners),
            hintsRecorded: false,
            partners,
            hintPartners: new Set<number>()
          });
        }
      }
      const conditions = Array.isArray(payload.conditions)
        ? payload.conditions.map((v) => num(v)).filter((v) => v > 0)
        : [];
      const raceName =
        typeof payload.race_name === 'string' && payload.race_name.trim()
          ? payload.race_name.trim()
          : null;
      const rawStats = Array.isArray(payload.stats)
        ? payload.stats
        : [payload.speed, payload.stamina, payload.power, payload.guts, payload.wit ?? payload.wiz];
      parsed.push({
        turn,
        gainRecord: readGainRecord(rec, payload),
        scenario: readScenario(run.scenario_id, facilities, payload),
        recorded: {
          stats: rawStats.length >= 5 && rawStats.slice(0, 5).every(Number.isFinite),
          sp: Number.isFinite(payload.skill_points),
          energy: Number.isFinite(payload.energy),
          mood: Number.isFinite(payload.mood),
          fans: Number.isFinite(payload.fans),
          skills: Array.isArray(payload.skills),
          hints: Array.isArray(payload.skill_tips_array),
          conditions: Array.isArray(payload.conditions)
        },
        stats,
        statCaps:
          Array.isArray(payload.stat_caps) && payload.stat_caps.length === 5
            ? parseFinalStats(payload.stat_caps)
            : null,
        sp: num(payload.skill_points),
        energy: num(payload.energy, 80),
        maxEnergy: Math.max(100, num(payload.max_energy, 100)),
        mood: num(payload.mood, 3),
        fans: num(payload.fans),
        wins: typeof payload.win_count === 'number' ? payload.win_count : null,
        outcome: typeof payload.training_failed === 'boolean' ? payload.training_failed : null,
        totalRaces:
          typeof payload.total_races === 'number' ? Math.trunc(payload.total_races) : null,
        conditions,
        evalVal:
          typeof payload.evaluation_value === 'number'
            ? Math.trunc(payload.evaluation_value)
            : null,
        explicitAction: typeof payload.action === 'string' ? payload.action : null,
        raceName,
        bonds,
        facilities,
        tips: hintLevels(payload.skill_tips_array),
        learnedSkills: learnedSkillsFrom(payload.skills)
      });
    }
  }

  // A reconnect can send the same turn again. Use its last snapshot.
  const snapshots = new Map(parsed.map((row) => [row.turn, row]));
  parsed.length = 0;
  for (const row of snapshots.values()) if (Number.isSafeInteger(row.turn)) parsed.push(row);
  parsed.sort((a, b) => a.turn - b.turn);

  const cardTracker: AnalyzedCardSummary[] = deck.map((slot) => ({
    cardId: slot.card_id,
    limitBreak: slot.limit_break,
    appearances: 0,
    rainbows: 0,
    bondAtTurn24: null,
    turnToOrange: null,
    attributedStatSum: 0
  }));

  const phaseAcc: Record<
    'Junior' | 'Classic' | 'Senior' | 'Finals',
    {
      turns: number;
      trainings: number;
      rests: number;
      races: number;
      recreations: number;
      rainbows: number;
      failures: number;
      statGainSum: number;
    }
  > = {
    Junior: {
      turns: 0,
      trainings: 0,
      rests: 0,
      races: 0,
      recreations: 0,
      rainbows: 0,
      failures: 0,
      statGainSum: 0
    },
    Classic: {
      turns: 0,
      trainings: 0,
      rests: 0,
      races: 0,
      recreations: 0,
      rainbows: 0,
      failures: 0,
      statGainSum: 0
    },
    Senior: {
      turns: 0,
      trainings: 0,
      rests: 0,
      races: 0,
      recreations: 0,
      rainbows: 0,
      failures: 0,
      statGainSum: 0
    },
    Finals: {
      turns: 0,
      trainings: 0,
      rests: 0,
      races: 0,
      recreations: 0,
      rainbows: 0,
      failures: 0,
      statGainSum: 0
    }
  };

  let totalRainbows = 0;
  let totalFailures = 0;
  let riskyClicks = 0;
  let riskyClicksSurvived = 0;
  let wastedEnergyTurns = 0;
  const actionCounts: RunActionCounts = {
    speed: 0,
    stamina: 0,
    power: 0,
    guts: 0,
    wit: 0,
    race: 0,
    rest: 0,
    recreation: 0,
    infirmary: 0,
    rainbow: 0,
    failed: 0
  };
  const races: AnalyzedRaceEntry[] = [];
  const allHints: AnalyzedHintEvent[] = [];
  let latestStatCaps: [number, number, number, number, number] | null = null;
  let latestLearnedSkills: AnalyzedLearnedSkill[] = [];
  const turns: AnalyzedTurnRow[] = [];

  const summaryRacesRun = num(summaryRec.races_run ?? summaryRec.total_races);
  const summaryFans = num(summaryRec.fans ?? summaryRec.fan_count);

  for (let i = 0; i < parsed.length; i += 1) {
    const cur = parsed[i]!;
    const previous = parsed[i - 1];
    const prev = previous?.turn === cur.turn - 1 ? previous : null;
    const following = parsed[i + 1];
    const next = following?.turn === cur.turn + 1 ? following : null;
    const canMeasureStats = next && cur.recorded.stats && next.recorded.stats;
    const finalTurn =
      !following && run.status === 'completed' && cur.turn >= (run.last_turn ?? run.turn_count);

    if (cur.statCaps) latestStatCaps = cur.statCaps;
    if (cur.learnedSkills.length > 0) latestLearnedSkills = cur.learnedSkills;

    let orangeBonds = 0;
    for (let s = 0; s < deck.length; s += 1) {
      const slot = deck[s]!;
      const bond = cur.bonds.get(s + 1) ?? cur.bonds.get(slot.card_id) ?? 0;
      if (bond >= 80) {
        orangeBonds += 1;
        if (cardTracker[s]!.turnToOrange === null) cardTracker[s]!.turnToOrange = cur.turn;
      }
      if (cur.turn <= 24) cardTracker[s]!.bondAtTurn24 = bond;
    }

    const seenTurnSlots = new Set<number>();
    for (const f of cur.facilities) {
      for (const p of f.partners) {
        const slotIdx = p >= 1 && p <= 6 ? p - 1 : deck.findIndex((d) => d.card_id === p);
        if (slotIdx >= 0 && slotIdx < cardTracker.length && !seenTurnSlots.has(slotIdx)) {
          seenTurnSlots.add(slotIdx);
          cardTracker[slotIdx]!.appearances += 1;
        }
      }
    }

    const deltas: [number, number, number, number, number] = prev
      ? [
          cur.stats[0] - prev.stats[0],
          cur.stats[1] - prev.stats[1],
          cur.stats[2] - prev.stats[2],
          cur.stats[3] - prev.stats[3],
          cur.stats[4] - prev.stats[4]
        ]
      : [0, 0, 0, 0, 0];

    let action: AnalyzedTurnRow['action'] = 'unknown';
    let facility: number | null = null;
    let failRate: number | null = null;
    let failed = false;
    let isRainbow = false;

    const attributeTrainingFacility = (bestFac: number, posGain: number): void => {
      const chosen = cur.facilities.find((f) => f.facility === bestFac);
      if (!chosen) return;
      if (failRate === null) failRate = chosen.failRate;
      const matchedSlots: number[] = [];
      const seenSlots = new Set<number>();
      for (const p of chosen.partners) {
        const slotIdx = p >= 1 && p <= 6 ? p - 1 : deck.findIndex((d) => d.card_id === p);
        if (slotIdx >= 0 && slotIdx < deck.length && !seenSlots.has(slotIdx)) {
          seenSlots.add(slotIdx);
          matchedSlots.push(slotIdx);
          const id = deck[slotIdx]?.card_id;
          if (id == null) continue;

          const bond = cur.bonds.get(slotIdx + 1) ?? cur.bonds.get(id) ?? 0;
          if (friendship(cur, { id, bond, specialty: specialty(id), facility: bestFac })) {
            isRainbow = true;
            cardTracker[slotIdx]!.rainbows += 1;
          }
        }
      }
      if (matchedSlots.length > 0 && posGain > 0) {
        const share = posGain / matchedSlots.length;
        for (const slotIdx of matchedSlots) {
          cardTracker[slotIdx]!.attributedStatSum += Math.round(share);
        }
      }
    };

    if (cur.explicitAction) {
      const a = cur.explicitAction.toLowerCase();
      if (a === 'speed' || a === 'spd') {
        action = 'training';
        facility = 0;
      } else if (a === 'stamina' || a === 'sta') {
        action = 'training';
        facility = 1;
      } else if (a === 'power' || a === 'pow') {
        action = 'training';
        facility = 2;
      } else if (a === 'guts' || a === 'gut') {
        action = 'training';
        facility = 3;
      } else if (a === 'wit' || a === 'wiz' || a === 'wisdom') {
        action = 'training';
        facility = 4;
      } else if (a === 'rest' || a === 'race' || a === 'recreation' || a === 'infirmary') {
        action = a;
      } else if (a === 'outing') {
        action = 'recreation';
      }

      if (action === 'training' && facility !== null) {
        const nd: [number, number, number, number, number] = canMeasureStats
          ? [
              next.stats[0] - cur.stats[0],
              next.stats[1] - cur.stats[1],
              next.stats[2] - cur.stats[2],
              next.stats[3] - cur.stats[3],
              next.stats[4] - cur.stats[4]
            ]
          : [0, 0, 0, 0, 0];
        const posSum = nd.reduce((acc, v) => acc + Math.max(0, v), 0);
        const negSum = nd.reduce((acc, v) => acc + Math.max(0, -v), 0);
        const chosen = cur.facilities.find((f) => f.facility === facility);
        failRate = chosen?.failRate ?? null;
        if (cur.outcome ?? (canMeasureStats && negSum >= 5 && posSum === 0)) {
          failed = true;
        } else {
          attributeTrainingFacility(facility, posSum);
        }
      }
    } else if (canMeasureStats) {
      const nd: [number, number, number, number, number] = [
        next.stats[0] - cur.stats[0],
        next.stats[1] - cur.stats[1],
        next.stats[2] - cur.stats[2],
        next.stats[3] - cur.stats[3],
        next.stats[4] - cur.stats[4]
      ];
      const posSum = nd.reduce((acc, v) => acc + Math.max(0, v), 0);
      const negSum = nd.reduce((acc, v) => acc + Math.max(0, -v), 0);
      const curedBadCondition = cur.conditions.some(
        (c) => c >= 1 && c <= 7 && !next.conditions.includes(c)
      );

      if (
        (cur.totalRaces !== null && next.totalRaces !== null && next.totalRaces > cur.totalRaces) ||
        next.fans > cur.fans + 100
      ) {
        action = 'race';
      } else if (
        curedBadCondition &&
        posSum === 0 &&
        negSum === 0 &&
        next.energy - cur.energy <= 25
      ) {
        action = 'infirmary';
      } else if (negSum >= 5 && posSum === 0) {
        action = 'training';
        failed = true;
        // A loss alone cannot identify the chosen facility or its failure odds.
      } else if (posSum > 0) {
        action = 'training';
        let bestFac = 0;
        let bestDist = Infinity;
        for (const f of cur.facilities) {
          const dist =
            Math.abs(nd[0] - f.gains[0]) +
            Math.abs(nd[1] - f.gains[1]) +
            Math.abs(nd[2] - f.gains[2]) +
            Math.abs(nd[3] - f.gains[3]) +
            Math.abs(nd[4] - f.gains[4]);
          if (dist < bestDist) {
            bestDist = dist;
            bestFac = f.facility;
            failRate = f.failRate;
          }
        }
        if (cur.facilities.length === 0) {
          bestFac = nd.indexOf(Math.max(...nd));
        }
        facility = bestFac;
        attributeTrainingFacility(bestFac, posSum);
      } else if (
        cur.recorded.energy &&
        next.recorded.energy &&
        next.energy - cur.energy >= 20 &&
        next.mood === cur.mood
      ) {
        action = 'rest';
      } else if (next.mood > cur.mood) {
        action = 'recreation';
      }
    } else if (finalTurn && cur.recorded.stats) {
      const finalDeltas: [number, number, number, number, number] = [
        finalStats[0] - cur.stats[0],
        finalStats[1] - cur.stats[1],
        finalStats[2] - cur.stats[2],
        finalStats[3] - cur.stats[3],
        finalStats[4] - cur.stats[4]
      ];
      const finalPosSum = finalDeltas.reduce((acc, v) => acc + Math.max(0, v), 0);
      if (
        (cur.totalRaces !== null && summaryRacesRun > cur.totalRaces) ||
        summaryFans > cur.fans + 100 ||
        (cur.turn >= 73 && summaryRacesRun > races.length)
      ) {
        action = 'race';
      } else if (finalPosSum > 0) {
        action = 'training';
        let bestFac = 0;
        let bestDist = Infinity;
        for (const f of cur.facilities) {
          const dist =
            Math.abs(finalDeltas[0] - f.gains[0]) +
            Math.abs(finalDeltas[1] - f.gains[1]) +
            Math.abs(finalDeltas[2] - f.gains[2]) +
            Math.abs(finalDeltas[3] - f.gains[3]) +
            Math.abs(finalDeltas[4] - f.gains[4]);
          if (dist < bestDist) {
            bestDist = dist;
            bestFac = f.facility;
            failRate = f.failRate;
          }
        }
        if (cur.facilities.length === 0) {
          bestFac = finalDeltas.indexOf(Math.max(...finalDeltas));
        }
        facility = bestFac;
        attributeTrainingFacility(bestFac, finalPosSum);
      }
    }

    if (action === 'rest' && cur.energy >= cur.maxEnergy - 15) wastedEnergyTurns += 1;
    if (action === 'training' && failRate !== null && failRate >= 20 && failRate <= 100) {
      riskyClicks += 1;
      if (!failed && (canMeasureStats || cur.outcome === false)) riskyClicksSurvived++;
    }
    if (failed) {
      totalFailures += 1;
      actionCounts.failed += 1;
    }
    if (isRainbow) {
      totalRainbows += 1;
      actionCounts.rainbow += 1;
    }

    if (action === 'training') {
      if (facility === 0) actionCounts.speed += 1;
      else if (facility === 1) actionCounts.stamina += 1;
      else if (facility === 2) actionCounts.power += 1;
      else if (facility === 3) actionCounts.guts += 1;
      else if (facility === 4) actionCounts.wit += 1;
    } else if (action === 'race') {
      actionCounts.race += 1;
    } else if (action === 'rest') {
      actionCounts.rest += 1;
    } else if (action === 'recreation') {
      actionCounts.recreation += 1;
    } else if (action === 'infirmary') {
      actionCounts.infirmary += 1;
    }

    const phase = phaseOfTurn(cur.turn);
    const cal =
      cur.turn <= 72
        ? formatTurnCalendarLabel(cur.turn)
        : { year: 'Senior' as const, label: `Finals ${cur.turn - 72}`, isSummerCamp: false };
    const calendarLabel = cur.turn <= 72 ? `${cal.year} ${cal.label}` : cal.label;

    const pa = phaseAcc[phase];
    pa.turns += 1;
    if (action === 'training') pa.trainings += 1;
    else if (action === 'rest') pa.rests += 1;
    else if (action === 'race') pa.races += 1;
    else if (action === 'recreation') pa.recreations += 1;
    if (isRainbow) pa.rainbows += 1;
    if (failed) pa.failures += 1;
    const totalStatGain = deltas.reduce((a, v) => a + Math.max(0, v), 0);
    pa.statGainSum += totalStatGain;

    const hintsGained: AnalyzedHintEvent[] = [];
    if (cur.tips && next?.tips) {
      for (const [skillId, level] of next.tips) {
        const previous = cur.tips.get(skillId);
        if (previous !== undefined && (level === null || previous === null || level <= previous))
          continue;

        const gain = level === null ? null : level - (previous ?? 0);
        const event = { turn: cur.turn, calendarLabel, skillId, gain, level };
        hintsGained.push(event);
        allHints.push(event);
      }
    }

    const spDelta = prev ? cur.sp - prev.sp : 0;
    const energyDelta = prev ? cur.energy - prev.energy : 0;
    const fanDelta = prev ? Math.max(0, cur.fans - prev.fans) : 0;

    if (action === 'race') {
      const raceFans = next?.fans ?? (finalTurn ? summaryFans : cur.fans);
      const nextFanGain = Math.max(0, raceFans - cur.fans);
      const nextTotalFans = cur.fans + nextFanGain;
      let afterRace = finalTurn ? finalStats : null;
      if (canMeasureStats) afterRace = next.stats;

      const nextStatGain =
        afterRace?.reduce(
          (sum, value, index) => sum + Math.max(0, value - (cur.stats[index] ?? 0)),
          0
        ) ?? 0;

      races.push({
        turn: cur.turn,
        calendarLabel,
        phase,
        raceName: resolveTurnRaceName(
          goals?.get(cur.turn),
          run.scenario_id,
          cur.turn,
          cur.raceName
        ),
        fanGain: nextFanGain,
        totalFans: nextTotalFans,
        statGain: nextStatGain
      });
    }

    const offeredFacilities: AnalyzedOfferedFacility[] = [...cur.facilities]
      .sort((a, b) => a.facility - b.facility)
      .map((facEntry) => {
        let facRainbow = false;
        const offeredPartners: AnalyzedOfferedPartner[] = facEntry.partners.map((p) => {
          const slotIdx = p >= 1 && p <= 6 ? p - 1 : deck.findIndex((d) => d.card_id === p);
          const resolvedSlot = slotIdx >= 0 && slotIdx < deck.length ? slotIdx : null;
          const cardId = resolvedSlot !== null ? deck[resolvedSlot]!.card_id : null;
          const bond =
            cur.bonds.get(p) ??
            (resolvedSlot !== null ? cur.bonds.get(resolvedSlot + 1) : undefined) ??
            (cardId !== null ? cur.bonds.get(cardId) : undefined) ??
            0;
          const cType = cardId !== null ? specialty(cardId) : undefined;
          const partnerRainbow =
            cardId !== null &&
            friendship(cur, { id: cardId, bond, specialty: cType, facility: facEntry.facility });
          if (partnerRainbow) facRainbow = true;
          return {
            slotIdx: resolvedSlot,
            targetId: p,
            cardId,
            bond,
            isRainbow: partnerRainbow,
            hasHint:
              facEntry.hintPartners.has(p) ||
              (cardId !== null && cur.scenario?.tree?.active === 'blue')
          };
        });
        return {
          facility: facEntry.facility,
          level: facEntry.level ?? null,
          gains: facEntry.gains,
          spGain: facEntry.spGain,
          energyDelta: facEntry.energyDelta,
          failRate: facEntry.failRate,
          partnersRecorded: facEntry.partnersRecorded,
          hintsRecorded: facEntry.hintsRecorded,
          partners: offeredPartners,
          isChosen: action === 'training' && facility === facEntry.facility,
          isRainbow: facRainbow
        };
      });

    const statSum = cur.stats[0] + cur.stats[1] + cur.stats[2] + cur.stats[3] + cur.stats[4];
    const scoreEst =
      cur.evalVal && cur.evalVal > 0 ? cur.evalVal : computeBaseStatRating(cur.stats);

    turns.push({
      gainRecord: cur.gainRecord,
      scenario: cur.scenario,
      recorded: cur.recorded,
      learned: cur.learnedSkills,
      conditions: cur.conditions,
      bonds: cur.bonds,
      statCaps: cur.statCaps,
      evaluation: cur.evalVal,
      races: cur.totalRaces,
      wins: cur.wins,
      outcome: cur.outcome,
      inferred: !cur.explicitAction && action !== 'unknown',
      turn: cur.turn,
      phase,
      calendarLabel,
      isSummerCamp: cal.isSummerCamp,
      stats: cur.stats,
      deltas,
      totalStatGain,
      statSum,
      scoreEst,
      skillPoints: cur.sp,
      spDelta,
      energy: cur.energy,
      maxEnergy: cur.maxEnergy,
      energyDelta,
      mood: cur.mood,
      fans: cur.fans,
      fanDelta,
      orangeBonds,
      action,
      facility,
      isRainbow,
      failRate,
      failed,
      hintsGained,
      offeredFacilities,
      raceName: cur.raceName
    });
  }

  const resolvedFinalStats: [number, number, number, number, number] =
    finalStats.some((v) => v > 0) || turns.length === 0
      ? finalStats
      : turns[turns.length - 1]!.stats;
  function statLimit(index: number) {
    const recorded = latestStatCaps?.[index];
    if (recorded != null && recorded > 0) return recorded;
    const value = resolvedFinalStats[index] ?? 0;
    return Math.max(baseCaps?.[index] ?? 1200, value);
  }
  const statCaps: [number, number, number, number, number] = [
    statLimit(0),
    statLimit(1),
    statLimit(2),
    statLimit(3),
    statLimit(4)
  ];
  const statSum =
    resolvedFinalStats[0] +
    resolvedFinalStats[1] +
    resolvedFinalStats[2] +
    resolvedFinalStats[3] +
    resolvedFinalStats[4];
  const rankScore = run.rank_score ?? computeBaseStatRating(resolvedFinalStats);
  const parsePct = benchmark ? interpolatePercentile(rankScore, benchmark.score_percentiles) : 50;
  const parseTier = getParseTier(parsePct);
  const unspentSp = num(
    summaryRec.unspent_sp ?? summaryRec.skill_points,
    turns.at(-1)?.skillPoints ?? 0
  );
  const racesRun =
    num(summaryRec.races_run ?? summaryRec.total_races) ||
    Object.values(phaseAcc).reduce((sum, p) => sum + p.races, 0);
  const fans =
    num(summaryRec.fans ?? summaryRec.fan_count) ||
    (turns.length > 0 ? turns[turns.length - 1]!.fans : 0);
  const turnCount = turns.length > 0 ? turns[turns.length - 1]!.turn : run.turn_count || 0;
  const maxTurns = Math.max(72, turnCount > 72 ? 78 : 72);

  const trainingTurns =
    actionCounts.speed +
    actionCounts.stamina +
    actionCounts.power +
    actionCounts.guts +
    actionCounts.wit;
  const rainbowRatePct =
    trainingTurns > 0 ? Math.round((totalRainbows / trainingTurns) * 1000) / 10 : 0;
  const orangeTurns = cardTracker
    .map((c) => c.turnToOrange)
    .filter((t): t is number => t !== null)
    .sort((a, b) => a - b);
  const medianOrangeTurn =
    orangeTurns.length > 0 ? orangeTurns[Math.floor(orangeTurns.length / 2)]! : null;

  const luckScore =
    typeof run.luck_score === 'number' && Number.isFinite(run.luck_score) ? run.luck_score : null;
  const roundedParse = Math.max(1, Math.min(99, Math.round(parsePct)));
  const luck: RunLuckSummary = {
    verdict: 'Rating percentile',
    parseHeadline: `Better than ${roundedParse}% of runs`,
    rainbowRatePct,
    trainingTurns,
    medianOrangeTurn,
    riskyClicksSurvived,
    luckScore
  };

  const rawParents = Array.isArray(run.parents) ? run.parents : [];
  const parents: AnalyzedParentSummary[] = rawParents
    .map((item) => {
      const rec = asRec(item);
      if (!rec) return null;
      const cid = num(rec.card_id);
      if (cid <= 0) return null;
      const factors = readFactors(rec.factor_id_array ?? rec.factor_info_array);
      const whiteCount = factors.found && factors.complete ? factors.whiteCount : null;
      const rawRank = rec.rank_score ?? rec.rank;
      return {
        cardId: cid,
        potentialLevel: readTraineeLevel(rec.talent_level),
        positionId: typeof rec.position_id === 'number' ? rec.position_id : null,
        blueStat: factors.blueStat,
        pinkType: factors.pinkType,
        greenId: factors.greenId,
        whites: factors.whites,
        blueStars: num(rec.blue_stars, factors.blueStars),
        pinkStars: num(rec.pink_stars, factors.pinkStars),
        greenStars: num(rec.green_stars, factors.greenStars),
        whiteCount:
          typeof rec.white_count === 'number' &&
          Number.isSafeInteger(rec.white_count) &&
          rec.white_count >= 0
            ? rec.white_count
            : whiteCount,
        rankScore: typeof rawRank === 'number' ? Math.trunc(rawRank) : null,
        isBorrowed: Boolean(rec.is_borrowed)
      };
    })
    .filter((entry): entry is AnalyzedParentSummary => entry !== null);

  const sparksRec = asRec(run.sparks);
  const sparksFallback = sparksRec ? readFactors(sparksRec.factors) : null;
  const hasExplicitSparks =
    sparksRec !== null &&
    (typeof sparksRec.blue_stat === 'string' ||
      sparksRec.blue_stars !== undefined ||
      typeof sparksRec.pink_type === 'string' ||
      sparksRec.pink_stars !== undefined ||
      sparksRec.green_stars !== undefined ||
      sparksRec.white_count !== undefined ||
      sparksRec.total_3star_count !== undefined);
  const sparks: AnalyzedSparksSummary | null =
    sparksRec && (hasExplicitSparks || sparksFallback?.found)
      ? {
          blueStat:
            typeof sparksRec.blue_stat === 'string'
              ? sparksRec.blue_stat
              : (sparksFallback?.blueStat ?? null),
          blueStars:
            sparksRec.blue_stars !== undefined
              ? num(sparksRec.blue_stars)
              : (sparksFallback?.blueStars ?? 0),
          pinkType:
            typeof sparksRec.pink_type === 'string'
              ? sparksRec.pink_type
              : (sparksFallback?.pinkType ?? null),
          pinkStars:
            sparksRec.pink_stars !== undefined
              ? num(sparksRec.pink_stars)
              : (sparksFallback?.pinkStars ?? 0),
          greenStars:
            sparksRec.green_stars !== undefined
              ? num(sparksRec.green_stars)
              : (sparksFallback?.greenStars ?? 0),
          whiteCount:
            sparksRec.white_count !== undefined
              ? num(sparksRec.white_count)
              : (sparksFallback?.whiteCount ?? 0),
          total3Star:
            sparksRec.total_3star_count !== undefined
              ? num(sparksRec.total_3star_count)
              : (sparksFallback?.total3Star ?? 0)
        }
      : null;

  const phases: AnalyzedPhaseSummary[] = (['Junior', 'Classic', 'Senior', 'Finals'] as const).map(
    (phase) => {
      const p = phaseAcc[phase];
      return {
        phase,
        turns: p.turns,
        trainings: p.trainings,
        rests: p.rests,
        races: p.races,
        recreations: p.recreations,
        rainbows: p.rainbows,
        failures: p.failures,
        avgStatGain: p.turns > 0 ? Math.round((p.statGainSum / p.turns) * 10) / 10 : 0
      };
    }
  );

  // Build XIVAnalysis / WoWAnalyzer-style coaching insights
  const insights: CoachingInsight[] = [];
  if (benchmark) {
    const scoreDiffP50 = Math.round(rankScore - benchmark.score_percentiles.p50);
    const scoreDiffP90 = Math.round(rankScore - benchmark.score_percentiles.p90);
    if (scoreDiffP90 >= 0) {
      insights.push({
        tone: 'success',
        category: 'Parse',
        title: `Top-decile finish (${parsePct.toFixed(1)}% parse)`,
        detail: `Beat the scenario P90 cutoff by +${scoreDiffP90.toLocaleString('en-US')} rating points.`
      });
    } else if (scoreDiffP50 < 0) {
      insights.push({
        tone: 'warning',
        category: 'Parse',
        title: `${Math.abs(scoreDiffP50).toLocaleString('en-US')} pts below scenario median`,
        detail:
          turns.length > 0
            ? `Scenario P50 is ${Math.round(benchmark.score_percentiles.p50).toLocaleString('en-US')}. Compare your turn trajectory against the P50/P90 bands to spot where tempo fell behind.`
            : `Scenario P50 is ${Math.round(benchmark.score_percentiles.p50).toLocaleString('en-US')}. Check the Scenario Benchmark Cutoffs table to see rating and 5-stat gaps across P25-P99 tiers.`
      });
    }
  }

  if (wastedEnergyTurns > 0) {
    insights.push({
      tone: 'warning',
      category: 'Energy',
      title: `${wastedEnergyTurns} high-energy rest turn${wastedEnergyTurns > 1 ? 's' : ''}`,
      detail:
        'Resting with >=85% energy wastes recovery value. Prefer Wit training or optional G1 races when near energy cap.'
    });
  }

  const slowBonds = cardTracker.filter((c) => c.turnToOrange !== null && c.turnToOrange > 28);
  if (slowBonds.length > 0) {
    insights.push({
      tone: 'info',
      category: 'Bond Tempo',
      title: `${slowBonds.length} support card${slowBonds.length > 1 ? 's' : ''} hit orange bond after Turn 28`,
      detail:
        'Late friendship activation delays Classic-year rainbow spikes. Prioritizing 2+ card stacks in Junior year accelerates rainbow availability.'
    });
  } else if (cardTracker.some((c) => c.turnToOrange !== null && c.turnToOrange <= 22)) {
    insights.push({
      tone: 'success',
      category: 'Bond Tempo',
      title: 'Fast Junior friendship activation',
      detail:
        'Core deck supports reached orange bond before Classic year, unlocking early rainbows.'
    });
  }

  if (turns.length === 0) {
    insights.push({
      tone: 'info',
      category: 'Telemetry',
      title: 'Summary-only run (no per-turn log)',
      detail: 'The trainer shared a summary or no turns were recorded.'
    });
  }

  const rawName = typeof summaryRec.player_label === 'string' ? summaryRec.player_label : null;
  const playerLabel = trainerDisplayName(rawName, run.account_id, '') || null;

  return {
    runId: run.run_id,
    potentialLevel: readTraineeLevel(summaryRec.talent_level),
    cardId: run.card_id ?? 0,
    scenarioId: run.scenario_id,
    runMode: run.run_mode,
    completedAt: run.completed_at,
    playerLabel,
    turnCount,
    maxTurns,
    rankScore,
    parsePct,
    parseTier,
    finalStats: resolvedFinalStats,
    statCaps,
    statSum,
    unspentSp,
    racesRun,
    fans,
    deck,
    placementCards: statSupports(deck, data),
    turns,
    phases,
    cards: cardTracker,
    races,
    actionCounts,
    luck,
    learnedSkills: latestLearnedSkills,
    allHints,
    parents,
    sparks,
    totalRainbows,
    totalFailures,
    riskyClicks,
    wastedEnergyTurns,
    insights,
    deltaVsP50Score: benchmark ? Math.round(rankScore - benchmark.score_percentiles.p50) : null,
    deltaVsP90Score: benchmark ? Math.round(rankScore - benchmark.score_percentiles.p90) : null,
    deltaVsP50StatSum: benchmark ? Math.round(statSum - benchmark.stat_sum_percentiles.p50) : null,
    deltaVsP90StatSum: benchmark ? Math.round(statSum - benchmark.stat_sum_percentiles.p90) : null
  };
}

const MONTHS = [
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

export function formatTurnCalendarLabel(turn: number): {
  year: 'Junior' | 'Classic' | 'Senior';
  label: string;
  isSummerCamp: boolean;
} {
  const clamped = Math.max(1, Math.min(72, turn));
  const zero = clamped - 1;
  const yearIdx = Math.floor(zero / 24);
  const inYear = zero % 24;
  const monthIdx = Math.floor(inYear / 2);
  const half = inYear % 2 === 0 ? 'Early' : 'Late';
  const year = yearIdx === 0 ? 'Junior' : yearIdx === 1 ? 'Classic' : 'Senior';
  const isSummerCamp = yearIdx >= 1 && (monthIdx === 6 || monthIdx === 7);
  return {
    year,
    label: `${MONTHS[monthIdx]} ${half}`,
    isSummerCamp
  };
}

export interface TraineeGoalRace {
  turn: number;
  raceName: string;
  grade?: string;
}

export interface ScheduleCellComparison {
  turn: number;
  year: 'Junior' | 'Classic' | 'Senior';
  label: string;
  isSummerCamp: boolean;
  state: 'empty' | 'compatible' | 'conflict';
  priorityRace: string | null;
  entries: Array<{ slotIndex: number; cardId: number; raceName: string }>;
}

export function compareCareerSchedules(
  slots: ReadonlyArray<number | null>,
  goalsByCardId: ReadonlyMap<number, readonly TraineeGoalRace[]>
): ScheduleCellComparison[] {
  const cells: ScheduleCellComparison[] = [];
  for (let turn = 1; turn <= 72; turn += 1) {
    const cal = formatTurnCalendarLabel(turn);
    const entries: ScheduleCellComparison['entries'] = [];
    for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
      const cardId = slots[slotIndex];
      if (!cardId) continue;
      const goals = goalsByCardId.get(cardId) ?? goalsByCardId.get(Math.floor(cardId / 100));
      const hit = goals?.find((g) => g.turn === turn);
      if (hit) {
        entries.push({ slotIndex, cardId, raceName: hit.raceName });
      }
    }

    let state: ScheduleCellComparison['state'] = 'empty';
    let priorityRace: string | null = null;
    if (entries.length > 0) {
      const uniqueRaces = new Set(entries.map((e) => e.raceName.toLowerCase()));
      priorityRace = entries[0]!.raceName;
      state = uniqueRaces.size === 1 ? 'compatible' : 'conflict';
    }

    cells.push({
      turn,
      year: cal.year,
      label: cal.label,
      isSummerCamp: cal.isSummerCamp,
      state,
      priorityRace,
      entries
    });
  }
  return cells;
}

/** Computes milliseconds until the next Umamusume Global/JP daily reset (15:00 UTC). */
export function msUntilDailyReset(now = new Date()): number {
  const target = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 15, 0, 0, 0)
  );
  if (target.getTime() <= now.getTime()) {
    target.setUTCDate(target.getUTCDate() + 1);
  }
  return target.getTime() - now.getTime();
}

export function formatCountdownHm(ms: number): string {
  const totalMins = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}
