<script lang="ts">
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import { percent, rate } from '../../analysis-view';
  import { formatRate } from '../session-insights';
  import { rateClass } from '../session-kpis';
  import {
    average,
    runConditions,
    splitBy,
    spotStruggleAnalysis,
    type UmaRun
  } from './session-uma-records';

  interface Props {
    umaName: string;
    runs: UmaRun[];
    learnedDodgingDanger: boolean;
    neutralWin: number;
  }

  interface BehaviourRow {
    id: string;
    mode: string;
    tone: 'good' | 'bad' | 'neutral';
    triggered?: number;
    total: number;
    avgSeconds?: number;
    subNote?: string;
    winWith?: { wins: number; runs: number };
    winWithout?: { wins: number; runs: number };
  }

  let { umaName, runs, learnedDodgingDanger, neutralWin }: Props = $props();

  const conditions = $derived(runConditions(0));

  const behaviourRows = $derived.by((): BehaviourRow[] => {
    const list: BehaviourRow[] = [];
    const total = runs.length;
    if (total === 0) return list;

    const addConditionMode = (
      id: string,
      mode: string,
      tone: 'good' | 'bad' | 'neutral',
      avgSeconds?: number
    ) => {
      const condition = conditions.find((item) => item.id === id);
      if (!condition) return;
      const split = splitBy(runs, condition);
      list.push({
        id,
        mode,
        tone,
        triggered: split.with.runs,
        total,
        avgSeconds,
        winWith: split.with,
        winWithout: split.without
      });
    };

    const avgRushed = average(runs.filter((run) => run.rushed).map((run) => run.rushedSeconds));
    const avgDuel = average(runs.filter((run) => run.dueled).map((run) => run.duelSeconds));

    addConditionMode('rushed', 'Rushed', 'bad', avgRushed);
    addConditionMode('dueled', 'Final-straight duel', 'good', avgDuel);
    addConditionMode('spot', 'Spot struggle', 'neutral');

    const downhillRuns = runs.filter((run) => run.downhill !== undefined);
    if (downhillRuns.length > 0) {
      const active = downhillRuns.filter((run) => (run.downhill ?? 0) > 0);
      const avgDownhill = average(downhillRuns.map((run) => run.downhill));
      const avgPreLate = average(downhillRuns.map((run) => run.downhillPreLate));
      list.push({
        id: 'downhill',
        mode: 'Downhill',
        tone: 'good',
        triggered: active.length,
        total: downhillRuns.length,
        avgSeconds: avgDownhill,
        subNote:
          avgPreLate !== undefined && (avgDownhill ?? 0) > 0
            ? `${avgPreLate.toFixed(1)}s pre-late`
            : undefined
      });
    }

    const paceUpRuns = runs.filter((run) => run.paceUp !== undefined);
    if (paceUpRuns.length > 0) {
      const active = paceUpRuns.filter((run) => (run.paceUp ?? 0) > 0);
      list.push({
        id: 'pace-up',
        mode: 'Pace up / Overtake',
        tone: 'good',
        triggered: active.length,
        total: paceUpRuns.length,
        avgSeconds: average(paceUpRuns.map((run) => run.paceUp))
      });
    }

    const paceDownRuns = runs.filter((run) => run.paceDown !== undefined);
    if (paceDownRuns.length > 0) {
      const active = paceDownRuns.filter((run) => (run.paceDown ?? 0) > 0);
      list.push({
        id: 'pace-down',
        mode: 'Pace down',
        tone: 'neutral',
        triggered: active.length,
        total: paceDownRuns.length,
        avgSeconds: average(paceDownRuns.map((run) => run.paceDown))
      });
    }

    return list;
  });

  const spotSplits = $derived(
    spotStruggleAnalysis(runs, learnedDodgingDanger).filter((row) => row.id !== 'overall')
  );

  const columns: TableColumn[] = [
    { key: 'mode', label: 'Mode', sortable: false },
    { key: 'runs', label: 'Rate', numeric: true, sortable: false },
    { key: 'avg', label: 'Avg. time', numeric: true, sortable: false },
    { key: 'winWith', label: 'Win with', numeric: true, sortable: false },
    { key: 'winWithout', label: 'Win without', numeric: true, sortable: false }
  ];

  const tableRows = $derived(
    behaviourRows.map((row) => ({
      id: row.id,
      mode: row.mode,
      runs: row.triggered ?? 0,
      avg: row.avgSeconds ?? '-',
      winWith: row.winWith?.runs ? rate(row.winWith.wins, row.winWith.runs) : '-',
      winWithout: row.winWithout?.runs ? rate(row.winWithout.wins, row.winWithout.runs) : '-'
    }))
  );
</script>

<section
  class="report-block report-card behaviour-report"
  aria-label="Race behaviour"
