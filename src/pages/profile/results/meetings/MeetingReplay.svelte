<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { readMeetingReplay, type MeetingPlayback, type ReplaySource } from './meeting-replay';

  type Props = {
    onclose: () => void;
    focus?: { runner: number; time?: number };
  } & (
    | {
        race: ReplaySource & { title?: string };
        accountId: string;
        characters: ReadonlyMap<number, CharacterData>;
      }
    | { playback: MeetingPlayback; title: string }
  );

  let props: Props = $props();
  let attempt = $state(0);
  const title = $derived.by(() => {
    const race = 'playback' in props ? props.playback.lobby : props.race;
    const cup = 'playback' in props ? props.title : (props.race.title ?? 'Champions Meeting');
    if (!race || !('round' in race)) return cup;
    if (race.round === 0) return cup + ' / Race ' + race.race;

    const stage = race.round === 3 ? 'Final' : 'Round ' + race.round;
    return [cup, stage, 'Race ' + race.race].join(' / ');
  });
  const request = $derived.by(() => {
    attempt;
    const playback =
      'playback' in props
        ? props.playback
        : readMeetingReplay({
            source: props.race,
            accountId: props.accountId,
            characters: props.characters,
            signal: getAbortSignal()
          });
    return Promise.all([
      playback,
      import('@/pages/competitive/race-analysis/replay/RaceReplay.svelte')
    ]);
  });
</script>

<Dialog
  open
  {title}
  compact
  mobileFill
  placement="top"
  maxWidth="1440px"
  maxHeight="94dvh"
  onclose={props.onclose}
>
  {#await request}
    <Spinner
      centered
      showLabel
      label="Loading race replay"
    />
  {:then [playback, viewer]}
    {@const Replay = viewer.default}
    {#if playback.kind === 'seed'}
      <p>
        <strong>Reconstructed from seed {playback.capture.randomSeed}</strong>
        Playback may differ from the recorded result.
      </p>
    {:else if playback.kind === 'local'}
      <p>Local recording</p>
    {:else}
      <p>Saved recording</p>
    {/if}
    <Replay
      capture={playback.capture}
      focus={props.focus}
      persistSettings={false}
    />
  {:catch}
    <EmptyState
      compact
      title="Replay unavailable"
      description="This race could not be reconstructed or played from a recording."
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

<style>
  p {
    margin: 0 0 var(--space-2);
    font-size: var(--font-xs);
    color: var(--text-secondary);
  }
  strong {
    color: var(--color-text);
    margin-right: var(--space-1);
  }
</style>
