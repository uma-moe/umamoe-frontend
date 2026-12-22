import type { TrainingRunRow } from '@/pages/companion/companion-repository';
import {
  pageSize,
  summarizeLog,
  type Catalog,
  type RunSummary
} from '@/pages/training/logs/log-repository';
import type { LogScores } from '@/pages/training/logs/log-scores.svelte';
import {
  orderedRuns,
  orderIndicator,
  runColumns,
  type RunOrder
} from '@/pages/training/logs/run-order';
import { recordLabel } from '../../records/records-data';

export function historyRun(run: TrainingRunRow, account: string): RunSummary {
  return summarizeLog(
    {
      ...run,
      reference: run.run_id,
      name: recordLabel(run.run_mode),
      turn_count: run.turn_count ?? 0,
      talent_level: run.summary_metrics?.talent_level,
      final_skill_ids: run.summary_metrics?.final_skill_ids
    },
    { kind: 'owner', account }
  );
}

export function orderOptions(order: RunOrder) {
  const options = runColumns.map((column) => {
    const active = order.column === column;
    const label = active ? column + ' ' + orderIndicator(order, column) : column;

    return {
      value: column,
      label,
      description: active ? 'Select again to reverse' : undefined
    };
  });

  return [{ value: 'Newest', label: 'Newest' }, ...options];
}

interface PageOptions {
  rows: RunSummary[];
  catalog: Pick<Catalog, 'characters' | 'supports' | 'skills'>;
  scores: LogScores;
  search: string;
  sort: RunOrder;
}

export function runsOnPage({ rows, catalog, scores, search, sort }: PageOptions) {
  // The extra row only indicates whether the server has another page.
  const page = rows.slice(0, pageSize);
  const query = search.trim().toLowerCase();
  const matches = !query
    ? page
    : page.filter((run) => {
        const trainee = run.card == null ? undefined : catalog.characters.get(run.card);
        const name = trainee?.name ?? run.fallback;
        return [name, trainee?.subtitle].join(' ').toLowerCase().includes(query);
      });

  return orderedRuns(matches, sort, { catalog, scores });
}
