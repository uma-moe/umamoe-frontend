<script lang="ts">
  import { onDestroy, onMount, type Component, type Snippet } from 'svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import type { RaceTrajectory } from '@/lib/race/replay/race-ensemble';
  import { raceTimeAtDistance } from '@/lib/race/replay/race-replay';
  import {
    loadReplayCourses,
    type Course
  } from '@/pages/competitive/race-analysis/replay/replay-course';
  import type { EnsembleRunnerGroup } from '@/pages/competitive/race-analysis/replay/ensemble/ReplayEnsembleRunners.svelte';
  import {
    buildEnsembleSkillTrack,
    type EnsembleSkillTrack
  } from '@/pages/competitive/race-analysis/replay/ensemble/ensemble-skills';
  import { buildMonteCarloRequest, MAX_FIELD_RUNNERS } from '../../requests/race-sim-request';
  import type { RaceSetup, RaceSetupInput } from '../../requests/stamina-request';
  import { simulatorRepository, type MonteCarloResult } from '../../simulator-repository';
  import type { SimulatorUma } from '../../simulator-uma';
  import SimulatorSkillWindows from '../skills/SimulatorSkillWindows.svelte';
  import { telemetryEnsemble } from './report-replay';

  let {
    id,
    title = 'Race display',
    description,
    actionLabel = 'Watch races',
    emptyTitle = 'Watch these Umas race together',
    emptyDetail = 'Simulate head-to-head races with randomized gates to overlay every Uma as colored dots and bell curves across the course.',
    umas,
    groups,
    picked,
    course,
    setup,
    seed = 1,
    track = {}
  }: {
    id: string;
    title?: string;
    description: string;
    actionLabel?: string;
    emptyTitle?: string;
    emptyDetail?: string;
    umas: readonly SimulatorUma[];
    groups?: readonly EnsembleRunnerGroup[];
    picked?: readonly number[];
    course: RaceCourse;
    setup: RaceSetup | RaceSetupInput;
    seed?: number;
    track?: ParsedRaceCapture['track'];
  } = $props();

  type ReplayProps = {
    capture: ParsedRaceCapture;
    ensemble?: RaceTrajectory[];
    ensembleGroups?: EnsembleRunnerGroup[];
    ensemblePicked?: number[];
    ensembleWinRates?: number[];
    ensembleSkills?: EnsembleSkillTrack;
    ensembleHeading?: Snippet;
    ensembleActions?: Snippet;
    ensembleTimeline?: Snippet<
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
    persistSettings?: boolean;
    selected?: string;
    overviewOnly?: boolean;
    focus?: { runner: number; time?: number };
  };

  const SAMPLE_OPTIONS = [
    { value: '100', label: '100' },
    { value: '250', label: '250' },
    { value: '500', label: '500' }
  ];

  function normalizeSetup(raw: RaceSetup | RaceSetupInput): RaceSetupInput {
    if ('ground' in raw) return raw;
    return {
      raceInstanceId: raw.race_instance_id,
      raceType: raw.race_type,
      season: raw.season,
      weather: raw.weather,
      ground: raw.ground_condition,
      startTimeType: raw.start_time_type
    };
  }

  let Replay = $state.raw<Component<ReplayProps, object, 'selected'>>();
  let laneWidth = $state<number>();
  let skillCatalog = $state.raw<Map<number, SkillData>>();
  let sampleCount = $state('100');
  let selected = $state('0');
  let busy = $state(false);
  let error = $state('');
  let result = $state.raw<MonteCarloResult>();
  let activeUmas = $state.raw<SimulatorUma[]>();
  let activeGroups = $state.raw<EnsembleRunnerGroup[]>();
  let activePicked = $state.raw<number[]>();

  let controller: AbortController | undefined;

  onMount(() => {
    let alive = true;

    void import('@/pages/competitive/race-analysis/replay/RaceReplay.svelte').then((module) => {
      if (alive) Replay = module.default as unknown as Component<ReplayProps, object, 'selected'>;
    });

    void loadReplayCourses()
      .then((data) => {
        if (alive) laneWidth = (data.courses[course.course_id]?.laneMax ?? 11250) / 1000;
      })
      .catch(() => {
        if (alive) laneWidth = 11.25;
      });

    void loadSkills()
      .then((catalog) => {
        if (alive) skillCatalog = catalog;
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  });

  onDestroy(() => {
    controller?.abort();
  });

  const cappedUmas = $derived(umas.slice(0, MAX_FIELD_RUNNERS));
  const canSimulate = $derived(cappedUmas.length >= 2);
  const shownGroups = $derived(activeGroups ?? (groups ? [...groups] : undefined));
  const shownPicked = $derived(activePicked ?? (picked ? [...picked] : undefined));

  const built = $derived.by(() => {
    if (!result || !activeUmas || laneWidth === undefined || !result.report?.telemetry) {
      return undefined;
    }

    try {
      return {
        ensemble: telemetryEnsemble(result, activeUmas, course, laneWidth, track)
      };
    } catch (reason) {
      return {
        error: reason instanceof Error ? reason.message : 'The race display could not be built.'
      };
    }
  });

  const ensemble = $derived(built?.ensemble);

  const skillTrack = $derived.by(() => {
    if (!ensemble || !result) return undefined;
    const frames = ensemble.mean.frames;
    const startTime = frames[0]?.time ?? 0;
    const endTime = frames[frames.length - 1]?.time ?? 120;
    return buildEnsembleSkillTrack({
      result,
      skillCatalog,
      startTime,
      endTime,
      timeAtDistance: (distance) => raceTimeAtDistance(frames, distance)
    });
  });

  const focus = $derived.by(() => {
    if (!ensemble) return undefined;

    const winners = ensemble.trajectories
      .map((trajectory) => Math.min(...trajectory.finishTimes))
      .sort((a, b) => a - b);

    return { runner: 0, time: winners[winners.length >> 1] };
  });

  const winRates = $derived.by(() => {
    if (!result || !activeUmas) return undefined;

    const counts = Array<number>(activeUmas.length).fill(0);
    for (const order of result.finish_order) {
      const winner = order[0];
      if (winner !== undefined && winner >= 0 && winner < counts.length) counts[winner]!++;
    }

    const total = Math.max(1, result.runs);
    return counts.map((wins) => (wins / total) * 100);
  });

  const frameState = $derived.by((): 'loading' | 'empty' | 'ready' => {
    if (busy || (result && (!Replay || laneWidth === undefined))) return 'loading';
    if (ensemble && Replay) return 'ready';
    return 'empty';
  });

  const titleText = $derived(title);

  async function runDisplay(): Promise<void> {
    if (!canSimulate || busy) return;

    controller?.abort();
    const request = new AbortController();
    controller = request;

    const snapshotUmas = cappedUmas.map((uma) => structuredClone($state.snapshot(uma)));
    const snapshotGroups = groups
      ? groups.map((group) => ({ ...group, indices: [...group.indices] }))
      : undefined;
    const snapshotPicked = picked ? [...picked] : undefined;
    const runs = Number(sampleCount) || 100;

    busy = true;
    error = '';

    try {
      const body = buildMonteCarloRequest({
        courseId: course.course_id,
        seed,
        setup: normalizeSetup(setup),
        runners: snapshotUmas.map((uma) => ({
          trainee: uma.trainee,
          skills: uma.skills,
          teamId: uma.teamId,
          fanCount: uma.fanCount
        })),
        runs,
        outputMode: 'report',
        gateOrder: 'randomized'
      });

      const response = await simulatorRepository.monteCarlo({
        body: { ...body, report_version: 2, output_format: 'msgpack' },
        signal: request.signal
      });

      if (request.signal.aborted) return;

      activeUmas = snapshotUmas;
      activeGroups = snapshotGroups;
      activePicked = snapshotPicked;
      result = response.result;
      selected = '0';
    } catch (reason) {
      if (request.signal.aborted) return;

      error =
        reason instanceof Error ? reason.message : 'Could not simulate the head-to-head races.';
    } finally {
      if (controller === request) busy = false;
    }
  }
</script>

{#if canSimulate}
  <section
    class="ondemand-race-display"
    aria-label={title}
  >
    {#if error}
      <div class="display-error">
        <Banner
          title="Could not load race display"
          tone="warning"
          reportable={false}
        >
          {error}
        </Banner>
      </div>
    {/if}
    <ChartFrame
      {id}
      compact
      showHeader={!(ensemble && Replay)}
      title={titleText}
      state={frameState}
      {description}
      emptyTitle={error || built?.error ? 'Race display unavailable' : emptyTitle}
      emptyDetail={error || built?.error || emptyDetail}
    >
      {#snippet actions()}
        <SegmentedControl
          compact
          label="Stacked race sample count"
          options={SAMPLE_OPTIONS}
          bind:value={sampleCount}
        />
        <Button
          size="sm"
          variant={ensemble ? 'secondary' : 'primary'}
          icon="play"
          loading={busy}
          disabled={busy}
          onclick={runDisplay}
        >
          {ensemble ? 'Rerun' : actionLabel}
        </Button>
      {/snippet}

      {#if ensemble && Replay}
        <Replay
          capture={ensemble.mean}
          ensemble={ensemble.trajectories}
          ensembleGroups={shownGroups && shownGroups.length >= 2 ? shownGroups : undefined}
          ensemblePicked={shownPicked}
          ensembleWinRates={winRates}
          ensembleSkills={skillTrack}
          persistSettings={false}
          bind:selected
          overviewOnly
          {focus}
        >
          {#snippet ensembleHeading()}
            <h3 id={`${id}-title`}>{titleText}</h3>
            <InspectPopover
              label={'About ' + titleText}
              openOnHover
            >
              {#snippet trigger()}
                <InfoIcon />
              {/snippet}
              <p class="about-text">{description}</p>
            </InspectPopover>
          {/snippet}
          {#snippet ensembleActions()}
            <SegmentedControl
              compact
              label="Stacked race sample count"
              options={SAMPLE_OPTIONS}
              bind:value={sampleCount}
            />
            <Button
              size="sm"
              variant="secondary"
              icon="play"
              loading={busy}
              disabled={busy}
              onclick={runDisplay}
            >
              Rerun
            </Button>
          {/snippet}
          {#snippet ensembleTimeline({
            ticks,
            time,
            startTime,
            endTime,
            runner,
            seek,
            course: profile,
            timeAt,
            distanceMax
          })}
            {#if result && activeUmas}
              <SimulatorSkillWindows
                {result}
                umas={activeUmas}
                {runner}
                {time}
                {startTime}
                {endTime}
                {ticks}
                course={profile}
                {timeAt}
                {distanceMax}
                onseek={seek}
              />
            {/if}
          {/snippet}
        </Replay>
      {/if}
    </ChartFrame>
  </section>
{/if}

<style>
  .ondemand-race-display {
    min-width: 0;
  }
  .ondemand-race-display :global(.chart-frame) {
    padding: 8px 10px;
  }
  .about-text {
    max-width: 44ch;
    margin: 0;
    color: var(--color-text);
    font-size: 12px;
    line-height: 1.5;
  }
  .display-error {
    margin-bottom: 8px;
  }
</style>
