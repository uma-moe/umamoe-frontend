<script lang="ts">
  import { onDestroy } from 'svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { portrait } from '@/pages/competitive/analysis-view';
  import type { UpcomingRace } from './race-forecast';
  import type { MatchupInput, MatchupUpload } from './matchup-input';

  let {
    race,
    onsubmit,
    onclose
  }: {
    race: UpcomingRace;
    onsubmit: (input: MatchupUpload) => void;
    onclose: () => void;
  } = $props();

  let fileInput: HTMLInputElement;
  let lineup = $state.raw<MatchupInput>();
  let team = $state<number>();
  let error = $state('');
  let busy = $state(false);
  let closed = false;

  async function load() {
    const file = fileInput.files?.[0];
    if (!file || busy) return;

    fileInput.value = '';
    lineup = undefined;
    team = undefined;
    error = '';
    busy = true;
    try {
      const [{ readMatchupFile }, { resolveRaceCourseIds }] = await Promise.all([
        import('./matchup-input'),
        import('@/pages/competitive/race-analysis/replay/replay-course')
      ]);
      if (closed) return;

      const input = await readMatchupFile(file, {
        meeting: race.meeting,
        account: race.account,
        resolveRaceCourseIds
      });
      if (closed) return;

      if (
        (input.round != null && input.round !== race.round) ||
        (input.race != null && input.race !== race.race)
      ) {
        error = 'Choose a lineup for the upcoming race.';
        return;
      }

      lineup = input;
      team = input.ownTeam;
    } catch (reason) {
      if (!closed) error = reason instanceof Error ? reason.message : 'Could not read the lineup.';
    } finally {
      if (!closed) busy = false;
    }
  }

  async function submit() {
    if (!lineup || team == null || busy) return;

    busy = true;
    try {
      const { matchupUpload } = await import('./matchup-input');
      if (!closed) onsubmit(matchupUpload(lineup, { round: race.round, race: race.race, team }));
    } catch (reason) {
      if (!closed)
        error = reason instanceof Error ? reason.message : 'Could not prepare the lineup.';
    } finally {
      if (!closed) busy = false;
    }
  }

  onDestroy(() => {
    closed = true;
  });
</script>

<Dialog
  open
  title="Upcoming matchup"
  compact
  placement="top"
  maxWidth="460px"
  {onclose}
>
  <div class="lineup">
    <div class="row">
      <strong>{race.round === 3 ? 'Final' : 'Round ' + race.round + ' / Race ' + race.race}</strong>
      <input
        type="file"
        hidden
        accept=".json,.json.gz,.gz,application/json"
        bind:this={fileInput}
        onchange={load}
      />
      <Button
        icon="upload"
        size="sm"
        variant="secondary"
        disabled={busy}
        onclick={() => fileInput.click()}
      >
        {lineup ? 'Change file' : 'Choose file'}
      </Button>
    </div>
    {#if busy}
      <p role="status">Reading lineup...</p>
    {:else if lineup}
      <strong>Choose your team</strong>
      {#each lineup.teams as group (group.id)}
        <Button
          size="sm"
          variant={team === group.id ? 'primary' : 'secondary'}
          ariaPressed={team === group.id}
          onclick={() => (team = group.id)}
        >
          Team {group.id}
          {#each group.runners as runner (runner.frame_order)}
            <Artwork
              src={portrait(runner.card_id)}
              alt=""
              size="xs"
            />
            #{runner.frame_order}
          {/each}
        </Button>
      {/each}
      <p>
        uma.moe runs 1,000 simulations with these builds, gates and moods. Names, trainer IDs from
        the file and the recording stay on this device.
      </p>
    {:else}
      <p>Choose a pre-race JSON or JSON.gz file with all nine runners and the course conditions.</p>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
  </div>
  {#snippet actions()}
    <Button
      size="sm"
      variant="secondary"
      onclick={onclose}
    >
      Cancel
    </Button>
    <Button
      size="sm"
      disabled={busy || !lineup || team == null}
      onclick={submit}
    >
      Simulate matchup
    </Button>
  {/snippet}
</Dialog>

<style>
  .lineup {
    display: grid;
    gap: var(--space-2);
    font-size: var(--font-sm);
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  p {
    margin: 0;
    color: var(--text-secondary);
  }
  [role='alert'] {
    color: var(--accent-warning);
  }
</style>
