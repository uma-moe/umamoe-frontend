import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import {
  TT_FILENAME_RE,
  type TeamTrialDateSource,
  type TeamTrialScore
} from '@/lib/race/capture/team-trial-capture';
import { isEvoSkill, type SkillData } from '@/lib/game-data/skills/skills';
import { raceRunnerKey } from '@/lib/race/multi-race-analysis';
import { trainerDisplayName } from '@/lib/profile/trainer-name';
import { scenarioName } from '@/lib/profile/profile-display';
import { runningStyleName } from '@/lib/race/replay/race-display';

export type TeamTrialDistanceCategory = 'Sprint' | 'Mile' | 'Medium' | 'Long' | 'Dirt';

export const DISTANCE_CATEGORIES: readonly TeamTrialDistanceCategory[] = [
  'Sprint',
  'Mile',
  'Medium',
  'Long',
  'Dirt'
];

export type ScoreSliceId =
  'position' | 'white_skills' | 'gold_skills' | 'unique_skills' | 'strong_start' | 'bonuses';

export type SkillRarityKind = 'white' | 'gold' | 'unique';

export interface ScoreSliceMeta {
  id: ScoreSliceId;
  label: string;
  shortLabel: string;
  color: string;
  skillKind?: SkillRarityKind;
}

export const SCORE_SLICES: readonly ScoreSliceMeta[] = [
  { id: 'position', label: 'Finishing position', shortLabel: 'Position', color: '#3987e5' },
  {
    id: 'white_skills',
    label: 'White skills',
    shortLabel: 'White',
    color: '#eb9566',
    skillKind: 'white'
  },
  {
    id: 'gold_skills',
    label: 'Gold skills',
    shortLabel: 'Gold',
    color: '#d95926',
    skillKind: 'gold'
  },
  {
    id: 'unique_skills',
    label: 'Unique skills',
    shortLabel: 'Unique',
    color: '#a8431b',
    skillKind: 'unique'
  },
  { id: 'strong_start', label: 'Strong start', shortLabel: 'Start', color: '#2fa37a' },
  { id: 'bonuses', label: 'Style lead & other', shortLabel: 'Other', color: '#6e7681' }
];

export const SKILL_SLICE_IDS: readonly ScoreSliceId[] = [
  'white_skills',
  'gold_skills',
  'unique_skills'
];

export const DEFEAT_TYPE_NAMES: Readonly<Record<number, string>> = {
  0: 'Null',
  1: 'Win',
  2: 'Lose',
  3: 'RunningStyleMany',
  4: 'Temptation',
  5: 'GutsOrder',
  6: 'Stamina',
  7: 'LastSpurtFalse',
  8: 'LastSpurtTargetSpeedDec',
  9: 'PassiveSkillNum',
  10: 'BlockFrontTime',
  11: 'Speed',
  12: 'ProperDistance',
  13: 'ProperGround',
  14: 'Motivation'
};

const RAW_SCORE_CONDITIONS: Readonly<Record<number, readonly [number, number]>> = {
  1: [1, 20],
  2: [1, 19],
  3: [1, 18],
  4: [1, 17],
  5: [1, 16],
  6: [1, 15],
  7: [1, 14],
  8: [1, 13],
  9: [1, 12],
  10: [1, 11],
  11: [1, 10],
  12: [1, 9],
  13: [1, 8],
  14: [1, 7],
  15: [1, 6],
  16: [1, 5],
  17: [1, 4],
  18: [1, 3],
  19: [1, 0],
  20: [1, 1],
  21: [1, 2],
  22: [2, 3],
  23: [5, 0],
  24: [6, 0],
  25: [7, 1],
  26: [8, 3],
  27: [8, 3],
  28: [8, 3],
  29: [8, 3],
  30: [8, 3],
  31: [8, 3],
  32: [8, 3],
  33: [8, 3],
  34: [8, 3],
  35: [8, 3],
  36: [8, 4],
  37: [8, 4],
  38: [8, 4],
  39: [8, 4],
  40: [8, 4],
  41: [8, 4],
  42: [8, 4],
  43: [8, 4],
  44: [8, 4],
  45: [8, 4],
  46: [8, 5],
  47: [8, 5],
  48: [8, 5],
  49: [8, 5],
  50: [8, 5],
  51: [8, 5],
  52: [8, 5],
  53: [8, 5],
  54: [8, 5],
  55: [8, 5],
  56: [8, 2],
  57: [8, 1],
  58: [9, 1],
  59: [9, 2],
  60: [3, 1],
  61: [3, 2],
  62: [3, 3],
  63: [3, 4],
  64: [3, 5],
  65: [3, 6],
  66: [3, 7],
  67: [3, 8],
  68: [3, 9],
  69: [3, 10],
  70: [3, 11],
  71: [3, 12],
  72: [4, 20],
  73: [4, 19],
  74: [4, 18],
  75: [4, 17],
  76: [4, 16],
  77: [4, 15],
  78: [4, 14],
  79: [4, 13],
  80: [4, 12],
  81: [4, 11],
  82: [4, 10],
  83: [4, 9],
  84: [4, 8],
  85: [4, 7],
  86: [4, 6],
  87: [4, 5],
  88: [4, 4],
  89: [4, 3],
  90: [4, 2],
  91: [4, 1],
  93: [10, 1],
  94: [11, 3],
  95: [11, 3],
  96: [11, 2],
  97: [10, 1]
};

