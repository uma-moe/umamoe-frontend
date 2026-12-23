<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import { loadCharacters } from '@/lib/game-data/characters';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import { runnerName } from '@/pages/competitive/race-analysis/race-character-display';
  import type { DetailedSimulation } from '@/pages/competitive/race-analysis/detailed-simulation';
  import { missingSimulationInput } from '@/pages/competitive/race-analysis/detailed-simulation';
  import RaceReplay from '@/pages/competitive/race-analysis/replay/RaceReplay.svelte';
  import {
    loadReplayCourses,
    resolveReplayCourses,
    type CourseData
  } from '@/pages/competitive/race-analysis/replay/replay-course';
  import {
    recordedImpactRace,
    type SkillImpactRace
  } from '@/pages/competitive/race-analysis/simulation/skill-impact';
  import {
    provideSkillImpacts,
    RaceSkillImpacts
  } from '@/pages/competitive/race-analysis/simulation/skill-impact.svelte';
  import { resimulateRace } from '@/services/race/race-resimulation';

  interface Props {
    captures: ParsedRaceCapture[];
    title: string;
    subtitle?: string;
    sourceLabel?: string;
    liveEnded?: boolean;
    courses?: CourseData;
    onClose: () => void;
  }

  let {
    captures,
    title,
    subtitle,
    sourceLabel,
    liveEnded = false,
    courses: initialCourses,
    onClose
  }: Props = $props();

  let loadedCaptures = $state.raw<ParsedRaceCapture[]>([]);
  let selectedRound = $state('0');
  let courses = $state.raw<CourseData | undefined>(undefined);
  let skillCatalog = $state.raw<Map<number, SkillData> | undefined>(undefined);
  let skillNames = $state.raw(new Map<number, string>());
  let simulating = $state.raw<ParsedRaceCapture['original']>(undefined);
  let simulationFailures = $state.raw(new Map<ParsedRaceCapture['original'], string>());
  let courseLookupFailed = $state(false);
  let skillLookupFailed = $state(false);
  let sessionBusy = $state(false);

  let sessionController: AbortController | undefined;
  let hydrationSeq = 0;

  const skillImpacts = new RaceSkillImpacts();
  provideSkillImpacts(skillImpacts);

  const effectiveCourses = $derived(initialCourses ?? courses);

  const resolvedCaptures = $derived(
    loadedCaptures.map((capture) => {
      const courseDistance =
        capture.courseId !== undefined
          ? effectiveCourses?.courses[String(capture.courseId)]?.distance
          : undefined;

      return {
        ...capture,
        raceDistance: courseDistance ?? capture.raceDistance
      };
    })
  );

  const activeIndex = $derived.by(() => {
    const parsed = Number(selectedRound);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed >= resolvedCaptures.length) {
      return 0;
    }

    return parsed;
  });

  const active = $derived(resolvedCaptures[activeIndex]);

  const roundOptions = $derived<Segment[]>(
    resolvedCaptures.map((capture, index) => {
      const round = capture.teamTrial?.round ?? index + 1;

      return { value: String(index), label: `Round ${round}`, short: `R${round}` };
    })
  );

  const activeSimulation = $derived.by((): DetailedSimulation => {
    if (!active || active.detailed) return { status: 'ready' };

    if (!active.original || !active.courseId) {
      return { status: 'unavailable', reason: missingSimulationInput };
    }

    const failure = simulationFailures.get(active.original);
    if (failure !== undefined) {
      return { status: 'failed', reason: failure };
    }

    return { status: simulating === active.original ? 'running' : 'queued' };
  });

  const impactRace = $derived.by((): SkillImpactRace | undefined => {
    if (!active || !active.original || !active.courseId || activeSimulation.status !== 'ready') {
      return undefined;
    }

    return recordedImpactRace(active);
  });

  function awaitsSimulation(capture: ParsedRaceCapture): boolean {
    return (
      Boolean(capture.original) &&
      Boolean(capture.courseId) &&
      capture.frames.length > 0 &&
      !capture.detailed &&
      !simulationFailures.has(capture.original)
    );
  }

  function nextSimulation(): ParsedRaceCapture | undefined {
    if (active && awaitsSimulation(active)) return active;

    return resolvedCaptures.find(awaitsSimulation);
  }

  function keepSimulation(result: ParsedRaceCapture): void {
    loadedCaptures = loadedCaptures.map((capture) =>
      capture.original === result.original ? result : capture
    );
  }

  async function hydrateCaptures(input: ParsedRaceCapture[], seq: number): Promise<void> {
    const working = input.map((capture) => ({
      ...capture,
      runners: capture.runners.map((runner) => ({ ...runner }))
    }));

    try {
      await resolveReplayCourses(working);
    } catch {
      // Keep captures usable even if course lookup fails.
    }

    try {
      const characters = await loadCharacters();
      for (const capture of working) {
        for (const runner of capture.runners) {
          runner.name = runnerName(runner, characters);
        }
      }
    } catch {
      // Keep fallback runner names if character lookup fails.
    }

    if (seq !== hydrationSeq) return;

    loadedCaptures = working;
    void resimulateSession();
  }

  async function resimulateSession(): Promise<void> {
    if (sessionBusy) return;

    const controller = new AbortController();
    sessionController = controller;
    sessionBusy = true;

    try {
      for (let target = nextSimulation(); target; target = nextSimulation()) {
        if (controller.signal.aborted) break;

        simulating = target.original;
        try {
          const result = await resimulateRace(target, target.courseId ?? 0, {
            signal: controller.signal
          });
          if (!controller.signal.aborted) {
            keepSimulation(result);
          }
        } catch (error) {
          if (controller.signal.aborted) break;

          const reason = error instanceof Error ? error.message : 'Resimulation failed.';
          const nextFailures = new Map(simulationFailures);
          nextFailures.set(target.original, reason);
          simulationFailures = nextFailures;
        }
      }
    } finally {
      if (sessionController === controller) {
        sessionBusy = false;
        simulating = undefined;
      }
    }
  }

  function retrySimulation(): void {
    if (!active?.original) return;

    const nextFailures = new Map(simulationFailures);
    nextFailures.delete(active.original);
    simulationFailures = nextFailures;
    void resimulateSession();
  }

  $effect(() => {
    const incoming = captures;
    untrack(() => {
      hydrationSeq += 1;
      const currentSeq = hydrationSeq;
      sessionController?.abort();
      sessionController = undefined;
      sessionBusy = false;
      simulating = undefined;
      simulationFailures = new Map();
      selectedRound = '0';
      skillImpacts.reset();
      loadedCaptures = incoming;

      if (incoming.length > 0) {
        void hydrateCaptures(incoming, currentSeq);
      }
    });
  });

  $effect(() => {
    const race = impactRace;
    if (race) {
      untrack(() => skillImpacts.prepare(race));
    }
  });

  onMount(() => {
    if (!initialCourses) {
      void loadReplayCourses()
        .then((value) => {
          courses = value;
        })
        .catch(() => {
          courseLookupFailed = true;
        });
    }

    void loadSkills()
      .then((catalog) => {
        skillCatalog = catalog;
        skillNames = new Map([...catalog].map(([id, skill]) => [id, skill.name]));
      })
      .catch(() => {
        skillLookupFailed = true;
      });
  });

  onDestroy(() => {
    hydrationSeq += 1;
    sessionController?.abort();
    skillImpacts.reset();
  });
