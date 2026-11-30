import type { Pair } from '../hakuraku-types';

export type SkillOverviewRow = [
  skillId: number,
  style: string,
  players: number,
  owned: number,
  activated: number,
  procs: number,
  repeat: number,
  ownWinsActive: number,
  ownWinsInactive: number,
  teamWinsActive: number,
  teamWinsInactive: number
];
export type SkillOverview = {
  snapshotId: string;
  races: number;
  players: number;
  courseDistance: number;
  rows: SkillOverviewRow[];
  allPlayerCounts: Record<string, number>;
  variants?: Record<string, number[]>;
  populationByStyle?: Record<string, [entries: number, wins: number]>;
};

export type SkillBuckets = Record<
  string,
  [
    bucket: number,
    procs: number,
    firstEntries: number,
    firstIndividualWins: number,
    firstTeamWins: number
  ][]
>;

export type SkillDetail = {
  snapshotId: string;
  skillId: number;
  bucketCount: number;
  courseDistance: number;
  styles: SkillBuckets;
  variants?: Record<string, { rows: SkillOverviewRow[]; styles: SkillBuckets }>;
};

export const skillStyles: Record<string, number> = {
  Oonige: 5,
  Nige: 1,
  Senko: 2,
  Sashi: 3,
  Oikomi: 4
};

export const percentagePoints = (value: number) =>
  (value > 0 ? '+' : '') + (value * 100).toFixed(1) + ' pp';

export function fieldRows(pairs: Pair[], minimum: number, search: string) {
  const groups = new Map<
    number,
    { card: number; name: string; outfit: string; share: number; cells: Map<number, Pair> }
  >();

  const query = search.trim().toLowerCase();
  for (const pair of pairs) {
    if (
      pair.owners < minimum ||
      ![pair.name, pair.outfit, String(pair.card)].join(' ').toLowerCase().includes(query)
    )
      continue;
    const row = groups.get(pair.card) ?? {
      card: pair.card,
      name: pair.name,
      outfit: pair.outfit,
      share: 0,
      cells: new Map()
    };

    row.share += pair.pop;
    row.cells.set(pair.style, pair);
    groups.set(pair.card, row);
  }

  return [...groups.values()].sort((a, b) => b.share - a.share);
}

/** One count of every bucket row, summed into the chart's 100 distance buckets for the chosen running style. */
function bucketCounts(
  detail: SkillDetail,
  style: string,
  pick: (row: SkillBuckets[string][number]) => number
): number[] {
  const result = Array<number>(100).fill(0);
  for (const [key, rows] of Object.entries(detail.styles)) {
    if (style !== 'all' && skillStyles[key] !== Number(style)) continue;
    for (const row of rows) {
      // The source places events before the first distance bucket at -1.
      const bucket = row[0] === -1 ? 0 : row[0];
      const count = pick(row);
      if (
        Number.isInteger(bucket) &&
        bucket >= 0 &&
        bucket < 100 &&
        Number.isFinite(count) &&
        count >= 0
      )
        result[bucket]! += count;
    }
  }

  return result;
}

/** Every activation in each bucket, repeats included. */
export function activationBins(detail: SkillDetail, style = 'all'): number[] {
  return bucketCounts(detail, style, (row) => row[1]);
}

/** The runner entries whose first activation fell in each bucket: each entry once, however often the skill fired. */
export function firstActivationBins(detail: SkillDetail, style = 'all'): number[] {
  return bucketCounts(detail, style, (row) => row[2]);
}

export function centralActivationWindow(bins: number[], distance: number) {
  const total = bins.reduce((sum, n) => sum + n, 0);
  if (!total) return undefined;
  let cumulative = 0,
    start = -1,
    end = 99;

  for (let i = 0; i < bins.length; i++) {
    cumulative += bins[i]!;
    if (start < 0 && cumulative >= total * 0.1) start = i;
    if (cumulative >= total * 0.9) {
      end = i;
      break;
    }
  }

  return [Math.round((start * distance) / 100), Math.round(((end + 1) * distance) / 100)] as const;
}
