<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import { styleColors } from '@/pages/competitive/analysis-view';
  import type { Entrant, Field } from './race-fields';
  import { matchRaceRunner, raceBuilds } from './race-runner-build';

  type Props = {
    race: Field;
    entry: Entrant;
    onclose: () => void;
  } & (
    | { load: NonNullable<ReturnType<typeof raceBuilds>> }
    | { accountId: string; characters: ReadonlyMap<number, CharacterData> }
  );

  let props: Props = $props();
  let attempt = $state(0);
  const load = $derived(
    'load' in props
      ? props.load
      : raceBuilds({
          race: props.race,
          accountId: props.accountId,
          characters: props.characters
        })
  );
  const request = $derived.by(() => {
    attempt;
    return load?.(getAbortSignal());
  });
</script>

<div class="runner-build-dialog">
  <Dialog
    open
    title="Runner build"
    maxWidth="600px"
    maxHeight="94dvh"
    mobileMaxHeight="94dvh"
    contentPadding="16px"
    mobileContentPadding="12px"
    onclose={props.onclose}
  >
    {#await request}
      <Spinner
        centered
        showLabel
        label="Loading runner build"
      />
    {:then field}
      {@const entry = props.entry}
      {@const runner = field && matchRaceRunner(entry, props.race.entrants, field.runners)}
      {#if field && runner}
        {@const Details = field.Details}
        <Details
          {runner}
          framed
          inlineMetrics
          showOwnSparks={false}
          color={styleColors[entry.style ?? runner.result?.runningStyle ?? 0]}
          raceContext={field.raceContext}
        >
          {#snippet metrics()}
            <dl class="runner-results">
              <div>
                {#if entry.rank == null && entry.mood}
                  <dt>Mood</dt>
                  <dd>{entry.mood}</dd>
                {:else}
                  <dt>finish</dt>
                  <dd>{entry.rank == null ? '-' : ordinalPlace(entry.rank)}</dd>
                {/if}
              </div>
              <div>
                <dt>gate</dt>
                <dd>{entry.gate ?? '-'}</dd>
              </div>
            </dl>
          {/snippet}
        </Details>
      {:else}
        <EmptyState
          compact
          title="Build unavailable"
          description="This recording has no identifiable build for that runner."
        />
      {/if}
    {:catch}
      <EmptyState
        compact
        title="Build unavailable"
        description="The race data could not be loaded."
      >
        {#snippet actions()}
          <Button
            size="sm"
            variant="secondary"
            icon="refresh"
            onclick={() => attempt++}
          >
            Retry
          </Button>
        {/snippet}
      </EmptyState>
    {/await}
  </Dialog>
</div>

<style>
  @import '../../competitive/runners/runner-results.css';
  @import '../../competitive/race-analysis/replay/runner/replay-build-dialog.css';
</style>