const TEAM_NAMES: Readonly<Record<number, TeamTrialDistanceCategory>> = {
  1: 'Sprint',
  2: 'Mile',
  3: 'Medium',
  4: 'Long',
  5: 'Dirt'
};

export const STRONG_START_DELAY = 0.02;
const SKILL_EVENT = 3;
const STAMINA_COLLAPSE_CODE = 6;
const PARTIAL_SPURT_DEFEAT_CODE = 8;

type RawComponent =
  | 'win_margin'
  | 'upset'
  | 'finish_place'
  | 'finish_time'
  | 'penalty'
  | 'strong_start'
  | 'white_skills'
  | 'gold_skills'
  | 'unique_skills'
  | 'evolved_skills'
  | 'style_lead_mid'
  | 'style_lead_late'
  | 'team';

const GROUP_COMPONENTS: Readonly<Record<ScoreSliceId, readonly RawComponent[]>> = {
  position: ['finish_place', 'win_margin'],
  white_skills: ['white_skills'],
  gold_skills: ['gold_skills'],
  unique_skills: ['unique_skills', 'evolved_skills'],
  strong_start: ['strong_start'],
  bonuses: ['style_lead_mid', 'style_lead_late', 'upset', 'finish_time', 'penalty', 'team']
};

function rawComponentOf(rawScoreId: number): RawComponent {
  const entry = Object.hasOwn(RAW_SCORE_CONDITIONS, rawScoreId)
    ? RAW_SCORE_CONDITIONS[rawScoreId]
    : undefined;
  if (!entry) return 'team';
  const [conditionType, cond1] = entry;
  if (conditionType === 1) return 'win_margin';
  if (conditionType === 2) return 'upset';
  if (conditionType === 3) return 'finish_place';
  if (conditionType === 4) return 'finish_time';
  if (conditionType === 5 || conditionType === 6) return 'penalty';
  if (conditionType === 7) return 'strong_start';
  if (conditionType === 8) {
    if (cond1 === 1) return 'white_skills';
    return cond1 === 2 ? 'gold_skills' : 'unique_skills';
  }
  if (conditionType === 9) return cond1 === 1 ? 'style_lead_mid' : 'style_lead_late';
  if (conditionType === 10) return 'evolved_skills';
  return 'team';
}

export function scoreSlicesForRace(scores: TeamTrialScore[]): Record<ScoreSliceId, number> {
  const raw: Partial<Record<RawComponent, number>> = {};
  for (const row of scores) {
    const component = rawComponentOf(row.rawScoreId);
    raw[component] = (raw[component] ?? 0) + row.score;
  }
  const out = {} as Record<ScoreSliceId, number>;
  for (const slice of SCORE_SLICES) {
    out[slice.id] = GROUP_COMPONENTS[slice.id].reduce((sum, key) => sum + (raw[key] ?? 0), 0);
  }
  return out;
}

