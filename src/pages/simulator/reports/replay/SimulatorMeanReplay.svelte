<script lang="ts">
  import { onMount, untrack, type Component, type Snippet } from 'svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import {
    loadReplayCourses,
    type Course
  } from '@/pages/competitive/race-analysis/replay/replay-course';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import type { RaceTrajectory } from '@/lib/race/replay/race-ensemble';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import { raceTimeAtDistance } from '@/lib/race/replay/race-replay';
  import type { EnsembleRunnerGroup } from '@/pages/competitive/race-analysis/replay/ensemble/ReplayEnsembleRunners.svelte';
  import {
    buildEnsembleSkillTrack,
    type EnsembleSkillTrack
  } from '@/pages/competitive/race-analysis/replay/ensemble/ensemble-skills';
  import { telemetryEnsemble } from './report-replay';
  import SimulatorSkillWindows from '../skills/SimulatorSkillWindows.svelte';
  import { simulatorTeamLabel } from '../../simulator-roster.svelte';
  import type { MonteCarloResult } from '../../simulator-repository';
  import type { SimulatorUma } from '../../simulator-uma';

  /**
   * The race replay itself in stacked ensemble mode: every sampled race overlaid on the track as
   * distinct colored dots per Uma, with Density and Spread alternatives and per-Uma toggles.
   */
  let {
    result,
    umas,
    course,
    track = {},
    picked,
    suspended = false,
    source = $bindable()
  }: {
    result: MonteCarloResult;
    umas: SimulatorUma[];
    course?: RaceCourse;
    track?: ParsedRaceCapture['track'];
    picked?: number[];
    suspended?: boolean;
    /** The runner the replay follows, as a report source index. */
    source?: number;
  } = $props();

  type ReplayProps = {
    capture: ParsedRaceCapture;
    ensemble?: RaceTrajectory[];
    ensembleGroups?: EnsembleRunnerGroup[];
    ensemblePicked?: number[];
    ensembleWinRates?: number[];
    ensembleSkills?: EnsembleSkillTrack;
    ensembleHeading?: Snippet;
    selected?: string;
    suspended?: boolean;
    overviewOnly?: boolean;
    focus?: { runner: number; time?: number };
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
  };

  let Replay = $state.raw<Component<ReplayProps, object, 'selected'>>(),
    laneWidth = $state<number>(),
    skillCatalog = $state.raw<Map<number, SkillData>>();

  onMount(() => {
    let alive = true;
    void import('@/pages/competitive/race-analysis/replay/RaceReplay.svelte').then((module) => {
      if (alive) Replay = module.default as unknown as Component<ReplayProps, object, 'selected'>;
    });

    void loadSkills()
      .then((catalog) => {
        if (alive) skillCatalog = catalog;
      })
      .catch(() => {});

    // Lane positions are stored relative to the track width; the replay reads them back with the same course metadata.
    void loadReplayCourses()
      .then((data) => {
        if (alive)
          laneWidth = (course ? (data.courses[course.course_id]?.laneMax ?? 11250) : 11250) / 1000;
      })
      .catch(() => {
        if (alive) laneWidth = 11.25;
      });

    return () => {
      alive = false;
    };
  });

  const built = $derived.by(() => {
    if (!course || laneWidth === undefined || !result.report?.telemetry) return undefined;
    try {
      return { ensemble: telemetryEnsemble(result, umas, course, laneWidth, track) };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : 'The mean race could not be built.'
      };
    }
  });

  const ensemble = $derived(built?.ensemble);
  const skillTrack = $derived.by(() => {
    if (!ensemble) return undefined;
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
  const waiting = $derived(
    Boolean(course) && Boolean(result.report?.telemetry) && (laneWidth === undefined || !Replay)
  );

  // The replay follows a runner by index; in this replay that index is the report's source index.
  let selected = $state(String(untrack(() => source ?? 0)));

  $effect(() => {
    if (source !== undefined) selected = String(source);
  });

  $effect(() => {
    const value = Number(selected);
    if (Number.isInteger(value) && value !== untrack(() => source)) source = value;
  });

  // Open on the typical moment the winner crosses the line, where the field spread shows the final margins; Play runs the race from the start.
  const focus = $derived.by(() => {
    if (!ensemble) return undefined;
    const winners = ensemble.trajectories
      .map((trajectory) => Math.min(...trajectory.finishTimes))
      .sort((a, b) => a - b);

    return { runner: untrack(() => source ?? 0), time: winners[winners.length >> 1] };
  });

  const races = $derived(
    ensemble
      ? (ensemble.trajectories.length < ensemble.runs
          ? ensemble.trajectories.length.toLocaleString('en-US') +
            ' of ' +
            ensemble.runs.toLocaleString('en-US')
          : ensemble.runs.toLocaleString('en-US')) + ' races'
      : ''
  );

  const winRates = $derived.by(() => {
    const counts = Array<number>(umas.length).fill(0);
    for (const order of result.finish_order) {
      const winner = order[0];
      if (winner !== undefined && winner >= 0 && winner < counts.length) counts[winner]!++;
    }

    const total = Math.max(1, result.runs);
    return counts.map((wins) => (wins / total) * 100);
  });

  const teamGroups = $derived.by((): EnsembleRunnerGroup[] | undefined => {
    const byTeam = new Map<number, { color?: string; indices: number[] }>();
    umas.forEach((uma, index) => {
      if (!uma.teamId) return;

      const entry = byTeam.get(uma.teamId) ?? { color: uma.teamColor, indices: [] };
      entry.indices.push(index);
      byTeam.set(uma.teamId, entry);
    });

    if (byTeam.size < 2) return undefined;

    return [...byTeam.entries()].map(([teamId, entry]) => ({
      id: 'sim-team-' + teamId,
      label: simulatorTeamLabel(teamId, entry.color),
      color: entry.color,
      indices: entry.indices
    }));
  });
  const titleText = $derived('Mean race' + (races ? ' over ' + races : ''));
  const descriptionText =
    'Every sampled race stacked on the track with a distinct colored shape per Uma. Sparse outliers stay subtle while overlapping runs brighten into dense cores, or switch to Density or Spread for contours and bell curves. Toggle Umas or teams below to compare matchups.';
</script>

<section
  id="simulation-course"
  class="mean-replay"
  aria-label="Mean race replay"
>
  <ChartFrame
    id="simulation-mean-replay"
    compact
    showHeader={!(ensemble && Replay)}
    title={titleText}
    state={ensemble && Replay ? 'ready' : waiting ? 'loading' : 'empty'}
    description={descriptionText}
    emptyTitle={built?.error ? 'Mean race unavailable' : 'Race telemetry unavailable'}
    emptyDetail={built?.error ??
      (course
        ? 'This batch has no per-race telemetry. Run it again to watch the mean race.'
        : 'Pick a course to watch the mean race.')}
  >
    {#if ensemble && Replay}
      <Replay
        capture={ensemble.mean}
        ensemble={ensemble.trajectories}
        ensembleGroups={teamGroups}
        ensemblePicked={picked}
        ensembleWinRates={winRates}
        ensembleSkills={skillTrack}
        bind:selected
        overviewOnly
        {focus}
        {suspended}
      >
        {#snippet ensembleHeading()}
          <h3 id="simulation-mean-replay-title">{titleText}</h3>
          <InspectPopover
            label={'About ' + titleText}
            openOnHover
          >
            {#snippet trigger()}
              <InfoIcon />
            {/snippet}
            <p class="about-text">{descriptionText}</p>
          </InspectPopover>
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
          <SimulatorSkillWindows
            {result}
            {umas}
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
        {/snippet}
      </Replay>
    {/if}
  </ChartFrame>
</section>

<style>
  .mean-replay {
    min-width: 0;
    margin-bottom: 8px;
  }
  .mean-replay :global(.chart-frame) {
    padding: 8px 10px;
  }
  .about-text {
    max-width: 44ch;
    margin: 0;
    color: var(--color-text);
    font-size: 12px;
    line-height: 1.5;
  }
</style>
