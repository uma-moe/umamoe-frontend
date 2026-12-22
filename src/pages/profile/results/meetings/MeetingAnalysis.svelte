<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import MeetingReplay from './MeetingReplay.svelte';
  import {
    readMeetingReplay,
    uniqueReplays,
    type MeetingReplayRef,
    type ReplaySource,
    type MeetingPlayback
  } from './meeting-replay';
  import { loadReplayCourses } from '@/pages/competitive/race-analysis/replay/replay-course';
  import RecordError from '../../records/RecordError.svelte';

  interface Props {
    accountId: string;
    replayIds?: string[];
    races?: MeetingReplayRef[];
    characters: ReadonlyMap<number, CharacterData>;
    title: string;
  }

  interface Meeting {
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    sources: ReplaySource[];
    loaded: Map<ReplaySource, MeetingPlayback>;
  }

  let { accountId, replayIds = [], races = [], characters, title }: Props = $props();
  let open = $state(false);
  let attempt = $state(0);
  let checked = $state(0);
  let selected = $state<{ index: number; focus?: { runner: number; time?: number } }>();

  const meeting = $derived(
    open
      ? {
          accountId,
          characters,
          sources: uniqueReplays(races, replayIds),
          loaded: new Map<ReplaySource, MeetingPlayback>()
        }
      : null
  );
  const request = $derived.by(() => {
    attempt;
    return meeting ? loadMeeting(meeting, getAbortSignal()) : null;
  });

  async function loadMeeting(meeting: Meeting, signal: AbortSignal) {
    const { sources, loaded, accountId, characters } = meeting;
    const [analysis, courses] = await Promise.all([
      import('@/pages/competitive/sessions/SessionAnalysis.svelte'),
      loadReplayCourses().catch(() => undefined)
    ]);
    signal.throwIfAborted();

    checked = loaded.size;
    const queue = sources.values();
    let failure: unknown;
    async function readNext() {
      for (const source of queue) {
        if (loaded.has(source)) continue;

        signal.throwIfAborted();
        try {
          const playback = await readMeetingReplay({ source, accountId, characters, signal });
          const course = courses?.courses[playback.capture.courseId ?? ''];
          if (course) playback.capture.raceDistance = course.distance;
          loaded.set(source, playback);
        } catch (error) {
          signal.throwIfAborted();
          failure ??= error;
        } finally {
          if (!signal.aborted) checked++;
        }
      }
    }

    // The simulator accepts one reconstruction at a time for the signed-in trainer.
    const needsSimulator = sources.some(
      (source) => 'canReconstruct' in source && source.canReconstruct
    );
    const workers = needsSimulator ? 1 : Math.min(sources.length, 4);
    await Promise.all(Array.from({ length: workers }, readNext));
    if (!loaded.size && failure) throw failure;

    // Race numbers must follow the cup's match order, regardless of download order.
    const entries = sources.flatMap((source) => loaded.get(source) ?? []);
    const captures = entries.map((entry) => entry.capture);
    const reconstructed = entries.filter((entry) => entry.kind === 'seed').length;
    const first = captures[0];
    const raceContext = {
      surface: courses?.courses[first?.courseId ?? '']?.surface,
      distance: first?.raceDistance
    };
    return {
      Analysis: analysis.default,
      entries,
      captures,
      reconstructed,
      raceContext,
      skipped: sources.length - loaded.size
    };
  }

  function showRace(index: number, runner?: number, time?: number) {
    selected = { index, focus: runner == null ? undefined : { runner, time } };
  }
</script>

<Button
  size="sm"
  variant="secondary"
  icon="chart"
  onclick={() => (open = true)}
>
  Multi Race Analysis
</Button>

<Dialog
  bind:open
  title={title + ' / Multi Race Analysis'}
  compact
  mobileFill
  placement="top"
  maxWidth="1440px"
  maxHeight="94dvh"
  onclose={() => (selected = undefined)}
>
  {#if request && meeting}
    {#await request}
      <Spinner
        centered
        showLabel
        label={'Reading replays (' + checked + '/' + meeting.sources.length + ')'}
      />
    {:then result}
      {#if result.captures.length}
        {#if result.reconstructed}
          <div class="skipped">
            {result.reconstructed} of {result.entries.length} races reconstructed from recorded seeds.
            Results may differ from the actual races.
          </div>
        {/if}
        {#if result.skipped}
          <div
            class="skipped"
            role="status"
          >
            <span>{result.skipped} of {meeting.sources.length} replays unavailable</span>
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              onclick={() => attempt++}
            >
              Retry missing
            </Button>
          </div>
        {/if}

        {@const Analysis = result.Analysis}
        <Analysis
          captures={result.captures}
          raceContext={result.raceContext}
          activeRaceIndex={selected?.index}
          onselectrace={showRace}
          onreplay={showRace}
        />

        {#if selected}
          {@const playback = result.entries[selected.index]}
          {#if playback}
            <MeetingReplay
              {playback}
              title={playback.lobby ? title : title + ' / Race ' + (selected.index + 1)}
              focus={selected.focus}
              onclose={() => (selected = undefined)}
            />
          {/if}
        {/if}
      {:else}
        <EmptyState
          compact
          title="No readable replays"
          description="The recordings for this cup are missing or incomplete."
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
      {/if}
    {:catch error}
      <RecordError
        {error}
        retry={() => attempt++}
      />
    {/await}
  {/if}
</Dialog>

<style>
  .skipped {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
    font-size: var(--font-sm);
    color: var(--text-secondary);
  }
</style>
