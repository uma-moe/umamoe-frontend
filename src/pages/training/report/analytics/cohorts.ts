import { scenarioLogo, umaOutfitIcon } from '@/lib/game-assets/art-links';
import type { CharacterData } from '@/lib/game-data/characters';
import { scenarioLabel } from '@/lib/game-data/scenarios';
import { ranks, type Benchmark, type Measure } from '../benchmarks';

export const number = (value: number) => value.toLocaleString('en-US');
export const signed = (value: number) => (value > 0 ? '+' : '') + number(value);

export function positiveId(value: unknown) {
  if (typeof value === 'string') {
    if (!/^\d+$/.test(value)) return null;
  } else if (typeof value !== 'number') {
    return null;
  }

  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function describeCohorts(data: Benchmark[], characters: ReadonlyMap<number, CharacterData>) {
  const groups = data.map((row) => {
    const scenarioName = scenarioLabel(row.scenario) ?? 'Scenario ' + row.scenario;
    const uma = row.card === null ? undefined : characters.get(row.card);
    let name = scenarioName;
    if (row.card !== null) name = uma?.name ?? 'Trainee #' + row.card;

    const outfit = uma?.subtitle || '';
    const subtitle = [outfit, scenarioName].filter(Boolean).join(' / ');
    const image =
      row.card === null ? scenarioLogo(row.scenario) : umaOutfitIcon(row.card, 'normal');
    const label = row.card === null ? name : name + ' / ' + subtitle;
    const key = row.scenario + '/' + (row.card ?? 'all');

    return { ...row, key, label, name, outfit, image, scenarioName };
  });

  return groups.sort((a, b) => b.runs - a.runs || a.label.localeCompare(b.label));
}

export type Cohort = ReturnType<typeof describeCohorts>[number];
export interface Focus {
  scenario: number | null;
  card: number | null;
}

export function comparisonGroups(groups: Cohort[], focus: Focus, compareKey: string) {
  const scenarios = groups.filter((row) => row.card === null);
  const scope = scenarios.find((row) => row.scenario === focus.scenario);
  const exact = groups.find(
    (row) => row.card === focus.card && (focus.scenario === null || row.scenario === focus.scenario)
  );

  const main = exact ?? scope;
  const baseline = scenarios.find((row) => row.scenario === main?.scenario && row !== main);
  const selected = groups.find((row) => row.key === compareKey && row !== main);
  const alternate = groups.find((row) => row.scenario === main?.scenario && row !== main);
  const otherScenario = scenarios.find((row) => row !== main);
  const unavailable = focus.card !== null && !exact;
  const defaultComparison = unavailable ? undefined : (baseline ?? otherScenario ?? alternate);

  return { main, comparison: selected ?? defaultComparison, scenarios, unavailable };
}

export function distribution(group: Cohort, measure: Measure) {
  const scores = measure === 'Rating' ? group.scores : group.builds[measure];
  if (!scores) return null;

  let runs = group.statSamples;
  if (measure === 'Rating') runs = group.runs;
  if (measure === 'Effective SP') runs = group.spSamples;

  return { group, scores, runs };
}

export type Distribution = NonNullable<ReturnType<typeof distribution>>;
type Cutoffs = Pick<Distribution, 'scores'>;

export function cutoffPosition(row: Cutoffs, value: number) {
  // Equal cutoffs share the highest reached percentile.
  const next = row.scores.findIndex((cutoff) => cutoff > value);
  const median = row.scores[2] ?? 0;
  const difference = value - median;
  if (next === -1) return { band: 'P99+', difference, next: null };

  const reached = ranks[next - 1];
  const target = ranks[next];
  const band = reached == null ? 'Below P' + target : 'P' + reached + ' to P' + target;
  return {
    band,
    difference,
    next: { rank: target, gap: (row.scores[next] ?? 0) - value }
  };
}

export function buildBand(row: Cutoffs, value: number) {
  const first = row.scores.indexOf(value);
  const last = row.scores.lastIndexOf(value);
  if (first >= 0) {
    if (first === last) return 'P' + ranks[first];

    return 'P' + ranks[first] + '-' + ranks[last];
  }

  const next = row.scores.findIndex((cutoff) => cutoff > value);
  if (next < 0) return 'P99+';
  if (next === 0) return '<P10';

  return 'P' + ranks[next - 1] + '-' + ranks[next];
}

export function distributionScale(groups: readonly Cutoffs[]) {
  let min = Infinity;
  let max = -Infinity;

  for (const row of groups) {
    min = Math.min(min, row.scores[0] ?? 0);
    max = Math.max(max, row.scores.at(-1) ?? 0);
  }

  return (value: number) => (max > min ? (100 * (value - min)) / (max - min) : 50);
}

export function percent(value: number | null) {
  return value == null ? '-' : (value * 100).toFixed(1) + '%';
}

export function sortOptions(measure: Measure) {
  const options = [
    { label: 'Most runs', value: 'runs' },
    { label: 'Median', value: 'median' },
    { label: 'P90', value: 'high' },
    { label: 'P99', value: 'peak' },
    { label: 'P90 above median', value: 'spread' }
  ];
  if (measure !== 'Rating') return options;

  return [
    ...options,
    { label: 'Runs per trainer', value: 'volume' },
    { label: 'Median stats', value: 'stats' }
  ];
}

export function metric(row: Distribution, order: string) {
  switch (order) {
    case 'stats':
      return row.group.stats;
    case 'median':
      return row.scores[2] ?? null;
    case 'high':
      return row.scores[4] ?? null;
    case 'peak':
      return row.scores[5] ?? null;
    case 'spread':
      return (row.scores[4] ?? 0) - (row.scores[2] ?? 0);
    case 'volume':
      return row.runs / row.group.trainers;
    default:
      return row.runs;
  }
}

export function reportQuery(row: Benchmark, region: string, mode: string) {
  const params = new URLSearchParams({ scenario: String(row.scenario), region, mode });
  if (row.card !== null) params.set('card', String(row.card));
  return params.toString();
}
