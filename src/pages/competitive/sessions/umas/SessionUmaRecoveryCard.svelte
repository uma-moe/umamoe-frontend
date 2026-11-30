<script lang="ts">
  import { hpRemainingColor } from '@/lib/race/replay/race-display';
  import { formatRate } from '../session-insights';
  import { rateClass } from '../session-kpis';
  import {
    recoveryScenarios,
    summarizeScenarioRuns,
    type RecoveryNaming,
    type RecoveryScenarioRow,
    type UmaRun
  } from './session-uma-records';
  import { theme } from '@/stores/theme';

  type SortKey =
    | 'label'
    | 'runs'
    | 'winRate'
    | 'fullSpurtRate'
    | 'survivalRate'
    | 'avgDelay'
    | 'avgSpareHp'
    | 'avgFinalHp';

  interface Props {
    umaName: string;
    runs: UmaRun[];
    neutralWin: number;
    survivalTolerance: number;
    /** Whether a scenario also tells runs apart by their debuff count and whether she rushed. */
    countDebuffs?: boolean;
    /** How many scenarios show before the list scrolls; every scenario shows when unset. */
    visibleRows?: number;
    /** Scenarios named by count are short, so the table drops columns instead of scrolling sideways. */
    naming?: RecoveryNaming;
    selectedKey?: string;
    onselect?: (scenarioKey: string | undefined) => void;
  }

  let {
    umaName,
    runs,
    neutralWin,
    survivalTolerance,
    countDebuffs = true,
    visibleRows,
    naming = 'skills',
    selectedKey,
    onselect
  }: Props = $props();

  /** Height of one scenario row and of the heading row, which the scrolling list is sized from. */
  const ROW_HEIGHT = 30;
  const HEADING_HEIGHT = 30;

  let sortKey = $state<SortKey | ''>('');
  let sortDirection = $state<'ascending' | 'descending'>('descending');

  const scenarios = $derived(
    recoveryScenarios(runs, { survivalTolerance, includeDebuffs: countDebuffs, naming })
  );

  // The summary row and the scenarios above the fold stay in view; the rarer ones scroll.
  const listHeight = $derived(
    visibleRows !== undefined && scenarios.length > visibleRows
      ? HEADING_HEIGHT + (visibleRows + 1) * ROW_HEIGHT
      : undefined
  );
  const hasMultiple = $derived(scenarios.length > 1);
  const hasCheckHp = $derived(scenarios.some((scenario) => scenario.avgSpareHp !== undefined));

  const allRunsRow = $derived(
    hasMultiple
      ? summarizeScenarioRuns(
          {
            key: '__all__',
            label: 'All runs',
            recoveryLabel: 'All runs',
            drains: 0,
            rushed: false
          },
          runs,
          runs.length,
          survivalTolerance
        )
      : undefined
  );

  const sortedScenarios = $derived.by(() => {
    if (!sortKey) return scenarios;
    const key = sortKey;

    return [...scenarios].sort((left, right) => {
      if (key === 'label') {
        const result = left.label.localeCompare(right.label, undefined, {
          numeric: true,
          sensitivity: 'base'
        });
        return sortDirection === 'ascending' ? result : -result;
      }

      const av = left[key];
      const bv = right[key];
      if (av === undefined) return bv === undefined ? 0 : 1;
      if (bv === undefined) return -1;

      return sortDirection === 'ascending' ? av - bv : bv - av;
    });
  });

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      sortDirection = sortDirection === 'ascending' ? 'descending' : 'ascending';
    } else {
      sortKey = key;
      sortDirection = key === 'label' ? 'ascending' : 'descending';
    }
  }

  function sortIndicator(key: SortKey): string {
    if (sortKey !== key) return '↕';
    return sortDirection === 'ascending' ? '↑' : '↓';
  }

  function ariaSort(key: SortKey): 'ascending' | 'descending' | 'none' {
    return sortKey === key ? sortDirection : 'none';
  }

  function chooseRow(key: string | undefined) {
    if (!hasMultiple) return;
    onselect?.(selectedKey === key ? undefined : key);
  }

  function handleRowClick(event: MouseEvent, key: string | undefined) {
    if (!hasMultiple) return;
    if (
      event.target instanceof Element &&
      event.target.closest('button,a,input,select,textarea,summary')
    ) {
      return;
    }

    chooseRow(key);
  }
</script>

