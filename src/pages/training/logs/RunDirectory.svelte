<script lang="ts">
  import { SvelteMap } from 'svelte/reactivity';
  import RunSharing from '../RunSharing.svelte';
  import type { SavedRunShare } from '../run-sharing';
  import type { Snippet } from 'svelte';
  import {
    nextOrder,
    orderedRuns,
    type RunColumn,
    type RunOrder,
    type RunSorting
  } from './run-order';
  import type { LogScores } from './log-scores.svelte';
  import RunLine from './RunLine.svelte';
  import type { Catalog, RunSummary } from './log-repository';

  interface Props {
    catalog: Pick<Catalog, 'characters' | 'supports' | 'skills'>;
    runs: RunSummary[];
    scores: LogScores;
    profileHistory?: boolean;
    sorting?: RunSorting;
    selectedKey?: string;
    comparisonScore?: number | null;
    actions: Snippet<[RunSummary, string]>;
  }
  let {
    catalog,
    runs,
    scores,
    profileHistory,
    sorting,
    selectedKey,
    comparisonScore,
    actions
  }: Props = $props();

  const savedShares = new SvelteMap<string, SavedRunShare>();
  const ownerActions = $derived(runs.some((run) => run.sharing !== undefined));
  let pageOrder = $state<RunOrder>({ column: 'Newest' });
  const headers = $derived(sorting ?? { order: pageOrder, toggle: sortPage });
  const displayed = $derived(sorting ? runs : orderedRuns(runs, pageOrder, { catalog, scores }));

  function sortPage(column: RunColumn) {
    pageOrder = nextOrder(pageOrder, column);
  }
</script>

<div class="results">
  <RunLine
    {catalog}
    {ownerActions}
    {profileHistory}
    sorting={headers}
  />
  {#each displayed as item (item.key)}
    {@const name = item.card
      ? (catalog.characters.get(item.card)?.name ?? item.fallback)
      : item.fallback}
    <RunLine
      {catalog}
      {ownerActions}
      {item}
      {scores}
      {profileHistory}
      picked={selectedKey === item.key}
      {comparisonScore}
    >
      {#snippet sharing()}
        {#if item.sharing}
          <RunSharing
            title={name + ' run'}
            run={{ ...item.sharing, ...savedShares.get(item.key) }}
            updated={(share) => savedShares.set(item.key, share)}
          />
        {/if}
      {/snippet}
      {@render actions(item, name)}
    </RunLine>
  {/each}
</div>

<style>
  .results {
    container-type: inline-size;
    margin-inline: calc(-1 * var(--space-3));
  }

  .results:first-child {
    margin-top: calc(-1 * var(--space-3));
    border-top-left-radius: var(--radius-lg);
    border-top-right-radius: var(--radius-lg);
    overflow: clip;
  }

  .results:first-child > :global(.header) {
    border-top: 0;
    position: sticky;
    top: calc(var(--utility-height) + var(--run-selection-height, 0px));
    z-index: 2;
  }

  .results > :global(.line:not(.header)) {
    scroll-margin-top: calc(var(--utility-height) + var(--run-selection-height, 0px) + 34px);
  }

  .results:last-child {
    margin-bottom: calc(-1 * var(--space-3));
    border-bottom-left-radius: var(--radius-lg);
    border-bottom-right-radius: var(--radius-lg);
    /* Keep the page as the scroll container for sticky column headings. */
    overflow: clip;
  }
</style>
