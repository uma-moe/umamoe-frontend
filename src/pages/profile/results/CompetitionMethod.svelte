<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import type { CmScores } from './cm-scores.svelte';

  let { scores, trainers }: { scores?: CmScores; trainers?: number } = $props();
</script>

<InspectPopover label={scores ? 'How CM scores work' : 'How League of Heroes scores work'}>
  {#snippet trigger()}<InfoIcon />{/snippet}
  {#if scores}
    <strong>CM score</strong>
    <p>
      Each race counts equally. P90 places a team in roughly the top 10% on the same server, cup and
      league.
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
    <strong>League score</strong>
    <p>
      All three runners earn points for their finishing positions in the Main Stage. Placement
      points show what they earned before score limits. The league score and rank come from the
      game.
    </p>
    <p>Extra Stage races have their own results and do not add league points.</p>
    <p>
      Team WR counts each recorded race once. The team wins when one of its runners finishes first.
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