>
  <header class="section-heading">
    <h3>
      Race behaviour
      <small>{runs.length} {runs.length === 1 ? 'run' : 'runs'}</small>
    </h3>
  </header>

  <DataTable
    plain
    compact
    caption={umaName + ' race behaviour'}
    rows={tableRows}
    rowKey="id"
    {columns}
  >
    {#snippet cell(row, column)}
      {@const item = behaviourRows.find((entry) => entry.id === row.id)}
      {#if !item}
        {row[column.key]}
      {:else if column.key === 'mode'}
        <span class="mode-label">{item.mode}</span>
        {#if item.subNote}
          <small>{item.subNote}</small>
        {/if}
      {:else if column.key === 'runs'}
        {#if item.triggered !== undefined}
          <span
            class="mode-rate"
            class:bad={item.tone === 'bad' && item.triggered > 0}
            class:good={item.tone === 'good' && item.triggered > 0}
          >
            {formatRate(rate(item.triggered, item.total))}
          </span>
          <small>{item.triggered}/{item.total}</small>
        {:else}
          -
        {/if}
      {:else if column.key === 'avg'}
        {#if item.avgSeconds !== undefined}
          <span
            class="duration"
            class:good={item.tone === 'good' && item.avgSeconds > 0}
            class:bad={item.tone === 'bad' && item.avgSeconds > 0}
          >
            {item.avgSeconds.toFixed(1)} s
          </span>
        {:else}
          <span class="muted">-</span>
        {/if}
      {:else if column.key === 'winWith'}
        {#if item.winWith && item.winWith.runs > 0}
          <strong
            class={rateClass(
              rate(item.winWith.wins, item.winWith.runs),
              item.winWith.runs,
              neutralWin
            )}
          >
            {percent(item.winWith.wins, item.winWith.runs)}
          </strong>
          <small>{item.winWith.wins}/{item.winWith.runs}</small>
        {:else}
          <span class="muted">-</span>
        {/if}
      {:else if column.key === 'winWithout'}
        {#if item.winWithout && item.winWithout.runs > 0}
          <strong
            class={rateClass(
              rate(item.winWithout.wins, item.winWithout.runs),
              item.winWithout.runs,
              neutralWin
            )}
          >
            {percent(item.winWithout.wins, item.winWithout.runs)}
          </strong>
          <small>{item.winWithout.wins}/{item.winWithout.runs}</small>
        {:else}
          <span class="muted">-</span>
        {/if}
      {:else}
        {row[column.key]}
      {/if}
    {/snippet}
  </DataTable>

  {#if spotSplits.length > 0}
    <div class="spot-splits">
      <h4>Spot struggle with Dodging Danger</h4>
      <DataTable
        plain
        compact
        caption={umaName + ' Dodging Danger spot struggle split'}
        rows={spotSplits.map((entry) => ({
          id: entry.id,
          label: entry.label,
          rate: entry.rate,
          winWith: entry.winWith?.rate ?? '-',
          winWithout: entry.winWithout?.rate ?? '-'
        }))}
        rowKey="id"
        columns={[
          { key: 'label', label: 'Condition', sortable: false },
          { key: 'rate', label: 'Spot struggle', numeric: true, sortable: false },
          { key: 'winWith', label: 'Win with', numeric: true, sortable: false },
          { key: 'winWithout', label: 'Win without', numeric: true, sortable: false }
        ]}
      >
        {#snippet cell(row, column)}
          {@const entry = spotSplits.find((item) => item.id === row.id)}
          {#if !entry}
            {row[column.key]}
          {:else if column.key === 'rate'}
            {formatRate(entry.rate)}
            <small>{entry.triggered}/{entry.runs}</small>
          {:else if column.key === 'winWith'}
            {#if entry.winWith}
              {formatRate(entry.winWith.rate)}
              <small>{entry.winWith.wins}/{entry.winWith.runs}</small>
            {:else}
              <span class="muted">-</span>
            {/if}
          {:else if column.key === 'winWithout'}
            {#if entry.winWithout}
              {formatRate(entry.winWithout.rate)}
              <small>{entry.winWithout.wins}/{entry.winWithout.runs}</small>
            {:else}
              <span class="muted">-</span>
            {/if}
          {:else}
            {row[column.key]}
          {/if}
        {/snippet}
      </DataTable>
    </div>
  {/if}
</section>

<style>
  @import '../../race-analysis/diagnostics/diagnostics-section.css';
  @import '../../race-analysis/diagnostics/report-card.css';
  @import '../../race-analysis/diagnostics/report/report-section.css';

  .mode-label {
    font-weight: 500;
  }
  .mode-rate,
  .duration {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .good {
    color: var(--accent-success);
  }
  .bad {
    color: var(--accent-error);
  }
  .muted {
    color: var(--text-muted);
  }
  .behaviour-report :global(td small) {
    margin-left: 4px;
    color: var(--text-secondary);
    font-size: 10px;
  }
  .spot-splits {
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--border-subtle);
  }
  h4 {
    margin: 0 0 6px;
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 600;
  }
</style>
