<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import { runnerName } from '@/pages/competitive/race-analysis/race-character-display';
  import RecordError from '../../records/RecordError.svelte';

  let {
    characters,
    shared,
    hideHeader = false,
    onReady
  }: {
    characters: ReadonlyMap<number, CharacterData>;
    shared: { title: string; payload: unknown };
    hideHeader?: boolean;
    onReady?: (captures: ParsedRaceCapture[]) => void;
  } = $props();

  let attempt = $state(0);
  let selected = $state('0');

  const title = $derived(shared.title);
  const request = $derived.by(() => {
    attempt;
    return loadReplay(getAbortSignal());
  });

  async function loadReplay(signal: AbortSignal) {
    const payload = shared.payload;
    const [viewer, parser, courses] = await Promise.all([
      import('@/pages/competitive/race-analysis/replay/RaceReplay.svelte'),
      import('@/lib/race/capture/race-capture-parser'),
      import('@/pages/competitive/race-analysis/replay/replay-course')
    ]);
    signal.throwIfAborted();
    if (payload === null) return { kind: 'missing' as const };

    const captures = parse(payload, parser.parseRaceCaptures);
    if (!captures.length) return { kind: 'unsupported' as const };

    for (const capture of captures) {
      for (const runner of capture.runners) runner.name = runnerName(runner, characters);
    }

    await courses.resolveReplayCourses(captures);
    signal.throwIfAborted();
    onReady?.(captures);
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
</script>

<section aria-label="Recorded replay">
  {#if !hideHeader}
    <header><h1>{title}</h1></header>
  {/if}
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
  h1 {
    margin: 0;
    font-size: var(--font-md);
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
