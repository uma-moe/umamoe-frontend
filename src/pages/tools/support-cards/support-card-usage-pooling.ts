import type { Snapshot, Style } from '@/pages/competitive/hakuraku-types';
import {
  isStyle,
  type LimitBreakCounts,
  type RankScoreCounts,
  type RankScoreTotals,
  type SupportCardUsage,
  type SupportCardUsageRecord,
  type SupportCardUsageSlice,
  type SupportCardUsageTotals
} from './support-card-usage';

export type TrackDistance = 'Sprint' | 'Mile' | 'Medium' | 'Long';

export const trackDistances: TrackDistance[] = ['Sprint', 'Mile', 'Medium', 'Long'];

export function trackDistance(snapshot: Snapshot): TrackDistance | undefined {
  const distance = snapshot.meta.courseDistance;

  return distance === 'Short' ? 'Sprint' : distance;
}

/**
 * One snapshot per CM at this distance, the first the manifest lists. Several snapshots of one CM
 * hold the same teams, so pooling them would count those teams twice.
 */
export function distanceSnapshots(snapshots: Snapshot[], distance: TrackDistance): Snapshot[] {
  const seenCms = new Set<string>();

  return snapshots.filter((snapshot) => {
    if (trackDistance(snapshot) !== distance || seenCms.has(snapshot.cmId)) return false;

    seenCms.add(snapshot.cmId);

    return true;
  });
}

function sumBy<T>(items: T[], value: (item: T) => number): number {
  return items.reduce((total, item) => total + value(item), 0);
}

function allDefined<T>(items: (T | undefined)[]): T[] | undefined {
  const defined = items.filter((item): item is T => item !== undefined);

  return defined.length === items.length ? defined : undefined;
}

function poolRankTotals(totals: SupportCardUsageTotals[]): RankScoreTotals | undefined {
  const rankScores = allDefined(totals.map((total) => total.rankScores));
  if (!rankScores) return undefined;

  return {
    topScorers: sumBy(rankScores, (scores) => scores.topScorers),
    scoredRunners: sumBy(rankScores, (scores) => scores.scoredRunners)
  };
}

function poolTotals(totals: SupportCardUsageTotals[]): SupportCardUsageTotals {
  return {
    owners: sumBy(totals, (total) => total.owners),
    teams: sumBy(totals, (total) => total.teams),
    runners: sumBy(totals, (total) => total.runners),
    runnersWithDeck: sumBy(totals, (total) => total.runnersWithDeck),
    topTeams: sumBy(totals, (total) => total.topTeams),
    topOwners: sumBy(totals, (total) => total.topOwners),
    rankScores: poolRankTotals(totals)
  };
}

function poolRankCounts(records: SupportCardUsageRecord[]): RankScoreCounts | undefined {
  const rankScores = allDefined(records.map((record) => record.rankScores));
  if (!rankScores) return undefined;

  return {
    topScorers: sumBy(rankScores, (scores) => scores.topScorers),
    scoredRunners: sumBy(rankScores, (scores) => scores.scoredRunners),
    scoreSum: sumBy(rankScores, (scores) => scores.scoreSum)
  };
}

function poolLimitBreaks(counts: LimitBreakCounts[]): LimitBreakCounts {
  return [
    sumBy(counts, (levels) => levels[0]),
    sumBy(counts, (levels) => levels[1]),
    sumBy(counts, (levels) => levels[2]),
    sumBy(counts, (levels) => levels[3]),
    sumBy(counts, (levels) => levels[4])
  ];
}

function poolRecords(id: number, records: SupportCardUsageRecord[]): SupportCardUsageRecord {
  return {
    id,
    owners: sumBy(records, (record) => record.owners),
    teams: sumBy(records, (record) => record.teams),
    runners: sumBy(records, (record) => record.runners),
    limitBreaks: poolLimitBreaks(records.map((record) => record.limitBreaks)),
    topOwners: sumBy(records, (record) => record.topOwners),
    teamExposures: sumBy(records, (record) => record.teamExposures),
    teamWins: sumBy(records, (record) => record.teamWins),
    teamCI: undefined,
    runnerExposures: sumBy(records, (record) => record.runnerExposures),
    individualWins: sumBy(records, (record) => record.individualWins),
    topThree: undefined,
    rankScores: poolRankCounts(records)
  };
}

function poolSlices(slices: SupportCardUsageSlice[]): SupportCardUsageSlice {
  const recordsById = new Map<number, SupportCardUsageRecord[]>();

  for (const slice of slices) {
    for (const card of slice.cards) {
      const records = recordsById.get(card.id) ?? [];
      records.push(card);
      recordsById.set(card.id, records);
    }
  }

  const cards = [...recordsById].map(([id, records]) => poolRecords(id, records));
  cards.sort((a, b) => b.owners - a.owners || b.runners - a.runners || a.id - b.id);

  return { totals: poolTotals(slices.map((slice) => slice.totals)), cards };
}

/**
 * Adds several CMs' counts together, so a player in two CMs counts once per CM. Top teams and top
 * scorers stay each CM's own top 10%. Intervals and top-three rates do not pool, so they are left out.
 */
export function poolSupportCardUsage(
  snapshotId: string,
  usages: SupportCardUsage[]
): SupportCardUsage {
  const styleKeys = new Set(usages.flatMap((usage) => Object.keys(usage.styles).map(Number)));
  const styles: Partial<Record<Style, SupportCardUsageSlice>> = {};

  for (const style of styleKeys) {
    if (!isStyle(style)) continue;

    styles[style] = poolSlices(usages.flatMap((usage) => usage.styles[style] ?? []));
  }

  return { snapshotId, ...poolSlices(usages), styles };
}