export function distanceCategoryFromMeters(meters: number): TeamTrialDistanceCategory {
  if (meters <= 1400) return 'Sprint';
  if (meters <= 1800) return 'Mile';
  if (meters <= 2400) return 'Medium';
  return 'Long';
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

export function linearPercentile(sortedValues: readonly number[], pct: number): number {
  if (sortedValues.length === 0) return 0;
  if (sortedValues.length === 1) return sortedValues[0]!;
  const rank = (pct / 100) * (sortedValues.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.min(lo + 1, sortedValues.length - 1);
  const frac = rank - lo;
  return sortedValues[lo]! + (sortedValues[hi]! - sortedValues[lo]!) * frac;
}

function pstdev(values: readonly number[]): number {
  const n = values.length;
  if (n <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  return Math.sqrt(variance);
}

export interface TeamTrialRaceStats {
  races: number;
  wins: number;
  winRate: number;
  top1s: number;
  top1Rate: number;
  top3s: number;
  top3Rate: number;
  totalScore: number;
  avgScore: number;
  scoreStddev: number;
  scoreCv: number;
  scoreMin: number;
  scoreP25: number;
  scoreMedian: number;
  scoreP75: number;
  scoreMax: number;
  avgFinishOrder: number;
  bestFinishOrder: number;
  fullSpurtRate: number | null;
}

export interface ScoreSliceDistribution {
  mean: number;
  min: number;
  p25: number;
  median: number;
  p75: number;
  max: number;
}

export interface SkillProcSummary {
  carried: number;
  rate: number;
}

export interface TeamTrialSkillProc {
  white?: SkillProcSummary;
  gold?: SkillProcSummary;
  unique?: SkillProcSummary;
  all?: SkillProcSummary;
}

export interface TeamTrialSkillActivation {
  skillId: number;
  name: string;
  racesFired: number;
  rate: number;
  totalActivations: number;
  avgEffect: number | null;
  isGreen: boolean;
}

export interface TeamTrialStartStats {
  races: number;
  fast: number;
  bonus: number;
}

export interface TeamTrialDefeatEntry {
  code: number;
  name: string;
  count: number;
}

export interface TeamTrialMatchRecord {
  raceIndex: number;
  matchKey: string;
  date: string | null;
  dateSource: TeamTrialDateSource | null;
  opponent: string;
  round: number;
  distance: number | null;
  distanceCategory: TeamTrialDistanceCategory | null;
  surface: 'Turf' | 'Dirt';
  runningStyle: string | null;
  finishOrder: number;
  score: number;
  team: TeamTrialDistanceCategory | null;
  win: boolean;
  teamTotalScore: number | null;
  spurted: boolean | null;
  fullSpurt: boolean | null;
}

export interface TeamTrialUmaEntry {
  key: string;
  trainedCharaId?: number;
  cardId?: number;
  name: string;
  runner: RaceRunner;
  scenario: string | null;
  rankScore: number | null;
  totalStats: number | null;
  overall: TeamTrialRaceStats;
  distanceStats: Partial<Record<TeamTrialDistanceCategory, TeamTrialRaceStats>>;
  inCurrentTeam: boolean;
  currentTeamRound: number | null;
  currentTeamSlot: TeamTrialDistanceCategory | null;
  currentTeamDistance: number | null;
  currentTeamDistanceCategory: TeamTrialDistanceCategory | null;
  currentTeamSurface: 'Turf' | 'Dirt' | null;
  switchesDistance: boolean;
  skills: TeamTrialSkillActivation[];
  staminaCollapses: number;
  defeatBreakdown: TeamTrialDefeatEntry[];
  startStats: TeamTrialStartStats;
  scoreComponents: Partial<Record<ScoreSliceId, ScoreSliceDistribution>>;
  skillProc: TeamTrialSkillProc | null;
  matches: TeamTrialMatchRecord[];
}

export interface TeamTrialDailyPoint {
  date: string;
  rounds: number;
  avgRoundScore: number;
  winRate: number;
  races: number;
  best: { score: number; uma: string } | null;
  assumedCount: number;
  hasAssumed: boolean;
}

export interface TeamTrialLeaderboard {
  umas: TeamTrialUmaEntry[];
  dailyTrend: TeamTrialDailyPoint[];
  strongStartBaseline: TeamTrialStartStats;
  matchCount: number;
  raceCount: number;
  winCount: number;
  top1Count: number;
  top3Count: number;
  currentTeamMatchKey: string | null;
  currentTeamDate: string | null;
  currentTeamSize: number;
  warnings: string[];
}

export type TeamTrialRosterFilter = 'all' | 'current' | 'bench' | 'switches';
export type TeamTrialSortKey =
  | 'avg_score'
  | 'median'
  | 'consistency'
  | 'top1_rate'
  | 'top3_rate'
  | 'win_rate'
  | 'full_spurt_rate'
  | 'finish_order'
  | 'races';

export interface TeamTrialFilterState {
  roster: TeamTrialRosterFilter;
  distance: '' | TeamTrialDistanceCategory;
  scenario: string;
  sort: TeamTrialSortKey;
  query: string;
}

export function computeRaceStats(matches: readonly TeamTrialMatchRecord[]): TeamTrialRaceStats {
  const races = matches.length;
  const wins = matches.filter((m) => m.win).length;
  const top1s = matches.filter((m) => m.finishOrder === 1).length;
  const top3s = matches.filter((m) => m.finishOrder <= 3).length;
  const totalScore = matches.reduce((sum, m) => sum + m.score, 0);
  const avgScore = races > 0 ? totalScore / races : 0;
  const scoresSorted = matches.map((m) => m.score).sort((a, b) => a - b);
  const scoreStddev = races > 1 ? pstdev(scoresSorted) : 0;
  const spurtKnown = matches.filter((m) => m.spurted !== null);
  const fullSpurtRate = spurtKnown.length
    ? spurtKnown.filter((m) => m.fullSpurt).length / spurtKnown.length
    : null;

  return {
    races,
    wins,
    winRate: races > 0 ? wins / races : 0,
    top1s,
    top1Rate: races > 0 ? top1s / races : 0,
    top3s,
    top3Rate: races > 0 ? top3s / races : 0,
    totalScore,
    avgScore,
    scoreStddev,
    scoreCv: avgScore > 0 ? scoreStddev / avgScore : 0,
    scoreMin: scoresSorted[0] ?? 0,
    scoreP25: linearPercentile(scoresSorted, 25),
    scoreMedian: linearPercentile(scoresSorted, 50),
    scoreP75: linearPercentile(scoresSorted, 75),
    scoreMax: scoresSorted.at(-1) ?? 0,
    avgFinishOrder: races > 0 ? matches.reduce((sum, m) => sum + m.finishOrder, 0) / races : 0,
    bestFinishOrder: races > 0 ? Math.min(...matches.map((m) => m.finishOrder)) : 0,
    fullSpurtRate
  };
}

export function effectiveTeamTrialStats(
  uma: TeamTrialUmaEntry,
  distanceFilter: '' | TeamTrialDistanceCategory = ''
): { stats: TeamTrialRaceStats; label: string; category?: TeamTrialDistanceCategory } {
  if (distanceFilter) {
    const filtered = uma.distanceStats[distanceFilter];
    if (filtered)
      return { stats: filtered, label: `at ${distanceFilter}`, category: distanceFilter };
  }
  if (uma.inCurrentTeam && uma.currentTeamDistanceCategory) {
    const current = uma.distanceStats[uma.currentTeamDistanceCategory];
    if (current) {
      return {
        stats: current,
        label: `at ${uma.currentTeamDistanceCategory}`,
        category: uma.currentTeamDistanceCategory
      };
    }
  }
  const entries = Object.entries(uma.distanceStats) as [
    TeamTrialDistanceCategory,
    TeamTrialRaceStats
  ][];
  if (entries.length > 1) {
    const [bestCat, bestStats] = entries.reduce((best, entry) =>
      entry[1].races > best[1].races ? entry : best
    );
    return { stats: bestStats, label: `at ${bestCat}`, category: bestCat };
  }
  return { stats: uma.overall, label: 'all distances' };
}

export function strongStartAssessment(
  stats: TeamTrialStartStats,
  baseline: TeamTrialStartStats
): { rate: number; baselineRate: number; z: number; tone: 'over' | 'under' | 'even' } | null {
  if (!stats.races || !baseline.races) return null;
  const baselineRate = baseline.bonus / baseline.races;
  const rate = stats.bonus / stats.races;
  const se = Math.sqrt((baselineRate * (1 - baselineRate)) / stats.races);
  const z = se > 0 ? (rate - baselineRate) / se : 0;
  const tone = z > 2 ? 'over' : z < -2 ? 'under' : 'even';
  return { rate, baselineRate, z, tone };
}

export function skillSliceTotals(uma: TeamTrialUmaEntry): {
  total: number;
  proc: SkillProcSummary | undefined;
} {
  const total = SKILL_SLICE_IDS.reduce((sum, id) => sum + (uma.scoreComponents[id]?.mean ?? 0), 0);
  return { total, proc: uma.skillProc?.all };
}

export function filterAndSortTeamTrialUmas(
  umas: readonly TeamTrialUmaEntry[],
  filters: TeamTrialFilterState
): TeamTrialUmaEntry[] {
  let filtered = [...umas];
  if (filters.roster === 'current') filtered = filtered.filter((u) => u.inCurrentTeam);
  else if (filters.roster === 'bench') filtered = filtered.filter((u) => !u.inCurrentTeam);
  else if (filters.roster === 'switches') filtered = filtered.filter((u) => u.switchesDistance);

  if (filters.scenario) filtered = filtered.filter((u) => u.scenario === filters.scenario);
  const activeDistance = filters.distance;
  if (activeDistance) filtered = filtered.filter((u) => Boolean(u.distanceStats[activeDistance]));
  if (filters.query.trim()) {
    const q = filters.query.trim().toLowerCase();
    filtered = filtered.filter(
      (u) =>
        u.name.toLowerCase().includes(q) || u.skills.some((s) => s.name.toLowerCase().includes(q))
    );
  }

  const statOf = (uma: TeamTrialUmaEntry) => effectiveTeamTrialStats(uma, filters.distance).stats;

  filtered.sort((a, b) => {
    const sa = statOf(a);
    const sb = statOf(b);
    switch (filters.sort) {
      case 'consistency':
        return sa.scoreCv - sb.scoreCv || sb.avgScore - sa.avgScore;
      case 'win_rate':
        return sb.winRate - sa.winRate || sb.avgScore - sa.avgScore;
      case 'top1_rate':
        return sb.top1Rate - sa.top1Rate || sb.avgScore - sa.avgScore;
      case 'top3_rate':
        return sb.top3Rate - sa.top3Rate || sb.avgScore - sa.avgScore;
      case 'full_spurt_rate':
        return (sb.fullSpurtRate ?? -1) - (sa.fullSpurtRate ?? -1) || sb.avgScore - sa.avgScore;
      case 'finish_order':
        return sa.avgFinishOrder - sb.avgFinishOrder || sb.avgScore - sa.avgScore;
      case 'races':
        return sb.races - sa.races || sb.avgScore - sa.avgScore;
      case 'median':
        return sb.scoreMedian - sa.scoreMedian || sb.avgScore - sa.avgScore;
      default:
        return sb.avgScore - sa.avgScore;
    }
  });

  return filtered;
}

function captureOrderTuple(matchKey: string, lastModified?: number): [string, number] {
  const stem = matchKey.replace(/\.(?:json(?:\.gz)?|gz)$/i, '');
  return [TT_FILENAME_RE.test(stem) ? matchKey : '', lastModified ?? 0];
}

function classifySkillRarity(skill: SkillData | undefined): SkillRarityKind | undefined {
  if (!skill) return undefined;
  if (isEvoSkill(skill) || skill.unique || skill.rarity >= 3) return 'unique';
  if (skill.rarity === 2) return 'gold';
  if (skill.rarity === 1) return 'white';
  return undefined;
}

function totalStatsOf(runner: RaceRunner): number | null {
  const { speed, stamina, power, guts, wit } = runner.stats;
  if (
    speed === undefined ||
    stamina === undefined ||
    power === undefined ||
    guts === undefined ||
    wit === undefined
  ) {
    return null;
  }
  return speed + stamina + power + guts + wit;
}

function numberOrNull(value: unknown): number | null {
  const parsed = Number(value);
  return value !== null && value !== undefined && Number.isFinite(parsed) ? parsed : null;
}

function buildDailyTrend(umas: readonly TeamTrialUmaEntry[]): TeamTrialDailyPoint[] {
  const races = new Map<
    string,
    { date: string; matchKey: string; teamTotalScore: number; win: boolean }
  >();
  const byDay = new Map<
    string,
    {
      races: number;
      best: { score: number; uma: string } | null;
      assumedCount: number;
      rounds: number;
      totalScore: number;
      raceWins: number;
      raceCount: number;
    }
  >();

  for (const uma of umas) {
    for (const match of uma.matches) {
      if (!match.date) continue;
      const raceKey = `${match.matchKey}#${match.round}`;
      if (!races.has(raceKey) && match.teamTotalScore !== null) {
        races.set(raceKey, {
          date: match.date,
          matchKey: match.matchKey,
          teamTotalScore: match.teamTotalScore,
          win: match.win
        });
      }
      const day = byDay.get(match.date) ?? {
        races: 0,
        best: null,
        assumedCount: 0,
        rounds: 0,
        totalScore: 0,
        raceWins: 0,
        raceCount: 0
      };
      day.races += 1;
      if (!day.best || match.score > day.best.score) {
        day.best = { score: match.score, uma: uma.name };
      }
      if (match.dateSource === 'assumed') day.assumedCount += 1;
      byDay.set(match.date, day);
    }
  }

  const byMatch = new Map<
    string,
    { date: string; totalScore: number; raceWins: number; raceCount: number }
  >();
  for (const race of races.values()) {
    const entry = byMatch.get(race.matchKey) ?? {
      date: race.date,
      totalScore: 0,
      raceWins: 0,
      raceCount: 0
    };
    entry.totalScore += race.teamTotalScore;
    entry.raceWins += race.win ? 1 : 0;
    entry.raceCount += 1;
    byMatch.set(race.matchKey, entry);
  }

  for (const match of byMatch.values()) {
    const day = byDay.get(match.date);
    if (!day) continue;
    day.rounds += 1;
    day.totalScore += match.totalScore;
    day.raceWins += match.raceWins;
    day.raceCount += match.raceCount;
  }

  return [...byDay.entries()]
    .map(([date, day]): TeamTrialDailyPoint => ({
      date,
      rounds: day.rounds,
      avgRoundScore: day.rounds > 0 ? day.totalScore / day.rounds : 0,
      winRate: day.raceCount > 0 ? day.raceWins / day.raceCount : 0,
      races: day.races,
      best: day.best,
      assumedCount: day.assumedCount,
      hasAssumed: day.assumedCount > 0
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function buildTeamTrialLeaderboard(
  captures: readonly ParsedRaceCapture[],
  options?: {
    skillNames?: ReadonlyMap<number, string>;
    skillCatalog?: ReadonlyMap<number, SkillData>;
  }
): TeamTrialLeaderboard | undefined {
  const ttCaptures: Array<{ capture: ParsedRaceCapture; raceIndex: number }> = [];
  for (let index = 0; index < captures.length; index += 1) {
    const capture = captures[index]!;
    if (capture.teamTrial !== undefined) ttCaptures.push({ capture, raceIndex: index });
  }
  if (!ttCaptures.length) return undefined;

  const skillNames = options?.skillNames;
  const skillCatalog = options?.skillCatalog;

  const unmatchedMatches = new Set<string>();
  const validMatchKeys = new Set<string>();
  let scenarioDecodeFailures = 0;

  let raceCount = 0;
  let winCount = 0;
  let top1Count = 0;
  let top3Count = 0;

  const perUma = new Map<
    string,
    {
      runner: RaceRunner;
      trainedCharaId?: number;
      cardId?: number;
      name: string;
      scenario: string | null;
      rankScore: number | null;
      totalStats: number | null;
      skillIds: number[];
      matches: TeamTrialMatchRecord[];
    }
  >();
  const perUmaSkills = new Map<
    string,
    Map<
      number,
      {
        racesFired: Set<string>;
        totalActivations: number;
        effectSum: number;
        effectCount: number;
        isGreen: boolean;
      }
    >
  >();
  const perUmaDefeats = new Map<string, Map<number, number>>();
  const perUmaStarts = new Map<string, TeamTrialStartStats>();
  const perUmaSlices = new Map<string, Record<ScoreSliceId, number[]>>();

  let latestMatch: {
    matchKey: string;
    date: string | null;
    order: [string, number];
    sequence: number;
  } | null = null;

  const currentTeamByMatch = new Map<
    string,
    Map<
      string,
      {
        round: number;
        slot: TeamTrialDistanceCategory | null;
        distance: number | null;
        distanceCategory: TeamTrialDistanceCategory | null;
        surface: 'Turf' | 'Dirt';
      }
    >
  >();

  for (let seq = 0; seq < ttCaptures.length; seq += 1) {
    const { capture, raceIndex } = ttCaptures[seq]!;
    const tt = capture.teamTrial!;
    const opponent = trainerDisplayName(tt.opponent, undefined, 'Opponent');
    const matchKey = tt.matchKey ?? capture.fileName.replace(/\s+·\s+Race\s+\d+$/, '');

    if (tt.unmatchedTeam) {
      unmatchedMatches.add(matchKey);
      continue;
    }

    validMatchKeys.add(matchKey);
    const scenarioDecoded =
      tt.scenarioDecoded !== false &&
      (capture.frames.length > 0 ||
        capture.runners.some((runner) => runner.result?.lastSpurtStartDistance !== undefined));
    if (!scenarioDecoded) scenarioDecodeFailures += 1;

    const order = captureOrderTuple(matchKey, tt.lastModified);
    if (
      latestMatch === null ||
      order[0] > latestMatch.order[0] ||
      (order[0] === latestMatch.order[0] &&
        (order[1] > latestMatch.order[1] ||
          (order[1] === latestMatch.order[1] && seq >= latestMatch.sequence)))
    ) {
      latestMatch = { matchKey, date: tt.matchDate ?? null, order, sequence: seq };
    }

    const surface: 'Turf' | 'Dirt' = tt.surface ?? (tt.distanceType === 5 ? 'Dirt' : 'Turf');
    const slot =
      tt.distanceType !== undefined && Object.hasOwn(TEAM_NAMES, tt.distanceType)
        ? TEAM_NAMES[tt.distanceType]!
        : null;
    const distance = capture.raceDistance ?? null;
    const distanceCategory: TeamTrialDistanceCategory | null =
      surface === 'Dirt' ? 'Dirt' : distance !== null ? distanceCategoryFromMeters(distance) : slot;

    const matchTeam = currentTeamByMatch.get(matchKey) ?? new Map();
    currentTeamByMatch.set(matchKey, matchTeam);

    const won = tt.winType === 1;
    const raceId = `${matchKey}#${tt.round}#${raceIndex}`;

    const activeSkillsByHorse = new Map<number, Array<[number, number | undefined]>>();
    const greenSkillsByHorse = new Map<number, number[]>();
    if (scenarioDecoded) {
      for (const event of capture.events) {
        if (event.type !== SKILL_EVENT) continue;
        const horseIndex = event.params[0];
        const skillId = event.params[1];
        const effect = event.params[2];
        if (horseIndex === undefined || skillId === undefined) continue;
        if (event.frameTime === 0 && effect === -1) {
          const list = greenSkillsByHorse.get(horseIndex) ?? [];
          list.push(skillId);
          greenSkillsByHorse.set(horseIndex, list);
        } else {
          const list = activeSkillsByHorse.get(horseIndex) ?? [];
          list.push([skillId, effect]);
          activeSkillsByHorse.set(horseIndex, list);
        }
      }
    }

    for (const runner of capture.runners) {
      if (!runner.isPlayer) continue;
      const key = raceRunnerKey(runner);
      matchTeam.set(key, {
        round: tt.round,
        slot,
        distance,
        distanceCategory,
        surface
      });

      if (!runner.teamTrialScores?.length) continue;

      const finishOrder = runner.result?.finishOrder ?? 0;
      raceCount += 1;
      if (won) winCount += 1;
      if (finishOrder === 1) top1Count += 1;
      if (finishOrder > 0 && finishOrder <= 3) top3Count += 1;

      const score = runner.teamTrialScores.reduce((sum, item) => sum + item.score, 0);
      const slices = scoreSlicesForRace(runner.teamTrialScores);

      let skillMap = perUmaSkills.get(key);
      if (!skillMap) {
        skillMap = new Map();
        perUmaSkills.set(key, skillMap);
      }
      for (const [skillId, effect] of activeSkillsByHorse.get(runner.index) ?? []) {
        const stat = skillMap.get(skillId) ?? {
          racesFired: new Set<string>(),
          totalActivations: 0,
          effectSum: 0,
          effectCount: 0,
          isGreen: false
        };
        stat.racesFired.add(raceId);
        stat.totalActivations += 1;
        if (effect !== undefined) {
          stat.effectSum += effect / 100_000;
          stat.effectCount += 1;
        }
        skillMap.set(skillId, stat);
      }
      for (const skillId of greenSkillsByHorse.get(runner.index) ?? []) {
        const stat = skillMap.get(skillId) ?? {
          racesFired: new Set<string>(),
          totalActivations: 0,
          effectSum: 0,
          effectCount: 0,
          isGreen: false
        };
        stat.racesFired.add(raceId);
        stat.totalActivations += 1;
        stat.isGreen = true;
        skillMap.set(skillId, stat);
      }

      let spurted: boolean | null = null;
      let fullSpurt: boolean | null = null;
      if (scenarioDecoded && runner.result) {
        const defeatCode = runner.result.defeatReason;
        if (defeatCode !== undefined) {
          let defeatMap = perUmaDefeats.get(key);
          if (!defeatMap) {
            defeatMap = new Map();
            perUmaDefeats.set(key, defeatMap);
          }
          defeatMap.set(defeatCode, (defeatMap.get(defeatCode) ?? 0) + 1);
        }
        if (runner.result.lastSpurtStartDistance !== undefined) {
          spurted = runner.result.lastSpurtStartDistance !== -1;
          fullSpurt = spurted && defeatCode !== PARTIAL_SPURT_DEFEAT_CODE;
        }
        if (runner.result.startDelayTime !== undefined) {
          const st = perUmaStarts.get(key) ?? { races: 0, fast: 0, bonus: 0 };
          st.races += 1;
          if (runner.result.startDelayTime <= STRONG_START_DELAY) st.fast += 1;
          if (slices.strong_start > 0) st.bonus += 1;
          perUmaStarts.set(key, st);
        }
      }

      let sliceLists = perUmaSlices.get(key);
      if (!sliceLists) {
        sliceLists = {
          position: [],
          white_skills: [],
          gold_skills: [],
          unique_skills: [],
          strong_start: [],
          bonuses: []
        };
        perUmaSlices.set(key, sliceLists);
      }
      for (const slice of SCORE_SLICES) {
        sliceLists[slice.id].push(slices[slice.id]);
      }

      const rawScenarioId = numberOrNull(runner.raw.scenario_id ?? runner.raw.scenarioId);
      const scenario = rawScenarioId !== null ? (scenarioName(rawScenarioId) ?? null) : null;
      const rankScore = numberOrNull(runner.raw.rank_score ?? runner.raw.rankScore);
      const totalStats = totalStatsOf(runner);

      const entry = perUma.get(key) ?? {
        runner,
        trainedCharaId: runner.trainedCharaId,
        cardId: runner.cardId,
        name: runner.name,
        scenario,
        rankScore,
        totalStats,
        skillIds: runner.skillIds,
        matches: [] as TeamTrialMatchRecord[]
      };
      entry.runner = runner;
      entry.name = runner.name;
      if (totalStats !== null) entry.totalStats = totalStats;
      if (rankScore !== null) entry.rankScore = rankScore;
      if (scenario !== null) entry.scenario = scenario;
      if (runner.skillIds.length) entry.skillIds = runner.skillIds;

      const styleNum =
        runner.result?.runningStyle ??
        numberOrNull(runner.raw.running_style ?? runner.raw.runningStyle) ??
        0;

      entry.matches.push({
        raceIndex,
        matchKey,
        date: tt.matchDate ?? null,
        dateSource: tt.dateSource ?? null,
        opponent,
        round: tt.round,
        distance,
        distanceCategory,
        surface,
        runningStyle: styleNum >= 1 && styleNum <= 4 ? runningStyleName(styleNum) : null,
        finishOrder,
        score,
        team: slot,
        win: won,
        teamTotalScore: tt.teamTotalScore ?? null,
        spurted,
        fullSpurt
      });
      perUma.set(key, entry);
    }
  }

  if (perUma.size === 0) return undefined;

  const currentTeam =
    latestMatch !== null ? (currentTeamByMatch.get(latestMatch.matchKey) ?? new Map()) : new Map();

  const umas: TeamTrialUmaEntry[] = [];
  for (const [key, entry] of perUma.entries()) {
    const matches = [...entry.matches].sort((a, b) => {
      const da = a.date ?? '';
      const db = b.date ?? '';
      if (da !== db) return da < db ? 1 : -1;
      if (a.matchKey !== b.matchKey) return a.matchKey < b.matchKey ? 1 : -1;
      return b.round - a.round;
    });

    const overall = computeRaceStats(matches);
    const distanceStats: Partial<Record<TeamTrialDistanceCategory, TeamTrialRaceStats>> = {};
    for (const cat of DISTANCE_CATEGORIES) {
      const catMatches = matches.filter((m) => m.distanceCategory === cat);
      if (catMatches.length) distanceStats[cat] = computeRaceStats(catMatches);
    }

    const skills: TeamTrialSkillActivation[] = [];
    const skillMap = perUmaSkills.get(key) ?? new Map();
    for (const [skillId, stat] of skillMap.entries()) {
      const racesFired = stat.racesFired.size;
      const name =
        skillNames?.get(skillId) ?? skillCatalog?.get(skillId)?.name ?? `Skill #${skillId}`;
      skills.push({
        skillId,
        name,
        racesFired,
        rate: overall.races > 0 ? racesFired / overall.races : 0,
        totalActivations: stat.totalActivations,
        avgEffect: stat.effectCount > 0 ? stat.effectSum / stat.effectCount : null,
        isGreen: stat.isGreen
      });
    }
    skills.sort((a, b) => b.rate - a.rate || b.racesFired - a.racesFired);

    const defeatCounts = perUmaDefeats.get(key) ?? new Map();
    const defeatBreakdown: TeamTrialDefeatEntry[] = [...defeatCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([code, count]) => ({
        code,
        name: Object.hasOwn(DEFEAT_TYPE_NAMES, code) ? DEFEAT_TYPE_NAMES[code]! : String(code),
        count
      }));
    const staminaCollapses = defeatCounts.get(STAMINA_COLLAPSE_CODE) ?? 0;

    const startStats = perUmaStarts.get(key) ?? { races: 0, fast: 0, bonus: 0 };

    const scoreComponents: Partial<Record<ScoreSliceId, ScoreSliceDistribution>> = {};
    const sliceLists = perUmaSlices.get(key);
    if (sliceLists) {
      for (const slice of SCORE_SLICES) {
        const rawValues = sliceLists[slice.id];
        if (!rawValues.some((v) => v !== 0)) continue;
        const values = [...rawValues].sort((a, b) => a - b);
        scoreComponents[slice.id] = {
          mean: round1(values.reduce((sum, v) => sum + v, 0) / values.length),
          min: values[0]!,
          p25: round1(linearPercentile(values, 25)),
          median: round1(linearPercentile(values, 50)),
          p75: round1(linearPercentile(values, 75)),
          max: values.at(-1)!
        };
      }
    }

    const skillProc: TeamTrialSkillProc | null = (() => {
      if (!entry.skillIds.length || !overall.races || !skillCatalog?.size) return null;
      const rates: Record<SkillRarityKind, number[]> = { white: [], gold: [], unique: [] };
      for (const skillId of entry.skillIds) {
        const stat = skillMap.get(skillId);
        if (stat?.isGreen) continue;
        const kind = classifySkillRarity(skillCatalog.get(skillId));
        if (!kind) continue;
        rates[kind].push(stat ? stat.racesFired.size / overall.races : 0);
      }
      const out: TeamTrialSkillProc = {};
      for (const kind of ['white', 'gold', 'unique'] as const) {
        const list = rates[kind];
        if (list.length) {
          out[kind] = {
            carried: list.length,
            rate: round4(list.reduce((sum, r) => sum + r, 0) / list.length)
          };
        }
      }
      const all = [...rates.white, ...rates.gold, ...rates.unique];
      if (!all.length) return null;
      out.all = {
        carried: all.length,
        rate: round4(all.reduce((sum, r) => sum + r, 0) / all.length)
      };
      return out;
    })();

    const teamInfo = currentTeam.get(key);
    umas.push({
      key,
      trainedCharaId: entry.trainedCharaId,
      cardId: entry.cardId,
      name: entry.name,
      runner: entry.runner,
      scenario: entry.scenario,
      rankScore: entry.rankScore,
      totalStats: entry.totalStats,
      overall,
      distanceStats,
      inCurrentTeam: currentTeam.has(key),
      currentTeamRound: teamInfo?.round ?? null,
      currentTeamSlot: teamInfo?.slot ?? null,
      currentTeamDistance: teamInfo?.distance ?? null,
      currentTeamDistanceCategory: teamInfo?.distanceCategory ?? null,
      currentTeamSurface: teamInfo?.surface ?? null,
      switchesDistance: Object.keys(distanceStats).length > 1,
      skills,
      staminaCollapses,
      defeatBreakdown,
      startStats,
      scoreComponents,
      skillProc,
      matches
    });
  }

  umas.sort((a, b) => b.overall.avgScore - a.overall.avgScore);

  const strongStartBaseline = [...perUmaStarts.values()].reduce(
    (acc, item) => ({
      races: acc.races + item.races,
      fast: acc.fast + item.fast,
      bonus: acc.bonus + item.bonus
    }),
    { races: 0, fast: 0, bonus: 0 }
  );

  const warnings: string[] = [];
  if (unmatchedMatches.size) {
    warnings.push(
      `${unmatchedMatches.size} replay(s) skipped because team 1 did not resolve to a single account: ${[...unmatchedMatches].join(', ')}`
    );
  }
  if (scenarioDecodeFailures) {
    warnings.push(
      `${scenarioDecodeFailures} round(s) had an undecodable race scenario blob (scores and finish order still count)`
    );
  }

  return {
    umas,
    dailyTrend: buildDailyTrend(umas),
    strongStartBaseline,
    matchCount: validMatchKeys.size,
    raceCount,
    winCount,
    top1Count,
    top3Count,
    currentTeamMatchKey: latestMatch?.matchKey ?? null,
    currentTeamDate: latestMatch?.date ?? null,
    currentTeamSize: currentTeam.size,
    warnings
  };
}
