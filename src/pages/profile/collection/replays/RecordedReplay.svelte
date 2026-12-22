<script lang="ts">
  import { getAbortSignal, onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { runnerName } from '@/pages/competitive/race-analysis/race-character-display';
  import { recordsRepository } from '../../records/records-repository';
  import RecordError from '../../records/RecordError.svelte';

  type Props = {
    characters: ReadonlyMap<number, CharacterData>;
  } & (
    | {
        shared?: never;
        accountId: string;
        replay: { id: string; title: string };
        close: () => void;
      }
    | { shared: { title: string; payload: unknown } }
  );

  let props: Props = $props();
  let heading: HTMLElement;
  let attempt = $state(0);
  let selected = $state('0');

  const title = $derived(props.shared ? props.shared.title : props.replay.title);
  const request = $derived.by(() => {
    attempt;
    return loadReplay(getAbortSignal());
  });

  async function loadReplay(signal: AbortSignal) {
    const recording = props.shared
      ? props.shared.payload
      : recordsRepository.replay(props.accountId, props.replay.id, signal);
    const [payload, viewer, parser, courses] = await Promise.all([
      recording,
      import('@/pages/competitive/race-analysis/replay/RaceReplay.svelte'),
      import('@/lib/race/capture/race-capture-parser'),
      import('@/pages/competitive/race-analysis/replay/replay-course')
    ]);
    if (payload === null) return { kind: 'missing' as const };

    const captures = parse(payload, parser.parseRaceCaptures);
    if (!captures.length) return { kind: 'unsupported' as const };

    for (const capture of captures) {
      for (const runner of capture.runners) runner.name = runnerName(runner, props.characters);
    }

    await courses.resolveReplayCourses(captures);
    return { kind: 'ready' as const, viewer: viewer.default, captures };
  }

  function parse(
    payload: unknown,
    read: typeof import('@/lib/race/capture/race-capture-parser').parseRaceCaptures
  ) {
    try {
      return read(payload, title + '.json');
    } catch {
      return [];
    }
  }

  onMount(() => {
    if (!props.shared) heading.querySelector('button')?.focus({ preventScroll: true });
  });
</script>

<section aria-label="Recorded replay">
  <header bind:this={heading}>
    {#if props.shared}
      <h1>{title}</h1>
    {:else}
      <Button
        size="sm"
        variant="secondary"
        icon="arrow-left"
        onclick={props.close}
      >
        All replays
      </Button>
      <h2>{title}</h2>
    {/if}
  </header>
  {#await request}
    <Spinner
      centered
      label="Loading recorded race"
    />
  {:then result}
    {#if result.kind === 'missing'}
      <EmptyState
        compact
        title="Recording unavailable"
      />
    {:else if result.kind === 'unsupported'}
      <EmptyState
        compact
        title="Unable to read this recording"
        description="The race data is incomplete or in an unsupported format."
      />
    {:else}
      {@const Replay = result.viewer}
      {@const current = result.captures[Number(selected)]}
      {#if result.captures.length > 1}
        <SelectField
          id="profile-recorded-race"
          label="Race"
          options={result.captures.map((capture, index) => ({
            value: String(index),
            label:
              'Race ' +
              (index + 1) +
              (capture.raceDistance ? ' / ' + capture.raceDistance + ' m' : '')
          }))}
          bind:value={selected}
        />
      {/if}
      {#if current}
        {#key current}
          <Replay
            capture={current}
            replayFirst
            persistSettings={false}
          />
        {/key}
      {/if}
    {/if}
  {:catch error}
    <RecordError
      {error}
      retry={() => attempt++}
    />
  {/await}
</section>

<style>
  section {
    min-width: 0;
  }
  header {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
    font-size: var(--font-sm);
  }
  h1,
  h2 {
    margin: 0;
    font-size: var(--font-md);
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
