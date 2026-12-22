<script lang="ts">
  import { fitScenarioLogo } from '@/lib/game-assets/fit-scenario-logo';
  import DataTable from '@/components/data/DataTable.svelte';
  import Icon from '@/components/Icon.svelte';
  import { scenarioLogo } from '@/lib/game-assets/art-links';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import type {
    AnalyticsSummaryResponse,
    RunListFilters
  } from '@/pages/companion/companion-repository';
  import { recordDate, recordLabel } from '../../records/records-data';

  let {
    analytics,
    filter
  }: {
    analytics: AnalyticsSummaryResponse;
    filter: (filters: RunListFilters) => void;
  } = $props();

  const rows = $derived(
    [...analytics.manual, ...analytics.independent].map((row) => ({
      id: row.scenario_id,
      scenario: scenarioLabel(row.scenario_id) ?? 'Scenario #' + row.scenario_id,
      mode: recordLabel(row.run_mode),
      runMode: row.run_mode,
      count: row.run_count,
      best: row.best_rank_score,
      average: Math.round(row.avg_rank_score),
      sparks: row.total_sparks_3star ?? '-',
      last: row.last_run_at ?? ''
    }))
  );

  function select(row: Record<string, string | number>) {
    if (typeof row.id !== 'number') return;
    if (row.runMode !== 'manual' && row.runMode !== 'independent') return;

    filter({ scenario_id: row.id, run_mode: row.runMode });
  }
</script>

<div class="totals">
  <DataTable
    compact
    plain
    pinnedColumns={1}
    caption="Training by scenario"
    emptyMessage="No scenario totals yet."
    columns={[
      { key: 'scenario', label: 'Scenario' },
      { key: 'mode', label: 'Mode', priority: 'secondary' },
      { key: 'count', label: 'Runs', numeric: true, sortable: true },
      { key: 'best', label: 'Best rating', short: 'Best', numeric: true, sortable: true },
      { key: 'average', label: 'Avg. rating', short: 'Avg.', numeric: true, sortable: true },
      { key: 'sparks', label: '3★ sparks', short: '3★', numeric: true, priority: 'secondary' },
      { key: 'last', label: 'Latest run', numeric: true, priority: 'secondary' }
    ]}
    {rows}
    onrowclick={select}
  >
    {#snippet cell(row, column)}
      {#if column.key === 'scenario'}
        <button
          type="button"
          aria-label={'Show ' + row.mode + ' runs in ' + row.scenario}
          onclick={() => select(row)}
        >
          <img
            onload={fitScenarioLogo}
            src={scenarioLogo(Number(row.id))}
            alt=""
            width="32"
            height="26"
          />
          <span>
            {row.scenario}
            <small>{row.mode}</small>
          </span>
          <Icon
            name="arrow-right"
            size={14}
          />
        </button>
      {:else if column.key === 'last'}
        {row.last ? recordDate(String(row.last)) : '-'}
      {:else}
        {row[column.key]?.toLocaleString('en-US') ?? '-'}
      {/if}
    {/snippet}
  </DataTable>
</div>

<style>
  button {
    display: flex;
    align-items: center;
    color: var(--color-accent);
    background: transparent;
    border: 0;
    font: inherit;
    text-align: left;
    gap: var(--space-2);
    font-weight: 650;
    cursor: pointer;
    padding: 0;
  }
  button:hover span,
  button:focus-visible span {
    text-decoration: underline;
  }
  img {
    --logo-height: 30px;
    flex: none;
    width: auto;
    max-width: 46px;
    height: var(--logo-height);
    object-fit: contain;
  }
  small {
    display: none;
  }
  @media (max-width: 520px) {
    small {
      display: block;
      font-size: var(--font-xs);
      font-weight: 400;
      color: var(--text-secondary);
    }
    img {
      --logo-height: 24px;
      max-width: 32px;
    }
    button span {
      white-space: normal;
    }
    button {
      gap: var(--space-1);
    }
  }
  @container (max-width:400px) {
    .totals :global(.table-wrap.compact :is(th, td)) {
      font-size: var(--font-xs);
      padding-inline: 3px;
    }
  }
</style>
