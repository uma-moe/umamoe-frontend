<script
  module
  lang="ts"
>
  import type { Snippet } from 'svelte';
  import type { Course } from '../replay-course';

  export type EnsembleTimeline = Snippet<
    [
      {
        ticks: number[];
        time: number;
        startTime: number;
        endTime: number;
        runner: number;
        seek: (time: number) => void;
        course?: Course;
        timeAt: (distance: number) => number | undefined;
        distanceMax: number;
      }
    ]
  >;
</script>

<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SkillActivityTimeline from '../../results/SkillActivityTimeline.svelte';
  import type { ReplayState } from '../replay-state.svelte';
  import type { ReplayClip } from '../clip/replay-clip.svelte';
  import ReplayClipTools from '../clip/ReplayClipTools.svelte';
  import ReplayTimeline from './ReplayTimeline.svelte';
  import ReplayTelemetry from './ReplayTelemetry.svelte';
  import ReplayTelemetryActions from './ReplayTelemetryActions.svelte';
  import ReplaySkillFeed from './ReplaySkillFeed.svelte';

  let {
    replay,
    course,
    skillNames,
    showSkills,
    visibility,
    ensembleTimeline,
    clip,
    selected = $bindable('0'),
    expanded = $bindable(false),
    hiddenRunners = $bindable([])
  }: {
    replay: ReplayState;
    course?: Course;
    skillNames: Map<number, string>;
    showSkills: boolean;
    visibility: Record<number, number>;
    ensembleTimeline?: EnsembleTimeline;
    /** Cutting a clip, with its in and out points shown on the timeline. */
    clip?: ReplayClip;
    selected?: string;
    expanded?: boolean;
    /** Runner indices left off the comparison. */
    hiddenRunners?: number[];
  } = $props();

  const uid = $props.id();
  const telemetryId = uid + '-telemetry';

  let metric = $state('combined'),
    chartEvents = $state(true),
    compare = $state(false);

  const followed = $derived(replay.runner?.index ?? 0);
  const chartRunners = $derived.by(() => {
    if (!compare) return replay.runner ? [replay.runner] : [];

    return replay.capture.runners.filter(
      (runner) => runner.index === followed || !hiddenRunners.includes(runner.index)
    );
  });

  const selectedFinish = $derived(replay.finishTimes.get(replay.runner?.index ?? 0));
  const telemetryEnd = $derived(
    replay.ensemble
      ? replay.bounds.endTime
      : Math.max(
          replay.bounds.startTime,
          Math.min(
            replay.bounds.endTime,
            compare
              ? Math.max(
                  ...chartRunners.map(
                    (r) => replay.finishTimes.get(r.index) ?? replay.bounds.endTime
                  )
                )
              : (selectedFinish ?? replay.bounds.endTime)
          )
        )
  );

  // Target speed needs a detailed simulation; a mean race has no acceleration trace.
  $effect(() => {
    const unavailable =
      (metric === 'target' && !replay.capture.detailed) ||
      (metric === 'acceleration' && Boolean(replay.ensemble));

    if (unavailable) metric = 'speed';
  });
</script>

