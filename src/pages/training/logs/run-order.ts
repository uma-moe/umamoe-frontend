import { scenarioLabel } from '@/lib/game-data/scenarios';
import { effectiveSp } from '../report/effective-sp';
import { ratingBound } from '../turn-pace';
import { statNames } from './compare';
import type { Catalog, RunSummary } from './log-repository';
import { resolveLogScore } from './log-score-state';
import type { LogScores } from './log-scores.svelte';

export const runColumns = [
  'Trainee',
  'Scenario',
  'Rating',
  'Log score',
  ...statNames,
  'Total stats',
  'Effective SP',
  'Support deck',
  'Completed'
] as const;

export type RunColumn = (typeof runColumns)[number];
type ColumnOrder = { column: RunColumn; direction: 'ascending' | 'descending' };
export type RunOrder = { column: 'Newest' } | ColumnOrder;

export interface RunSorting {
  order: RunOrder;
  toggle: (column: RunColumn) => void;
}

export function nextOrder(order: RunOrder, column: RunColumn): ColumnOrder {
  if (order.column === column) {
    return { column, direction: order.direction === 'ascending' ? 'descending' : 'ascending' };
  }

  const alphabetical = column === 'Trainee' || column === 'Scenario' || column === 'Support deck';
  return { column, direction: alphabetical ? 'ascending' : 'descending' };
}

export function orderIndicator(order: RunOrder, column: RunColumn) {
  if (column !== order.column) return '↕';
  return order.direction === 'ascending' ? '↑' : '↓';
}

interface RunSortData {
  catalog: Pick<Catalog, 'characters' | 'supports' | 'skills'>;
  scores: Pick<LogScores, 'scenario'>;
}

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function logScoreKey(run: RunSummary, scores: RunSortData['scores']) {
  if (run.unfinished || run.score == null) return null;

  const example = run.key.startsWith('example.');
  const scenario = scores.scenario(run.scenario, example).scenario;
  const resolved = resolveLogScore({ score: run.score, scenario, stored: run, example });
  if (resolved) return resolved.rank;

  // Keep the two open-ended buckets together just outside the published anchors.
  const bound = ratingBound(run.score, scenario);
  if (!bound) return null;
  return bound.label === '<P10' ? 9.5 : 99.5;
}

function sortValue(run: RunSummary, column: RunColumn, { catalog, scores }: RunSortData) {
  switch (column) {
    case 'Trainee': {
      const trainee = run.card == null ? undefined : catalog.characters.get(run.card);
      return [trainee?.name ?? run.fallback, trainee?.subtitle].join(' ');
    }
    case 'Scenario':
      return scenarioLabel(run.scenario) ?? 'Scenario ' + run.scenario;
    case 'Rating':
      return run.score;
    case 'Log score':
      return logScoreKey(run, scores);
    case 'Total stats':
      return run.stats?.reduce((sum, stat) => sum + stat, 0);
    case 'Effective SP':
      return effectiveSp(catalog.skills, run.skillIds);
    case 'Support deck':
      if (!run.deck.length) return null;
      return run.deck
        .map(({ id }) => catalog.supports.get(id)?.name ?? 'Support #' + id)
        .sort(byName.compare)
        .join(' / ');
    case 'Completed': {
      const timestamp = run.date ? Date.parse(run.date) : NaN;
      return Number.isFinite(timestamp) ? timestamp : null;
    }
    default:
      return run.stats?.[statNames.indexOf(column)];
  }
}

export function orderedRuns(rows: RunSummary[], order: RunOrder, data: RunSortData) {
  if (order.column === 'Newest') return rows;

  const direction = order.direction === 'ascending' ? 1 : -1;
  return rows
    .map((run) => ({ run, value: sortValue(run, order.column, data) }))
    .sort(({ value: left }, { value: right }) => {
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;

      if (typeof left === 'number' && typeof right === 'number') return direction * (left - right);
      return direction * byName.compare(String(left), String(right));
    })
    .map(({ run }) => run);
}
