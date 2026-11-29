<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import type { ReportSample } from './report-sample.svelte';
  import type { MonteCarloResult } from '../../simulator-repository';

  /** The sampled race picked in the race history, replayed with the race analysis's own replay. */
  let {
    result,
    suspended,
    sample
  }: {
    result: MonteCarloResult;
    suspended: boolean;
    sample: ReportSample;
  } = $props();

  let panel = $state<HTMLElement>();

  // The replay is taller than the page was when the race was picked, so it is brought to the top once it has loaded.
  $effect(() => {
    if (sample.capture && sample.Replay) panel?.scrollIntoView({ block: 'start' });
  });
</script>

<section
  id="report-replays"
  class="replay-panel"
  aria-label="Race replay"
  bind:this={panel}
>
  <header class="sample-heading">
    <h2>Race replay</h2>
    <strong>Race {sample.index + 1} of {result.runs}</strong>
    <span>seed {result.seeds[sample.index]}</span>
    <span class="sample-tools">
      {#if sample.capture && sample.simulation.status === 'running'}
        <span
          class="simulation-status"
          role="status"
        >
          Loading detailed simulation…
        </span>
      {/if}
      <Button
        variant="secondary"
        size="sm"
        icon="close"
        onclick={() => sample.close()}
      >
        Close replay
      </Button>
    </span>
  </header>
  <div id="simulation-samples">
    {#if sample.loading}
      <p role="status">Loading this race…</p>
    {:else if sample.error}
      <p role="alert">{sample.error}</p>
    {:else if sample.capture && sample.Replay}
      <sample.Replay
        capture={sample.capture}
        suspended={suspended || !sample.open}
        simulation={sample.simulation}
        onretrysimulation={() => sample.retrySimulation()}
      />
    {/if}
  </div>
</section>

<style>
  .replay-panel {
    min-width: 0;
    scroll-margin-top: 64px;
  }
  .sample-heading {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin-bottom: 8px;
    padding: 10px 12px;
    border-radius: var(--radius-lg);
    background: var(--surface-1);
    font-size: 12px;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 650;
  }
  .sample-heading > span {
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }
  .sample-tools {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }
  .simulation-status {
    color: var(--accent-primary);
    font-size: 11px;
  }
  p {
    margin: 0;
    padding: 6px 12px;
    font-size: 12px;
    color: var(--text-secondary);
  }
  p[role='alert'] {
    color: var(--accent-error);
  }
</style>
