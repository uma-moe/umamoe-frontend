import type { Interval, Style } from '@/pages/competitive/hakuraku-types';
import {
  supportCardDisplay,
  supportTypeName,
  type SupportCardData,
  type SupportTypeName
} from '@/lib/game-data/support-cards/support-card-details';

export type LimitBreakCounts = [number, number, number, number, number];

/** Runners with a known rank score, and how many of them are in the top 10% by score. */
export interface RankScoreTotals {
  topScorers: number;
  scoredRunners: number;
}

export interface SupportCardUsageTotals {
  owners: number;
  teams: number;
  runners: number;
  runnersWithDeck: number;
  topTeams: number;
  topOwners: number;
  /** Missing on datasets published before rank scores were counted. */
  rankScores: RankScoreTotals | undefined;
}

export interface RankScoreCounts extends RankScoreTotals {
  scoreSum: number;
}

/** Finishes in places 1-3; only simulations that keep full finishing orders publish it. */
export interface TopThreeFinishes {
  finishes: number;
  exposures: number;
  ci: Interval;
}

export interface SupportCardUsageRecord {
  id: number;
  owners: number;
  teams: number;
  runners: number;
  limitBreaks: LimitBreakCounts;
  topOwners: number;
  teamExposures: number;
  teamWins: number;
  /** Missing when usage is pooled across CMs, since their intervals do not add up. */
  teamCI: Interval | undefined;
  runnerExposures: number;
  individualWins: number;
  topThree: TopThreeFinishes | undefined;
  rankScores: RankScoreCounts | undefined;
}

/** Usage counted over one population of runners: all of them, or one running style. */
export interface SupportCardUsageSlice {
  totals: SupportCardUsageTotals;
  cards: SupportCardUsageRecord[];
}

export interface SupportCardUsage extends SupportCardUsageSlice {
  snapshotId: string;
  styles: Partial<Record<Style, SupportCardUsageSlice>>;
}

export interface SupportCardUsageRow {
  id: number;
  name: string;
  title: string;
  type: SupportTypeName | undefined;
  rarity: number;
  owners: number;
  ownerShare: number;
  topShare: number;
  /** How much more often top teams bring the card than the whole field; 1 means equally often. */
  topLift: number;
  maxLimitBreakShare: number;
  averageLimitBreak: number;
  limitBreaks: LimitBreakCounts;
  teamWinRate: number;
  teamWinRateCI: Interval | undefined;
  /**
   * Share of its team's wins one runner with this card takes. Measured per runner, because a team
   * often carries the same card on several runners; 1/3 is an even split.
   */
  carryShare: number;
  topThreeRate: number | undefined;
  topThreeRateCI: Interval | undefined;
  rankScores: RankScoreRow | undefined;
}

export interface RankScoreRow {
  /** Share of the top 10% runners by rank score whose deck has this card. */
  topScorerShare: number;
  /** How much more often top scorers carry the card than all scored runners; 1 means equally often. */
  topScorerLift: number;
  averageScore: number;
}

// Cards this few players bring are mostly old R and SR cards, so the table hides them by default.
const LOW_USE_OWNER_SHARE = 0.005;

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function count(source: JsonRecord, key: string): number {
  const value = source[key];
  if (!isCount(value)) throw new Error(`Support card usage has an invalid ${key}.`);

  return value;
}

function isLimitBreakCounts(value: unknown): value is LimitBreakCounts {
  return Array.isArray(value) && value.length === 5 && value.every(isCount);
}

function limitBreakCounts(value: unknown): LimitBreakCounts {
  if (!isLimitBreakCounts(value))
    throw new Error('Support card usage has invalid limit break counts.');

  return value;
}

function interval(value: unknown): Interval {
  const isInterval =
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((bound) => typeof bound === 'number' && bound >= 0 && bound <= 1);

  if (!isInterval) throw new Error('Support card usage has an invalid confidence interval.');

  return [value[0], value[1]];
}

export function isStyle(value: number): value is Style {
  return Number.isInteger(value) && value >= 1 && value <= 6;
}

function parseTotals(value: unknown): SupportCardUsageTotals {
  if (!isRecord(value)) throw new Error('Support card usage has invalid totals.');

  return {
    owners: count(value, 'owners'),
    teams: count(value, 'teams'),
    runners: count(value, 'runners'),
    runnersWithDeck: count(value, 'runnersWithDeck'),
    topTeams: count(value, 'topTeams'),
    topOwners: count(value, 'topOwners'),
    rankScores: parseRankScoreTotals(value)
  };
}

function parseRankScoreTotals(value: JsonRecord): RankScoreTotals | undefined {
  if (value.topScorers === undefined) return undefined;

  return {
    topScorers: count(value, 'topScorers'),
    scoredRunners: count(value, 'scoredRunners')
  };
}

function parseRankScoreCounts(value: JsonRecord): RankScoreCounts | undefined {
  if (value.topScorers === undefined) return undefined;

  return {
    topScorers: count(value, 'topScorers'),
    scoredRunners: count(value, 'scoredRunners'),
    scoreSum: count(value, 'scoreSum')
  };
}

function parseTopThree(value: JsonRecord): TopThreeFinishes | undefined {
  if (value.runnerTop3 === undefined) return undefined;

  return {
    finishes: count(value, 'runnerTop3'),
    exposures: count(value, 'runnerExposures'),
    ci: interval(value.runnerTop3CI)
  };
}

