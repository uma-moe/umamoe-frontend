import type { Interval } from '@/pages/competitive/hakuraku-types';
import {
  supportCardDisplay,
  supportTypeName,
  type SupportCardData,
  type SupportTypeName
} from '@/lib/game-data/support-cards/support-card-details';

export type LimitBreakCounts = [number, number, number, number, number];

export interface SupportCardUsageTotals {
  owners: number;
  teams: number;
  runners: number;
  runnersWithDeck: number;
  topTeams: number;
  topOwners: number;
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
  teamCI: Interval;
}

export interface SupportCardUsage {
  snapshotId: string;
  totals: SupportCardUsageTotals;
  cards: SupportCardUsageRecord[];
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
  limitBreaks: LimitBreakCounts;
  teamWinRate: number;
  teamWinRateCI: Interval;
}

// Cards this few players bring are mostly old R and SR cards, so the table hides them by default.
const RARE_OWNER_SHARE = 0.005;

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

function parseCard(value: unknown): SupportCardUsageRecord {
  if (!isRecord(value)) throw new Error('Support card usage has an invalid card.');

  return {
    id: count(value, 'id'),
    owners: count(value, 'owners'),
    teams: count(value, 'teams'),
    runners: count(value, 'runners'),
    limitBreaks: limitBreakCounts(value.limitBreaks),
    topOwners: count(value, 'topOwners'),
    teamExposures: count(value, 'teamExposures'),
    teamWins: count(value, 'teamWins'),
    teamCI: interval(value.teamCI)
  };
}

/** Validates the per-snapshot support card aggregate published with each CM dataset. */
export function parseSupportCardUsage(value: unknown, snapshotId: string): SupportCardUsage {
  if (!isRecord(value) || !isRecord(value.totals) || !Array.isArray(value.cards))
    throw new Error('Support card usage is unavailable for this dataset.');

  if (value.snapshotId !== snapshotId)
    throw new Error('The results do not match this dataset. Reload to try again.');

  return {
    snapshotId,
    totals: {
      owners: count(value.totals, 'owners'),
      teams: count(value.totals, 'teams'),
      runners: count(value.totals, 'runners'),
      runnersWithDeck: count(value.totals, 'runnersWithDeck'),
      topTeams: count(value.totals, 'topTeams'),
      topOwners: count(value.totals, 'topOwners')
    },
    cards: value.cards.map(parseCard)
  };
}

function share(part: number, whole: number): number {
  return whole > 0 ? part / whole : 0;
}

/** Joins usage with card names, keeping cards the catalog does not know yet under their id. */
export function supportCardUsageRows(
  usage: SupportCardUsage,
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
      limitBreaks: card.limitBreaks,
      teamWinRate: share(card.teamWins, card.teamExposures),
      teamWinRateCI: card.teamCI
    };
  });
}

export function isRareCard(row: Pick<SupportCardUsageRow, 'ownerShare'>): boolean {
  return row.ownerShare < RARE_OWNER_SHARE;
}