{#snippet scenarioRow(scenario: RecoveryScenarioRow, isSummary: boolean)}
  {@const isSelected =
    hasMultiple && (isSummary ? selectedKey === undefined : selectedKey === scenario.key)}
  {@const rowTargetKey = isSummary ? undefined : scenario.key}
  {@const mutedRecovery =
    !isSummary &&
    scenario.recoveryLabel === 'No recoveries' &&
    (scenario.drains > 0 || scenario.rushed)}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions (The button in the first cell supplies keyboard interaction while preserving table semantics.) -->
  <tr
    class:interactive={hasMultiple}
    class:summary-row={isSummary}
    class:selected={isSelected}
    onclick={(event) => handleRowClick(event, rowTargetKey)}
  >
    <td class="scenario-cell">
      {#if hasMultiple}
        <button
          type="button"
          class="scenario-pick"
          class:selected={isSelected}
          aria-pressed={isSelected}
          onclick={() => chooseRow(rowTargetKey)}
        >
          <span
            class="row-radio"
            aria-hidden="true"
          ></span>
          <span
            class="recovery-text"
            class:summary-label={isSummary}
            class:muted-recovery={mutedRecovery}
            title={scenario.detail}
          >
            {scenario.recoveryLabel}
          </span>
          {#if scenario.drains > 0}
            <span class="scenario-tag drain">
              {scenario.drains}
              {scenario.drains === 1 ? 'drain' : 'drains'}
            </span>
          {/if}
          {#if scenario.rushed}
            <span class="scenario-tag rushed">Rushed</span>
          {/if}
        </button>
      {:else}
        <span class="scenario-static">
          <span
            class="recovery-text"
            class:muted-recovery={mutedRecovery}
            title={scenario.detail}
          >
            {scenario.recoveryLabel}
          </span>
          {#if scenario.drains > 0}
            <span class="scenario-tag drain">
              {scenario.drains}
              {scenario.drains === 1 ? 'drain' : 'drains'}
            </span>
          {/if}
          {#if scenario.rushed}
            <span class="scenario-tag rushed">Rushed</span>
          {/if}
        </span>
      {/if}
    </td>
    <td class="numeric">
      <strong>{scenario.runs}</strong>
      <small>{Math.round(scenario.share)}%</small>
    </td>
    <td class="numeric">
      <strong class={rateClass(scenario.winRate, scenario.runs, neutralWin)}>
        {formatRate(scenario.winRate)}
      </strong>
      <small>{scenario.wins}/{scenario.runs}</small>
    </td>
    <td class="numeric">
      {#if scenario.fullSpurtRate !== undefined}
        <strong style:color={hpRemainingColor(scenario.fullSpurtRate, $theme === 'dark')}>
          {formatRate(scenario.fullSpurtRate)}
        </strong>
      {:else}
        <span class="muted">-</span>
      {/if}
    </td>
    <td class="numeric">
      {#if scenario.survivalRate !== undefined}
        <strong style:color={hpRemainingColor(scenario.survivalRate, $theme === 'dark')}>
          {formatRate(scenario.survivalRate)}
        </strong>
      {:else}
        <span class="muted">-</span>
      {/if}
    </td>
    <td class="numeric delay">
      {#if scenario.avgDelay !== undefined}
        <span class:negative={scenario.avgDelay >= 3}>
          {scenario.avgDelay.toFixed(1)} m
        </span>
      {:else}
        <span class="muted">-</span>
      {/if}
    </td>
    {#if hasCheckHp}
      <td class="numeric spare">
        {#if scenario.avgSpareHp !== undefined}
          <span class={scenario.avgSpareHp >= 0 ? 'positive' : 'negative'}>
            {scenario.avgSpareHp >= 0 ? '+' : ''}{Math.round(scenario.avgSpareHp).toLocaleString()}
          </span>
        {:else}
          <span class="muted">-</span>
        {/if}
      </td>
    {/if}
    <td class="numeric finish-hp">
      {#if scenario.avgFinalHp !== undefined}
        <strong class={scenario.avgFinalHp > 0 ? 'positive' : 'negative'}>
          {Math.round(scenario.avgFinalHp).toLocaleString()}
        </strong>
      {:else}
        <span class="muted">-</span>
      {/if}
    </td>
  </tr>
{/snippet}

<div
  class="recovery-section"
  class:fitted={naming === 'count'}
>
  <header class="recovery-heading">
    <h4>
      Recovery scenarios
      {#if hasMultiple}
        <small>Select a row to inspect its HP curve</small>
      {/if}
    </h4>
  </header>

  <div
    class="scenario-table-wrap"
    class:scrolling={listHeight !== undefined}
    style:max-height={listHeight === undefined ? undefined : listHeight + 'px'}
  >
    <table class="scenario-table">
      <caption class="sr-only">{umaName} recovery scenarios</caption>
      <thead>
        <tr>
          <th
            scope="col"
            aria-sort={ariaSort('label')}
          >
            <button
              type="button"
              class="sort"
              onclick={() => toggleSort('label')}
            >
              Scenario
              <span
                class="sort-arrow"
                aria-hidden="true"
              >
                {sortIndicator('label')}
              </span>
            </button>
          </th>
          <th
            scope="col"
            class="numeric"
            aria-sort={ariaSort('runs')}
          >
            <button
              type="button"
              class="sort"
              onclick={() => toggleSort('runs')}
            >
              Runs
              <span
                class="sort-arrow"
                aria-hidden="true"
              >
                {sortIndicator('runs')}
              </span>
            </button>
          </th>
          <th
            scope="col"
            class="numeric"
            aria-sort={ariaSort('winRate')}
          >
            <button
              type="button"
              class="sort"
              onclick={() => toggleSort('winRate')}
            >
              Win
              <span
                class="sort-arrow"
                aria-hidden="true"
              >
                {sortIndicator('winRate')}
              </span>
            </button>
          </th>
          <th
            scope="col"
            class="numeric"
            aria-sort={ariaSort('fullSpurtRate')}
          >
            <button
              type="button"
              class="sort"
              onclick={() => toggleSort('fullSpurtRate')}
            >
              Spurt
              <span
                class="sort-arrow"
                aria-hidden="true"
              >
                {sortIndicator('fullSpurtRate')}
              </span>
            </button>
          </th>
          <th
            scope="col"
            class="numeric"
            aria-sort={ariaSort('survivalRate')}
          >
            <button
              type="button"
              class="sort"
              onclick={() => toggleSort('survivalRate')}
            >
              Survived
              <span
                class="sort-arrow"
                aria-hidden="true"
              >
                {sortIndicator('survivalRate')}
              </span>
            </button>
          </th>
          <th
            scope="col"
            class="numeric delay"
            aria-sort={ariaSort('avgDelay')}
          >
            <button
              type="button"
              class="sort"
              onclick={() => toggleSort('avgDelay')}
            >
              Delay
              <span
                class="sort-arrow"
                aria-hidden="true"
              >
                {sortIndicator('avgDelay')}
              </span>
            </button>
          </th>
          {#if hasCheckHp}
            <th
              scope="col"
              class="numeric spare"
              aria-sort={ariaSort('avgSpareHp')}
            >
              <button
                type="button"
                class="sort"
                onclick={() => toggleSort('avgSpareHp')}
              >
                Spare HP
                <span
                  class="sort-arrow"
                  aria-hidden="true"
                >
                  {sortIndicator('avgSpareHp')}
                </span>
              </button>
            </th>
          {/if}
          <th
            scope="col"
            class="numeric finish-hp"
            aria-sort={ariaSort('avgFinalHp')}
          >
            <button
              type="button"
              class="sort"
              onclick={() => toggleSort('avgFinalHp')}
            >
              Finish HP
              <span
                class="sort-arrow"
                aria-hidden="true"
              >
                {sortIndicator('avgFinalHp')}
              </span>
            </button>
          </th>
        </tr>
      </thead>
      <tbody>
        {#if allRunsRow}
          {@render scenarioRow(allRunsRow, true)}
        {/if}
        {#each sortedScenarios as scenario (scenario.key)}
          {@render scenarioRow(scenario, false)}
        {:else}
          <tr>
            <td
              colspan={hasCheckHp ? 8 : 7}
              class="empty"
            >
              No recovery scenarios recorded.
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>

<style>
  .recovery-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--border-subtle);
    min-width: 0;
  }
  .recovery-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    min-height: 20px;
  }
  .recovery-heading h4 {
    display: inline-flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0;
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 600;
  }
  .recovery-heading h4 small {
    color: var(--text-muted);
    font-size: 10px;
    font-weight: 400;
  }
  .scenario-table-wrap {
    max-width: 100%;
    overflow-x: auto;
  }
  /* A fitted table gives up its least-read columns as the card narrows, so it never scrolls sideways. */
  .recovery-section.fitted {
    container-type: inline-size;
  }
  .fitted .scenario-table-wrap {
    overflow-x: hidden;
  }
  @container (max-width: 640px) {
    .fitted .delay,
    .fitted .spare {
      display: none;
    }
  }
  @container (max-width: 440px) {
    .fitted .finish-hp {
      display: none;
    }
    .fitted .scenario-table td small {
      display: none;
    }
  }
  .scenario-table-wrap.scrolling {
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
  }
  .scrolling .scenario-table thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--card-surface-bg);
  }
  .scenario-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .scenario-table th,
  .scenario-table td {
    padding: 3px 6px;
    border-bottom: 1px solid var(--border-subtle);
    text-align: left;
    white-space: nowrap;
  }
  .scenario-table th {
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 500;
    background: var(--color-surface-2);
  }
  .scenario-table th:first-child {
    border-radius: 4px 0 0 0;
  }
  .scenario-table th:last-child {
    border-radius: 0 4px 0 0;
  }
  .scenario-table td {
    height: 30px;
    box-sizing: border-box;
  }
  .scenario-table tbody tr:last-child td {
    border-bottom: 0;
  }
  .scenario-table tbody tr.summary-row td {
    border-bottom-color: var(--border-primary);
  }
  .scenario-table tbody tr.interactive {
    cursor: pointer;
    transition: background-color 120ms ease;
  }
  .scenario-table tbody tr.interactive:hover {
    background: color-mix(in srgb, var(--color-surface-2) 85%, transparent);
  }
  .scenario-table tbody tr.interactive:hover td:first-child {
    box-shadow: inset 2px 0 color-mix(in srgb, var(--accent-primary) 55%, transparent);
  }
  .scenario-table tbody tr.interactive:hover .row-radio {
    border-color: var(--accent-primary);
  }
  .scenario-table tbody tr.interactive:hover .recovery-text {
    color: var(--text-primary);
  }
  .scenario-table tbody tr.selected {
    background: var(--color-accent-soft);
  }
  .scenario-table tbody tr.selected td:first-child {
    box-shadow: inset 2px 0 var(--accent-primary);
  }
  .numeric {
    text-align: right;
  }
  .sort {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 22px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .sort:hover {
    color: var(--text-primary);
  }
  .sort-arrow {
    opacity: 0.45;
    font-size: 10px;
  }
  th[aria-sort='ascending'],
  th[aria-sort='descending'] {
    color: var(--accent-primary);
  }
  .scenario-pick,
  .scenario-static {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
  }
  .scenario-pick {
    width: 100%;
    cursor: pointer;
  }
  .row-radio {
    flex: none;
    width: 11px;
    height: 11px;
    box-sizing: border-box;
    border: 1.5px solid var(--border-secondary);
    border-radius: 50%;
    background: transparent;
    transition:
      border-color 120ms ease,
      background-color 120ms ease,
      box-shadow 120ms ease;
  }
  .scenario-pick.selected .row-radio {
    border-color: var(--accent-primary);
    background: var(--accent-primary);
    box-shadow: inset 0 0 0 2px var(--color-surface-1);
  }
  .scenario-pick:focus-visible {
    outline: 2px solid var(--accent-primary);
    outline-offset: 2px;
    border-radius: 3px;
  }
  .scenario-pick.selected .recovery-text {
    color: var(--accent-primary);
  }
  .recovery-text {
    font-weight: 500;
  }
  .summary-label {
    font-weight: 650;
  }
  .muted-recovery {
    color: var(--text-secondary);
    font-weight: 400;
  }
  .scenario-tag {
    display: inline-flex;
    align-items: center;
    padding: 1px 5px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: 600;
    line-height: 1.3;
  }
  .scenario-tag.drain {
    background: color-mix(in srgb, var(--accent-error) 14%, transparent);
    color: var(--accent-error);
  }
  .scenario-tag.rushed {
    background: color-mix(in srgb, var(--accent-warning) 16%, transparent);
    color: var(--accent-warning);
  }
  .scenario-table td small {
    margin-left: 4px;
    color: var(--text-secondary);
    font-size: 10px;
    font-weight: 400;
  }
  .positive {
    color: var(--accent-success);
  }
  .negative {
    color: var(--accent-error);
  }
  .muted {
    color: var(--text-muted);
  }
  .empty {
    padding: 16px;
    color: var(--text-muted);
    text-align: center;
  }
</style>
