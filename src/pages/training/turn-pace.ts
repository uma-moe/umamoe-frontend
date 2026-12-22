import { fetchJsonResource } from '@/services/resources/json-response';

type Cutoffs = readonly number[];

interface Reference {
  anchors: Cutoffs;
  percentiles?: Cutoffs;
}

export interface PaceTurn {
  turn: number;
  runs: number;
  stats: Reference;
  median: number;
  topTen: number;
  medianStats: number[];
  highStats?: number[];
  highSp?: number;
  medianFans?: number;
  medianSp: number;
  medianBonds: number;
}

export interface PaceScenario {
  id: number;
  runs: number;
  phases?: ReturnType<typeof readPhases>;
  rating: Reference;
  turns: ReadonlyMap<number, PaceTurn>;
}

const ranks = [10, 25, 50, 75, 90, 95, 99];

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function number(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new Error('Invalid benchmark');
  return value;
}

function integer(value: unknown) {
  const count = number(value);
  if (!Number.isSafeInteger(count)) throw new Error('Invalid benchmark count');
  return count;
}

function distribution(values: unknown, length: number) {
  if (!Array.isArray(values) || values.length !== length)
    throw new Error('Missing percentile cutoffs');
  const points = values.map(number);
  if (points.some((v, i) => v < (points[i - 1] ?? 0)))
    throw new Error('Unordered percentile cutoffs');
  return points;
}

function reference(band: unknown, cutoffs: unknown): Reference {
  if (!record(band)) throw new Error('Missing benchmark band');
  const anchors = distribution(
    ranks.map((p) => band['p' + p]),
    ranks.length
  );
  const percentiles = cutoffs == null ? undefined : distribution(cutoffs, 101);
  return { anchors, percentiles };
}

function readPhases(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!record(row) || typeof row.phase !== 'string') return [];
    const percentages = [
      row.train_pct,
      row.rest_pct,
      row.race_pct,
      row.recreation_pct,
      row.infirmary_pct,
      row.rainbow_rate_pct
    ];
    const gain = row.avg_stat_gain_per_turn;
    if (typeof gain !== 'number' || !Number.isFinite(gain)) return [];
    if (
      !percentages.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100)
    )
      return [];
    return [{ name: row.phase, percentages, gain }];
  });
}
export function readPaceScenarios(source: unknown) {
  if (!record(source) || source.schema_version !== 1 || !Array.isArray(source.scenarios))
    throw new Error('Invalid training benchmarks');
  const scenarios = new Map<number, PaceScenario>();

  for (const entry of source.scenarios) {
    if (!record(entry) || !Array.isArray(entry.turn_curves))
      throw new Error('Missing scenario benchmarks');
    const id = integer(entry.scenario_id);
    const runs = integer(entry.sample_runs);
    if (!id || scenarios.has(id)) throw new Error('Invalid training scenario');

    const turns = new Map<number, PaceTurn>();
    for (const point of entry.turn_curves) {
      if (
        !record(point) ||
        !record(point.stat_sum) ||
        !Array.isArray(point.stats_p50) ||
        point.stats_p50.length !== 5
      )
        throw new Error('Invalid turn benchmarks');
      const turn = integer(point.turn);
      const samples = integer(point.sample_count);
      if (!turn || turns.has(turn) || samples > runs) throw new Error('Invalid turn sample');
      if (samples < 10 || number(point.stat_sum.p50) === 0) continue;

      turns.set(turn, {
        turn,
        runs: samples,
        stats: reference(point.stat_sum, point.stat_cutoffs),
        median: number(point.stat_sum.p50),
        topTen: number(point.stat_sum.p90),
        medianStats: point.stats_p50.map(number),
        highStats:
          Array.isArray(point.stats_p90) &&
          point.stats_p90.length === 5 &&
          point.stats_p90.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)
            ? point.stats_p90
            : undefined,
        highSp: typeof point.sp_p90 === 'number' && point.sp_p90 >= 0 ? point.sp_p90 : undefined,
        medianFans:
          typeof point.fans_p50 === 'number' && point.fans_p50 >= 0 ? point.fans_p50 : undefined,
        medianSp: number(point.sp_p50),
        medianBonds: number(point.orange_bonds_p50)
      });
    }

    scenarios.set(id, {
      id,
      runs,
      phases: readPhases(entry.phase_benchmarks),
      rating: reference(entry.score_percentiles, entry.rating_cutoffs),
      turns
    });
  }

  return scenarios;
}

export async function fetchPaceScenarios(signal: AbortSignal) {
  const url = '/assets/training/benchmarks.json.gz';
  let data: unknown;
  try {
    data = await fetchJsonResource<unknown>(url, { signal });
  } catch (error) {
    if (signal.aborted || !/(^|\.)uma\.moe$/i.test(location.hostname)) throw error;
    data = await fetchJsonResource<unknown>('https://data.uma.moe/training/benchmarks.json.gz', {
      signal
    });
  }
  return readPaceScenarios(data);
}

// Old publications only have P10 to P99. Reserve 0 and 100 for measured extremes.
export function parseRank(value: number, reference: Reference) {
  const points = reference.percentiles ?? reference.anchors;
  const rank = (index: number) => (reference.percentiles ? index : (ranks[index] ?? 0));
  const first = points[0];
  const last = points.at(-1);
  if (!Number.isFinite(value) || first == null || last == null || first === last) return null;
  if (value < first) return reference.percentiles ? 0 : null;
  if (value > last) return reference.percentiles ? 100 : null;

  const upper = points.findIndex((point) => point >= value);
  const high = points[upper];
  if (high === value) return Math.round((rank(upper) + rank(points.lastIndexOf(value))) / 2);

  const low = points[upper - 1];
  if (low == null || high == null || high <= low) return null;

  const fraction = (value - low) / (high - low);
  const estimate = rank(upper - 1) + fraction * (rank(upper) - rank(upper - 1));
  return Math.max(1, Math.min(99, Math.round(estimate)));
}

// Older benchmarks publish P10 to P99 without the tails of the distribution.
export function ratingBound(rating: number | null | undefined, scenario: PaceScenario | undefined) {
  if (
    rating == null ||
    rating <= 0 ||
    !scenario ||
    scenario.runs < 10 ||
    scenario.rating.percentiles
  )
    return null;

  const low = scenario.rating.anchors[0];
  const high = scenario.rating.anchors.at(-1);
  if (low == null || high == null || low >= high) return null;

  if (rating < low)
    return { label: '<P10', description: 'Below the P10 rating of ' + low.toLocaleString('en-US') };
  if (rating > high)
    return {
      label: '>P99',
      description: 'Above the P99 rating of ' + high.toLocaleString('en-US')
    };

  return null;
}

export function finalStanding(
  rating: number | null | undefined,
  scenario: PaceScenario | undefined
) {
  if (rating == null || rating <= 0 || !scenario || scenario.runs < 10) return null;

  const rank = parseRank(rating, scenario.rating);
  if (rank === null) return null;

  const median = scenario.rating.percentiles?.[50] ?? scenario.rating.anchors[ranks.indexOf(50)];
  const difference = median == null ? null : rating - Math.round(median);
  return { rank, difference, runs: scenario.runs };
}
