<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
  import type { RaceTrajectory } from '@/lib/race/replay/race-ensemble';
  import { raceTimeAtDistance } from '@/lib/race/replay/race-replay';
  import type { MonteCarloResult } from '@/pages/simulator/simulator-repository';
  import { loadReplayCourses, type Course } from '../../replay/replay-course';
  import { captureTelemetryEnsemble } from '../../replay/ensemble/capture-ensemble';
  import {
    buildEnsembleSkillTrack,
    type EnsembleSkillTrack
  } from '../../replay/ensemble/ensemble-skills';
  import type { EnsembleRunnerGroup } from '../../replay/ensemble/ReplayEnsembleRunners.svelte';
  import type { OddsGroup } from './estimate-groups';

  let {
    capture,
    result,
    groups,
    course,
    distance,
    teamColor
  }: {
    capture: ParsedRaceCapture;
    result: MonteCarloResult;
    groups: OddsGroup[];
    course?: Course;
    distance?: number;
    teamColor: (runner: RaceRunner) => string;
  } = $props();

  type ReplayProps = {
    capture: ParsedRaceCapture;
    ensemble?: RaceTrajectory[];
    ensembleGroups?: EnsembleRunnerGroup[];
    ensembleWinRates?: number[];
    ensembleSkills?: EnsembleSkillTrack;
    persistSettings?: boolean;
    selected?: string;
    overviewOnly?: boolean;
    focus?: { runner: number; time?: number };
  };

  const id = $props.id();

  let open = $state(true);
  let selected = $state('0');
  let Replay = $state.raw<Component<ReplayProps, object, 'selected'>>();
  let courseLaneWidth = $state<number>();
  let skillCatalog = $state.raw<Map<number, SkillData>>();

  onMount(() => {
    let active = true;

    void import('../../replay/RaceReplay.svelte').then((module) => {
      if (active) Replay = module.default as unknown as Component<ReplayProps, object, 'selected'>;
    });

    void loadSkills()
      .then((catalog) => {
        if (active) skillCatalog = catalog;
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  });

  $effect(() => {
    const capturedWidth = capture.laneDistanceMax;
    const courseId = capture.courseId;
    if (
      (capturedWidth !== undefined && capturedWidth > 0) ||
      course?.laneMax !== undefined ||
      !courseId
    ) {
      courseLaneWidth = undefined;
      return;
    }

    let active = true;
    void loadReplayCourses()
      .then((data) => {
        if (!active) return;

        const laneMax = data.courses[courseId]?.laneMax;
        courseLaneWidth = laneMax ? laneMax / 1000 : undefined;
      })
      .catch(() => {
        if (active) courseLaneWidth = undefined;
      });

    return () => {
      active = false;
    };
  });

  const laneWidth = $derived.by(() => {
    if (course?.laneMax) return course.laneMax / 1000;

    const capturedWidth = capture.laneDistanceMax;
    if (capturedWidth !== undefined && capturedWidth > 0) {
      return capturedWidth > 3 ? capturedWidth : 11.25 * capturedWidth;
    }

    return courseLaneWidth ?? 11.25;
  });

  const built = $derived.by(() => {
    if (!result.report?.telemetry) return undefined;

    try {
      return captureTelemetryEnsemble(result, capture, {
        distance: course?.distance ?? distance ?? capture.raceDistance,
        laneWidth
      });
    } catch {
      return undefined;
    }
  });

  $effect(() => {
    const runners = built?.mean.runners;
    if (!runners?.length) return;

    const current = Number(selected);
    if (!runners.some((runner) => runner.index === current)) {
      selected = String(runners[0]!.index);
    }
  });

  const focus = $derived.by(() => {
    if (!built) return undefined;

    const winners = built.trajectories
      .map((trajectory) => Math.min(...trajectory.finishTimes))
      .sort((a, b) => a - b);

    return { runner: 0, time: winners[winners.length >> 1] };
  });

  const teamGroups = $derived.by((): EnsembleRunnerGroup[] | undefined => {
    if (groups.length < 2 || groups[0]?.kind !== 'team') return undefined;

    return groups.map((group) => {
      const member = group.runners[0]?.runner;
      return {
        id: 'estimate-team-' + (group.kind === 'team' ? group.team : 'field'),
        label: group.kind === 'team' ? group.label : 'Field',
        color: group.kind === 'team' && member ? teamColor(member) : undefined,
        own: group.kind === 'team' ? group.own : false,
        indices: group.runners.map((entry) => entry.source)
      };
    });
  });

  const winRates = $derived.by(() => {
    const count = built?.mean.runners.length ?? capture.runners.length;
    const counts = Array<number>(count).fill(0);

    for (const order of result.finish_order) {
      const winner = order[0];
      if (winner !== undefined && winner >= 0 && winner < counts.length) counts[winner]!++;
    }

    const total = Math.max(1, result.runs);
    return counts.map((wins) => (wins / total) * 100);
  });

  const skillTrack = $derived.by(() => {
    if (!built) return undefined;
    const frames = built.mean.frames;
    const startTime = frames[0]?.time ?? 0;
    const endTime = frames[frames.length - 1]?.time ?? 120;
    return buildEnsembleSkillTrack({
      result,
      skillCatalog,
      startTime,
      endTime,
      timeAtDistance: (value) => raceTimeAtDistance(frames, value)
    });
  });

  const summaryText = $derived(
    built ? built.trajectories.length.toLocaleString('en-US') + ' races stacked on the track' : ''
  );
</script>

{#if built}
  <section
    class="estimate-replay-card"
    aria-label="Simulated race display"
  >
    <Disclosure
      {id}
      title="Race display"
      description={summaryText}
      compact
      bind:open
    >
      {#if open}
        {#if Replay}
          <Replay
            capture={built.mean}
            ensemble={built.trajectories}
            ensembleGroups={teamGroups}
            ensembleWinRates={winRates}
            ensembleSkills={skillTrack}
            persistSettings={false}
            bind:selected
            overviewOnly
            {focus}
          />
        {:else}
          <div class="estimate-replay-loading">
            <Spinner
              centered
              label="Loading race display…"
            />
          </div>
        {/if}
      {/if}
    </Disclosure>
  </section>
{/if}

<style>
  .estimate-replay-card {
    min-width: 0;
  }
  .estimate-replay-loading {
    min-height: 160px;
    display: grid;
    place-items: center;
  }
</style>