</script>

<section
  class="race-viewer"
  aria-label="Race analysis"
>
  <header class="race-viewer-bar">
    <Button
      variant="secondary"
      size="sm"
      icon="arrow-left"
      ariaLabel="Back to races"
      title="Back to races"
      onclick={onClose}
    >
      Back
      <span class="back-label">to races</span>
    </Button>

    <div class="race-viewer-heading">
      <strong {title}>{title}</strong>
      {#if subtitle}
        <span>{subtitle}</span>
      {/if}
    </div>

    {#if liveEnded}
      <Badge tone="neutral">Live race ended</Badge>
    {:else if sourceLabel}
      <Badge tone="neutral">{sourceLabel}</Badge>
    {/if}

    {#if roundOptions.length > 1}
      <div class="race-viewer-rounds">
        <SegmentedControl
          label="Select round"
          compact
          options={roundOptions}
          bind:value={selectedRound}
        />
      </div>
    {/if}
  </header>

  {#if active?.frames.length}
    {#if (courseLookupFailed && !effectiveCourses) || skillLookupFailed}
      <Banner
        title="Some race details are unavailable"
        tone="warning"
        reportable={false}
      >
        {#if courseLookupFailed && !effectiveCourses}
          The replay uses the recorded distance.
        {/if}
        {#if skillLookupFailed}
          Skill names could not be loaded.
        {/if}
      </Banner>
    {/if}

    <RaceReplay
      capture={active}
      replayFirst
      {skillNames}
      {skillCatalog}
      hasSession={false}
      persistSettings={false}
      simulation={activeSimulation}
      onretrysimulation={retrySimulation}
    />
  {:else}
    <EmptyState
      compact
      icon="race"
      title={active ? 'No replay frames for this round' : 'No races recorded'}
    />
  {/if}
</section>

<style>
  @import './companion-race-viewer.css';
</style>
