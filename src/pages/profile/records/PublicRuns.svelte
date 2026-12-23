<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import {
    comparisonPath,
    listTrainerRuns,
    loadRunDirectory,
    pageSize,
    type RunSummary
  } from '@/pages/training/logs/log-repository';
  import { loadLogScores } from '@/pages/training/logs/log-scores.svelte';
  import RunDirectory from '@/pages/training/logs/RunDirectory.svelte';
  import RunSelection from '@/pages/training/logs/RunSelection.svelte';
  import RecordError from './RecordError.svelte';

  let { accountId }: { accountId: string } = $props();

  let section: HTMLDivElement;
  let offset = $state(0);
  let attempt = $state(0);
  let selected = $state.raw<{ run: RunSummary; name: string } | null>(null);

  const scores = loadLogScores();
  const directory = $derived.by(() => {
    attempt;
    return loadRunDirectory();
  });
  const request = $derived(
    Promise.all([listTrainerRuns(accountId, offset, getAbortSignal()), directory])
  );

  function refresh() {
    selected = null;
    attempt++;
    scores.retry();
  }

  function changePage(delta: number) {
    offset += delta;
    section.scrollIntoView({ block: 'start' });
  }
</script>

<div
  class="run-list"
  bind:this={section}
>
  <div class="history-controls">
    <Card padding="sm">
      <header class="toolbar">
        <h2>Public runs</h2>
        <Button
          size="sm"
          variant="secondary"
          icon="refresh"
          ariaLabel="Refresh public runs"
          title="Refresh public runs"
          onclick={refresh}
        />
      </header>
    </Card>
  </div>
  {#if selected}
    <RunSelection
      run={selected.run}
      name={selected.name}
      browseHref={comparisonPath(selected.run.key)}
      clear={() => (selected = null)}
    />
  {/if}
  <Card padding="sm">
    {#await request}
      <Spinner
        centered
        label="Loading public runs"
      />
    {:then [rows, catalog]}
      {#if rows.length}
        {#if catalog.incomplete || scores.failed}
          <div class="history-warning">
            <span>
              {catalog.incomplete
                ? 'Some trainee, deck or skill data is unavailable.'
                : 'Log scores are unavailable.'}
            </span>
            <Button
              size="sm"
              variant="secondary"
              onclick={catalog.incomplete ? refresh : scores.retry}
            >
              Retry
            </Button>
          </div>
        {/if}
        <RunDirectory
          {catalog}
          runs={rows.slice(0, pageSize)}
          {scores}
          profileHistory
          selectedKey={selected?.run.key}
        >
          {#snippet actions(item, name)}
            {#if item.hasTurnLog}
              {#if selected && selected.run.key !== item.key}
                <Button
                  size="sm"
                  variant="secondary"
                  icon="add"
                  title={'Use ' + name + ' as run B'}
                  ariaLabel={'Use as B to compare ' + selected.name + ' with ' + name}
                  href={comparisonPath(selected.run.key, item.key)}
                />
              {:else}
                <Button
                  size="sm"
                  variant="secondary"
                  ariaLabel={selected ? 'Run A, remove ' + name : 'Compare ' + name}
                  icon={selected ? 'check' : 'swap'}
                  title={selected ? 'Remove run A' : 'Compare runs'}
                  ariaPressed={Boolean(selected)}
                  onclick={() => (selected = selected ? null : { run: item, name })}
                />
              {/if}
            {/if}
          {/snippet}
        </RunDirectory>
      {:else}
        <EmptyState
          compact
          icon="book"
          title={offset ? 'No more runs' : 'No public runs'}
          description={offset
            ? 'Return to the previous page.'
            : 'This trainer has no public runs to display.'}
        />
      {/if}
      {#if offset > 0 || rows.length > pageSize}
        <div class="more">
          <Button
            size="sm"
            variant="secondary"
            disabled={!offset}
            onclick={() => changePage(-pageSize)}
          >
            Previous
          </Button>
          <small>Page {offset / pageSize + 1}</small>
          <Button
            size="sm"
            variant="secondary"
            disabled={rows.length <= pageSize}
            onclick={() => changePage(pageSize)}
          >
            Next
          </Button>
        </div>
      {/if}
    {:catch error}
      <RecordError
        {error}
        retry={refresh}
      />
    {/await}
  </Card>
</div>

<style>
  @import './record-toolbar.css';
  @import '../../training/logs/run-controls.css';

  .run-list {
    container-type: inline-size;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    scroll-margin-top: calc(var(--utility-height, 60px) + var(--space-2));
    font-variant-numeric: tabular-nums;
  }

  .run-list :global(.card:has(> .results)) {
    padding: var(--space-3);
  }

  .toolbar {
    margin-bottom: 0;
  }

  .toolbar h2 {
    margin-right: auto;
  }

  .history-warning,
  .more {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .history-warning {
    justify-content: space-between;
    color: var(--color-text-muted);
    font-size: var(--font-sm);
    margin-bottom: var(--space-2);
  }

  .more {
    justify-content: center;
    margin-top: var(--space-3);
  }
</style>