/** Reads one card's counts; per-style counts carry no id, so it comes from the card. */
function parseCard(value: unknown, id: number): SupportCardUsageRecord {
  if (!isRecord(value)) throw new Error('Support card usage has an invalid card.');

  return {
    id,
    owners: count(value, 'owners'),
    teams: count(value, 'teams'),
    runners: count(value, 'runners'),
    limitBreaks: limitBreakCounts(value.limitBreaks),
    topOwners: count(value, 'topOwners'),
    teamExposures: count(value, 'teamExposures'),
    teamWins: count(value, 'teamWins'),
    teamCI: interval(value.teamCI),
    runnerExposures: count(value, 'runnerExposures'),
    individualWins: count(value, 'individualWins'),
    topThree: parseTopThree(value),
    rankScores: parseRankScoreCounts(value)
  };
}

function parseStyleSlices(
  styleTotals: unknown,
  rawCards: JsonRecord[]
): Partial<Record<Style, SupportCardUsageSlice>> {
  if (!isRecord(styleTotals)) throw new Error('Support card usage has invalid style totals.');

  const slices: Partial<Record<Style, SupportCardUsageSlice>> = {};

  for (const [key, totals] of Object.entries(styleTotals)) {
    const style = Number(key);
    if (!isStyle(style)) throw new Error('Support card usage has an unknown running style.');

    const cards = rawCards.flatMap((card) => {
      const styleCounts = isRecord(card.styles) ? card.styles[key] : undefined;

      return styleCounts === undefined ? [] : [parseCard(styleCounts, count(card, 'id'))];
    });

    slices[style] = { totals: parseTotals(totals), cards };
  }

  return slices;
}

/** Validates the per-snapshot support card aggregate published with each CM dataset. */
export function parseSupportCardUsage(value: unknown, snapshotId: string): SupportCardUsage {
  if (!isRecord(value) || !Array.isArray(value.cards))
    throw new Error('Support card usage is unavailable for this dataset.');

  if (value.snapshotId !== snapshotId)
    throw new Error('The results do not match this dataset. Reload to try again.');

  const rawCards = value.cards.map((card) => {
    if (!isRecord(card)) throw new Error('Support card usage has an invalid card.');

    return card;
  });

  return {
    snapshotId,
    totals: parseTotals(value.totals),
    cards: rawCards.map((card) => parseCard(card, count(card, 'id'))),
    styles: parseStyleSlices(value.styleTotals, rawCards)
  };
}

function share(part: number, whole: number): number {
  return whole > 0 ? part / whole : 0;
}

function averageLimitBreak(limitBreaks: LimitBreakCounts): number {
  const runners = limitBreaks.reduce((total, count) => total + count, 0);
  const limitBreakSum = limitBreaks.reduce((total, count, level) => total + count * level, 0);

  return share(limitBreakSum, runners);
}

function rankScoreRow(
  card: RankScoreCounts | undefined,
  totals: RankScoreTotals | undefined
): RankScoreRow | undefined {
  if (!card || !totals) return undefined;

  const topScorerShare = share(card.topScorers, totals.topScorers);
  const scoredShare = share(card.scoredRunners, totals.scoredRunners);

  return {
    topScorerShare,
    topScorerLift: share(topScorerShare, scoredShare),
    averageScore: share(card.scoreSum, card.scoredRunners)
  };
}

/** Joins usage with card names, keeping cards the catalog does not know yet under their id. */
export function supportCardUsageRows(
  usage: SupportCardUsageSlice,
  catalog: ReadonlyMap<number, SupportCardData>
): SupportCardUsageRow[] {
  return usage.cards.map((card) => {
    const known = catalog.get(card.id);
    const display = known ? supportCardDisplay(known) : undefined;
    const ownerShare = share(card.owners, usage.totals.owners);
    const topShare = share(card.topOwners, usage.totals.topOwners);

    return {
      id: card.id,
      name: display?.character ?? `Card ${card.id}`,
      // The catalog falls back to the character name for cards without a title.
      title: display && display.title !== known?.name ? display.title : '',
      type: known ? supportTypeName(known.type) : undefined,
      rarity: known?.rarity ?? 0,
      owners: card.owners,
      ownerShare,
      topShare,
      topLift: share(topShare, ownerShare),
      maxLimitBreakShare: share(card.limitBreaks[4], card.runners),
      averageLimitBreak: averageLimitBreak(card.limitBreaks),
      limitBreaks: card.limitBreaks,
      teamWinRate: share(card.teamWins, card.teamExposures),
      teamWinRateCI: card.teamCI,
      carryShare: share(
        share(card.individualWins, card.runnerExposures),
        share(card.teamWins, card.teamExposures)
      ),
      topThreeRate: card.topThree && share(card.topThree.finishes, card.topThree.exposures),
      topThreeRateCI: card.topThree?.ci,
      rankScores: rankScoreRow(card.rankScores, usage.totals.rankScores)
    };
  });
}

export function hasTopThree(usage: SupportCardUsageSlice): boolean {
  return usage.cards.some((card) => card.topThree !== undefined);
}

// Debuffer runners are left out of rank scores, so their style slice has none.
export function hasRankScores(usage: SupportCardUsageSlice): boolean {
  const scoredRunners = usage.totals.rankScores?.scoredRunners ?? 0;

  return scoredRunners > 0;
}

export function isLowUseCard(row: Pick<SupportCardUsageRow, 'ownerShare'>): boolean {
  return row.ownerShare < LOW_USE_OWNER_SHARE;
}
