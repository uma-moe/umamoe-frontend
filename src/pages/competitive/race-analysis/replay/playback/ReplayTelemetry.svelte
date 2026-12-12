<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import type { RaceRunner } from '@/lib/race/capture/race-capture-parser';
  import { hpRemainingColor } from '@/lib/race/replay/race-display';
  import { detailedSample } from '@/lib/race/capture/race-diagnostics';
  import { meanSignalSeries, trajectoryPreviewSamples } from '@/lib/race/replay/race-ensemble';
  import { MEAN_REPLAY_RACES } from '@/pages/simulator/reports/replay/report-replay';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import { theme } from '@/stores/theme';
  import type { ReplayState } from '../replay-state.svelte';
  import ReplayTelemetryActions from './ReplayTelemetryActions.svelte';
  import ReplayTelemetryGuide from './ReplayTelemetryGuide.svelte';
  import {
    telemetryBlocking,
    telemetryMarkers,
    telemetryOption,
    telemetryPhases,
    telemetrySignals,
    type TelemetryEnsemble
  } from './replay-telemetry';

  let {
    id = 'runner-telemetry',
    replay,
    skillNames,
    chartRunners,
    telemetryEnd,
    progress = 0,
    metric = $bindable('combined'),
    compare = $bindable(false),
    chartEvents = $bindable(true),
    hiddenRunners = $bindable([]),
    expanded = $bindable(false)
  }: {
    id?: string;
    replay: ReplayState;
    skillNames: Map<number, string>;
    chartRunners: RaceRunner[];
    telemetryEnd: number;
    progress?: number;
    metric?: string;
    compare?: boolean;
    chartEvents?: boolean;
    hiddenRunners?: number[];
    expanded?: boolean;
  } = $props();

  // Matches the timeline's smallest layout, which drops its label and value columns (replay-timeline.css).
  const smallestScreen = new MediaQuery('max-width: 480px');

  const selectedFinish = $derived(replay.finishTimes.get(replay.runner?.index ?? 0));
  const telemetryFrame = $derived(
    selectedFinish !== undefined && replay.readoutTime >= selectedFinish
      ? (replay.finishFrames.get(replay.runner?.index ?? 0) ?? replay.readoutFrame)
      : replay.readoutFrame
  );

  const combinedSignals = $derived.by(() => {
    if (replay.ensemble) return ['speed', 'hp', 'gap'];

    return replay.capture.detailed
      ? ['speed', 'target', 'hp', 'gap', 'acceleration']
      : ['speed', 'hp', 'gap', 'acceleration'];
  });

  const chartSignals = $derived(
    telemetrySignals($theme === 'dark', Boolean(replay.ensemble)).filter((signal) =>
      metric === 'combined' ? combinedSignals.includes(signal.value) : signal.value === metric
    )
  );

  const meanTimes = $derived(replay.capture.frames.map((frame) => frame.time));

  // Every runner's means are worked out once per batch, so following another runner only redraws the chart.
  const ensemble = $derived.by((): TelemetryEnsemble | undefined => {
    const trajectories = replay.ensemble;
    if (!trajectories) return undefined;

    const sampled =
      trajectories.length > MEAN_REPLAY_RACES
        ? trajectoryPreviewSamples(trajectories.length, MEAN_REPLAY_RACES).map(
            (index) => trajectories[index]!
          )
        : trajectories;

    return { trajectories: sampled, means: meanSignalSeries(trajectories, meanTimes) };
  });

  function interpolatePrecomputedMean(
    series: Float64Array | undefined,
    time: number
  ): number | undefined {
    if (!series || series.length === 0 || meanTimes.length !== series.length) return undefined;

    const last = meanTimes.length - 1;
    if (time <= meanTimes[0]!) return series[0];
    if (time >= meanTimes[last]!) return series[last];

    let lo = 0;
    let hi = last;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (meanTimes[mid]! <= time) lo = mid;
      else hi = mid;
    }

    const span = meanTimes[hi]! - meanTimes[lo]!;
    const frac = span > Number.EPSILON ? (time - meanTimes[lo]!) / span : 0;
    return series[lo]! + (series[hi]! - series[lo]!) * frac;
  }

  const option = $derived(
    telemetryOption(
      {
        capture: replay.capture,
        raceDistance: replay.bounds.distanceMax,
        ensemble,
        runner: replay.runner,
        chartRunners,
        signals: chartSignals,
        startTime: replay.bounds.startTime,
        endTime: replay.bounds.endTime,
        telemetryEnd,
        finishTimes: replay.finishTimes,
        selectedFinish,
        chartEvents,
        markers: telemetryMarkers({
          activations: replay.activations,
          received: replay.received,
          skillNames,
          runner: replay.runner,
          timeAt: replay.runnerTimeAtDistance,
          distance: replay.bounds.distanceMax
        }),
        phases: telemetryPhases(
          replay.capture,
          replay.bounds.distanceMax,
          telemetryEnd,
          $theme === 'dark'
        ),
        blocking: telemetryBlocking(replay.blockingSpans, replay.runner, replay.capture.runners),
        dark: $theme === 'dark',
        axisScales: expanded || !smallestScreen.current
      },
      expanded
    )
  );

  const hpColor = (value?: number) => hpRemainingColor(value, $theme === 'dark');

  function signalValue(signal: string) {
    const { capture, diagnostic } = replay;
    const runnerIndex = replay.runner?.index ?? 0;
    const sample = telemetryFrame,
      horse = sample?.horses[runnerIndex];

    if (!sample || !horse) return undefined;
    if (ensemble && (signal === 'hp' || signal === 'gap')) {
      const series =
        signal === 'hp' ? ensemble.means.hp[runnerIndex] : ensemble.means.gap[runnerIndex];
      return interpolatePrecomputedMean(series, replay.readoutTime);
    }
    if (signal === 'speed') return horse.speed / 100;
    if (signal === 'hp')
      return Math.min(
        100,
        Math.max(
          0,
          (horse.hp / Math.max(1, capture.frames[0]?.horses[replay.runner?.index ?? 0]?.hp ?? 1)) *
            100
        )
      );
    if (signal === 'gap')
      return Math.max(0, ...sample.horses.map((h) => h.distance)) - horse.distance;
    if (signal === 'target')
      return detailedSample(capture.detailed, diagnostic, sample.time, 'targetSpeeds');
    return replay.acceleration(replay.runner?.index ?? 0);
  }