{#snippet clipTools()}
  {#if clip}
    <ReplayClipTools {clip} />
  {/if}
{/snippet}

<div class="replay-timeline">
  <ReplayTimeline
    frames={replay.capture.frames}
    bounds={replay.bounds}
    timelineEnd={telemetryEnd}
    {course}
    bind:time={replay.time}
    readoutTime={replay.readoutTime}
    bind:speed={replay.speed}
    playing={replay.playing}
    minimal={!!replay.ensemble}
    phase={replay.phase}
    leader={replay.ensemble ? replay.readoutEnsembleLeader : replay.readoutLeader}
    frameIndex={replay.frameIndex}
    onplay={clip?.editing ? clip.play : replay.play}
    onseek={replay.seek}
    onstepframe={replay.stepFrame}
    clipRange={clip?.editing ? clip.range : undefined}
    clipLocked={clip?.recording}
    ontrim={clip?.trim}
    clipTools={clip?.editing ? clipTools : undefined}
  >
    {#snippet actions()}
      {#if !expanded}
        <div class="playback-actions-options">
          <ReplayTelemetryActions
            bind:metric
            bind:compare
            bind:chartEvents
            bind:hiddenRunners
            runners={replay.finishOrder}
            {followed}
            detailed={!!replay.capture.detailed}
            ensemble={!!replay.ensemble}
          />
        </div>
        {#if !replay.ensemble}
          <span id={telemetryId + '-expand'}>
            <Button
              variant="secondary"
              size="sm"
              icon="expand"
              ariaLabel="Expand Race telemetry"
              title="Expand Race telemetry"
              onclick={() => (expanded = true)}
            />
          </span>
        {/if}
      {/if}
    {/snippet}
    {#snippet menu()}
      {#if !expanded}
        <!-- Focus returns to this menu when the expanded chart closes; ChartFrame finds it by this id. -->
        <span id={replay.ensemble ? undefined : telemetryId + '-expand'}>
          <ReplayTelemetryActions
            menu
            bind:metric
            bind:compare
            bind:chartEvents
            bind:hiddenRunners
            runners={replay.finishOrder}
            {followed}
            detailed={!!replay.capture.detailed}
            ensemble={!!replay.ensemble}
            onexpand={replay.ensemble ? undefined : () => (expanded = true)}
          />
        </span>
      {/if}
    {/snippet}
    {#snippet telemetry(progress)}
      <ReplayTelemetry
        id={telemetryId}
        {replay}
        {skillNames}
        {chartRunners}
        {telemetryEnd}
        {progress}
        bind:metric
        bind:compare
        bind:chartEvents
        bind:hiddenRunners
        bind:expanded
      />
    {/snippet}
    {#snippet children(ticks)}
      {#if replay.runner && replay.ensemble && ensembleTimeline}
        {@render ensembleTimeline({
          ticks,
          time: replay.readoutTime,
          startTime: replay.bounds.startTime,
          endTime: telemetryEnd,
          runner: replay.runner.index,
          seek: replay.seek,
          course,
          timeAt: (distance) => replay.timeAtDistance(distance),
          distanceMax: replay.bounds.distanceMax
        })}
      {/if}
      {#if replay.runner && !replay.ensemble}
        <SkillActivityTimeline
          capture={replay.capture}
          index={replay.runner.index}
          {skillNames}
          time={replay.time}
          {ticks}
          startTime={replay.bounds.startTime}
          endTime={telemetryEnd}
          onseek={replay.seek}
        />
      {/if}
      {#if showSkills && !replay.ensemble}
        <ReplaySkillFeed
          events={replay.recentSkills}
          runners={replay.capture.runners}
          {visibility}
          inspected={replay.runner?.index}
          {skillNames}
          onselect={(index, time) => {
            selected = String(index);
            replay.seek(time);
          }}
        />
      {/if}
    {/snippet}
  </ReplayTimeline>
</div>

<style>
  .replay-timeline {
    grid-column: 1/-1;
    grid-row: 3;
    min-width: 0;
    margin-top: 0;
  }
  @media (min-width: 951px) {
    .replay-timeline :global(.period-track),
    .replay-timeline :global(.strip-label) {
      height: 32px;
      min-height: 32px;
    }
    .replay-timeline :global(.skill-period),
    .replay-timeline :global(.skill-group) {
      top: 1px;
    }
  }
  @media (max-width: 950px) {
    .replay-timeline {
      grid-column: auto;
      grid-row: auto;
      order: 2;
    }
  }
  .playback-actions-options {
    display: contents;
  }
  :global(.ensemble-view) .replay-timeline {
    grid-row: 4;
    margin-top: 0;
  }
  @media (max-width: 950px) {
    :global(.ensemble-view) .replay-timeline {
      grid-row: auto;
      order: 3;
    }
  }
</style>
