<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import type { CmScores } from './cm-scores.svelte';

  let { scores, trainers }: { scores?: CmScores; trainers?: number } = $props();
</script>

<InspectPopover label={scores ? 'How CM scores work' : 'How team win rate works'}>
  {#snippet trigger()}<InfoIcon />{/snippet}
  {#if scores}
    <strong>CM score</strong>
    <p>
      Your win rate counts every race equally. P90 means your score ranks around the top 10% in the
      same server, cup and league.
    </p>
    <p>
      A 5/5 start carries less weight than 40/40. We compare the lower end of the 95% Wilson
      interval for each win rate. Scores are provisional until 10 races.
    </p>
    <p>P100 requires 40 wins in each qualifying round and no recorded losses.</p>
    {#if scores.status === 'error'}
      <Button
        variant="secondary"
        size="sm"
        icon="refresh"
        onclick={scores.retry}
      >
        Retry scores
      </Button>
    {:else if scores.status === 'loading'}
      <p>Loading scores</p>
    {:else if trainers}
      <p>Compared with {trainers.toLocaleString('en-US')} trainers.</p>
    {:else}
      <p>Percentiles need at least 10 trainers and a range of results.</p>
    {/if}
  {:else}
    <strong>Team win rate</strong>
    <p>Each race counts once. A win means one of your three runners finished first.</p>
    <p>
      We divide all runner starts by three, including substitutions. Incomplete results have no team
      win rate.
    </p>
  {/if}
</InspectPopover>

<style>
  p {
    margin: var(--space-2) 0 0;
    line-height: 1.4;
    white-space: normal;
    font-weight: 400;
  }
</style>