</script>

{#snippet telemetryHelp()}
  <InspectPopover label="How to read race telemetry">
    {#snippet trigger()}
      <InfoIcon />
    {/snippet}
    <ReplayTelemetryGuide ensemble={Boolean(replay.ensemble)} />
  </InspectPopover>
{/snippet}
<div class="telemetry">
  <ChartFrame
    plain
    compact
    expandable
    maximize
    {id}
    title="Race telemetry"
    showHeader={false}
    legend={expanded
      ? chartSignals.map((signal) => ({
          label: signal.label + ' (' + signal.unit + ')',
          color: signal.color
        }))
      : []}
    bind:expanded
  >
    {#snippet titleActions()}
      {@render telemetryHelp()}
    {/snippet}
    {#snippet actions()}
      <ReplayTelemetryActions
        bind:metric
        bind:compare
        bind:chartEvents
        bind:hiddenRunners
        runners={replay.finishOrder}
        followed={replay.runner?.index ?? 0}
        detailed={Boolean(replay.capture.detailed)}
        ensemble={Boolean(replay.ensemble)}
      />
    {/snippet}

    <div
      class="telemetry-columns"
      class:expanded
    >
      {#if !expanded}
        <div
          class="telemetry-reading"
          class:combined={metric === 'combined'}
          aria-label="Selected runner telemetry"
        >
          {#each chartSignals as signal}
            {@const value = signalValue(signal.value)}
            <div
              class="signal-reading"
              style:--signal-color={signal.color}
            >
              <span>{signal.label}</span>
              <strong style:color={signal.value === 'hp' ? hpColor(value) : undefined}>
                {value === undefined ? '—' : value.toFixed(signal.value === 'hp' ? 1 : 2)}
                <small>{signal.unit}</small>
              </strong>
            </div>
          {/each}
        </div>
      {/if}
      <div class="telemetry-track">
        <LazyEChartsSurface
          {option}
          label={replay.ensemble
            ? 'All sampled trajectories and their mean'
            : 'Runner telemetry over time'}
          height={220}
          zoomable={expanded}
          onaxisclick={replay.seek}
        />{#if !expanded}
          <span
            class="telemetry-cursor-track"
            aria-hidden="true"
          >
            <span
              class="telemetry-cursor"
              style:transform={'translate3d(' + progress + '%, 0, 0)'}
            ></span>
          </span>
        {/if}
      </div>
    </div>
  </ChartFrame>
</div>

<style>
  @import './replay-telemetry.css';
</style>
