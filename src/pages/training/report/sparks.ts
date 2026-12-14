import type { TrainingRunRow } from '@/pages/companion/companion-repository';

const blueNames: Record<number, string> = {
  1: 'Speed',
  2: 'Stamina',
  3: 'Power',
  4: 'Guts',
  5: 'Wit'
};
const pinkNames: Record<number, string> = {
  11: 'Turf',
  12: 'Dirt',
  21: 'Front',
  22: 'Pace',
  23: 'Late',
  24: 'End',
  31: 'Sprint',
  32: 'Mile',
  33: 'Medium',
  34: 'Long'
};

type Factor = { id: number; stars: number };
const isLevel = (n: unknown): n is number => n === 1 || n === 2 || n === 3;

function factor(entry: unknown): Factor | null {
  const id = typeof entry === 'object' && entry && 'factor_id' in entry ? entry.factor_id : entry;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return null;

  let level: unknown;
  if (typeof entry === 'object' && entry) {
    if ('level' in entry) level = entry.level;
    else if ('rarity' in entry) level = entry.rarity;
  }

  const encoded = id % 10 === 0 && isLevel(level) ? id * 10 + level : id;
  const stars = isLevel(level) ? level : encoded % 10;
  if (!isLevel(stars)) return null;
  return { id: Math.floor(encoded / 10), stars };
}

export function readFactors(raw: unknown) {
  const result = {
    blueStat: null as string | null,
    blueStars: 0,
    pinkType: null as string | null,
    pinkStars: 0,
    greenStars: 0,
    whiteCount: 0,
    total3Star: 0,
    found: false,
    complete: true,
    whites: [] as Factor[],
    greenId: 0
  };
  if (!Array.isArray(raw)) return result;

  for (const item of raw) {
    const decoded = factor(item);
    if (!decoded) {
      result.complete = false;
      continue;
    }
    const { id, stars } = decoded;
    const group = Math.floor(id / 10);
    result.found = true;
    if (stars === 3) result.total3Star++;
    if (blueNames[group]) {
      result.blueStat = blueNames[group];
      result.blueStars = stars;
    } else if (pinkNames[group]) {
      result.pinkType = pinkNames[group];
      result.pinkStars = stars;
    } else if (id >= 1_000_000 && id < 2_000_000) {
      result.greenStars = stars;
      result.greenId = id;
    } else if (id >= 100_000 && id < 1_000_000) {
      result.whiteCount++;
      result.whites.push(decoded);
    } else result.complete = false;
  }
  return result;
}

function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function sparkResult(raw: TrainingRunRow['sparks'] | null | undefined) {
  const factors = readFactors(raw?.factors);
  const whiteCount =
    count(raw?.white_count) ?? (factors.found && factors.complete ? factors.whiteCount : null);
  const whiteKnown = whiteCount === factors.whites.length && factors.complete;
  const whiteStars = whiteKnown ? factors.whites.reduce((sum, w) => sum + w.stars, 0) : null;
  const blue = isLevel(raw?.blue_stars) ? raw.blue_stars : factors.blueStars;
  const pink = isLevel(raw?.pink_stars) ? raw.pink_stars : factors.pinkStars;
  const green =
    count(raw?.green_stars) ??
    (factors.blueStars && factors.pinkStars && factors.complete ? factors.greenStars : null);
  const total =
    blue > 0 && pink > 0 && green != null && green <= 3 && whiteStars != null
      ? blue + pink + green + whiteStars
      : null;
  return { whiteCount, whiteStars, whites: factors.whites, greenId: factors.greenId, total };
}

export function compareSparkRolls(runs: TrainingRunRow[]) {
  const rows = runs
    .filter((run) => run.status === 'completed')
    .map((run) => ({ run, ...sparkResult(run.sparks) }));
  const pools = new Map<string, number[]>();
  const group = (run: TrainingRunRow) => [run.region, run.scenario_id, run.run_mode].join('/');
  for (const { run, total } of rows) {
    if (total == null) continue;
    const key = group(run);
    const pool = pools.get(key) ?? [];
    pool.push(total);
    pools.set(key, pool);
  }

  return rows.map((row) => {
    const pool = pools.get(group(row.run)) ?? [];
    const total = row.total;
    const others = pool.length - Number(total != null);
    let percentile: number | null = null;
    if (total != null && others >= 10) {
      const below = pool.filter((n) => n < total).length;
      const ties = pool.filter((n) => n === total).length - 1;
      percentile = (below + ties / 2) / others;
    }
    return { ...row, others, percentile };
  });
}

export function sparkWindow(rows: ReturnType<typeof compareSparkRolls>) {
  const counted = rows.filter((r) => r.whiteCount != null);
  const detailed = counted.filter((r) => r.whiteStars != null);
  const whites = detailed.flatMap((r) => r.whites);
  const stars = whites.reduce((s, w) => s + w.stars, 0);
  const ranks = rows.flatMap((r) => r.percentile ?? []);
  const average = (values: number[]) =>
    values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null;
  return {
    rows,
    counted: counted.length,
    detailed: detailed.length,
    quantity: average(counted.flatMap((r) => r.whiteCount ?? [])),
    whiteStars: stars,
    quality: whites.length ? stars / whites.length : null,
    distribution: [1, 2, 3].map((level) => whites.filter((w) => w.stars === level).length),
    percentile: average(ranks),
    ranked: ranks.length
  };
}
