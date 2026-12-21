<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { Spring } from 'svelte/motion';
  import { MediaQuery } from 'svelte/reactivity';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import { loadCharacters } from '@/lib/game-data/characters';
  import { loadSkills } from '@/lib/game-data/skills/skills';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import { trackDetailName } from '@/lib/race/replay/race-display';
  import { replayViewport } from '@/lib/race/replay/race-replay';
  import { runnerName } from '@/pages/competitive/race-analysis/race-character-display';
  import {
    runnerCallouts,
    skillWindows
  } from '@/pages/competitive/race-analysis/replay/replay-callouts';
  import {
    loadReplayCourses,
    loadReplayGeometry,
    resolveReplayCourses,
    type CourseData,
    type CourseShape
  } from '@/pages/competitive/race-analysis/replay/replay-course';
  import { defaultReplayToggles } from '@/pages/competitive/race-analysis/replay/replay-display';
  import {
    finishCentre,
    finishFocus
  } from '@/pages/competitive/race-analysis/replay/replay-finish-camera';
  import { ReplayState } from '@/pages/competitive/race-analysis/replay/replay-state.svelte';
  import ReplayDisplayOptions from '@/pages/competitive/race-analysis/replay/ReplayDisplayOptions.svelte';
  import ReplayCourseMap from '@/pages/competitive/race-analysis/replay/map/ReplayCourseMap.svelte';
  import ReplayPositionStage from '@/pages/competitive/race-analysis/replay/stage/ReplayPositionStage.svelte';
  import ReplayRoster from '@/pages/competitive/race-analysis/replay/stage/ReplayRoster.svelte';
  import ReplayStageTools from '@/pages/competitive/race-analysis/replay/stage/ReplayStageTools.svelte';
  import {
    buildLiveRaceTimeline,
    formatClock,
    liveRacePhaseLabel,
    pickLiveInitialRunner,
    visibleLiveRaceEvents,
    type LiveRaceEventKind
  } from './live-race-feed';

  interface Props {
    captures: ParsedRaceCapture[];
    title: string;
    subtitle?: string;
    liveEnded?: boolean;
    onanalyze: () => void;
    onclose: () => void;
  }

  const VIEW_OPTIONS: Segment[] = [
    { value: 'positions', label: 'Race positions', short: 'Positions' },
    { value: 'map', label: 'Course map', short: 'Map' }
  ];

  const SPEED_OPTIONS: Segment[] = [
    { value: '0.5', label: '0.5x', short: '0.5x' },
    { value: '1', label: '1x', short: '1x' },
    { value: '2', label: '2x', short: '2x' },
    { value: '3', label: '3x', short: '3x' }
  ];

  const EVENT_BADGE_LABELS: Record<LiveRaceEventKind, string> = {
    phase: 'Phase',
    skill: 'Skill',
    rushed: 'Rushed',
    finish: 'Finish'
  };

  const EVENT_BADGE_TONES: Record<LiveRaceEventKind, 'neutral' | 'accent' | 'warning' | 'success'> =
    {
      phase: 'neutral',
      skill: 'accent',
      rushed: 'warning',
      finish: 'success'
    };

  const EMPTY_CAPTURE: ParsedRaceCapture = {
    source: 'horseact',
    fileName: 'empty-live.json',
    track: {},
    runners: [],
    frames: [],
    events: []
  };

  let { captures, title, subtitle, liveEnded = false, onanalyze, onclose }: Props = $props();

  let loadedCaptures = $state.raw<ParsedRaceCapture[]>([]);
  let selectedRound = $state('0');
  let selected = $state('0');
  let courses = $state.raw<CourseData | undefined>(undefined);
  let shapes = $state.raw<Record<string, CourseShape> | undefined>(undefined);
  let skillNames = $state.raw(new Map<number, string>());
  let geometryError = $state('');
  let fullscreenError = $state('');
  let focusView = $state('positions');
  let settingsOpen = $state(false);
  let trackOverride = $state('');
  let windowMeters = $state(80);
  let laneScaleMode = $state('fixed');
  let mapLaneSpacing = $state('doubled');
  let toggles = $state(defaultReplayToggles());
  let visibility = $state<Record<number, number>>({});
  let fullscreenTarget = $state<HTMLDivElement>();
  let fullscreen = $state(false);
  let fieldWidth = $state(0);

  let hydrationSeq = 0;

  const phone = new MediaQuery('max-width: 767px');
  const wideStage = new MediaQuery('min-width: 951px');

  const resolvedCaptures = $derived(
    loadedCaptures.map((capture) => {
      const courseDistance =
        capture.courseId !== undefined
          ? courses?.courses[String(capture.courseId)]?.distance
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

  const activeCapture = $derived(resolvedCaptures[activeIndex]);
  const capture = $derived(activeCapture ?? EMPTY_CAPTURE);
  const trackId = $derived(trackOverride || String(capture.courseId ?? ''));
  const course = $derived(courses?.courses[trackId]);
  const mapPrimary = $derived(focusView === 'map');

  const roundOptions = $derived<Segment[]>(
    resolvedCaptures.map((item, index) => ({
      value: String(index),
      label: item.teamTrial ? `Round ${item.teamTrial.round}` : `Round ${index + 1}`,
      short: item.teamTrial ? `R${item.teamTrial.round}` : `R${index + 1}`
    }))
  );

  const showField = $derived(toggles.field && !phone.current);
  const fieldOverlay = $derived(wideStage.current && toggles.field);
  const fieldInset = $derived(fieldOverlay ? fieldWidth + 20 : 0);

  const replay = new ReplayState({
    capture: () => capture,
    ensemble: () => undefined,
    showSkills: () => toggles.skills,
    visibility: () => visibility,
    onVisibilityChange: (next) => (visibility = next),
    selected: () => selected,
    course: () => course,
    distance: () => course?.distance ?? shapes?.[trackId]?.distance
  });

  const windows = $derived(skillWindows(capture));
  const callouts = $derived(
    runnerCallouts({
      capture,
      windows,
      frame: replay.frame,
      time: replay.time,
      skillNames,
      skills: toggles.skills,
      modes: toggles.raceModes
    })
  );

  const viewport = $derived(
    replayViewport(
      replay.leader,
      replay.bounds.distanceMax,
      windowMeters,
      laneScaleMode === 'fixed'
        ? 0
        : Math.max(0, ...(replay.frame?.horses.map((h) => h.lanePosition) ?? []))
    )
  );

  const laneScale = new Spring(500, { stiffness: 0.035, damping: 0.4, precision: 0.001 });
  const laneTarget = $derived(
    laneScaleMode === 'fixed' ? Math.max(6000, replay.bounds.laneMax) : viewport.laneMax
  );
  const displayedLaneMax = $derived(laneScaleMode === 'fixed' ? laneTarget : laneScale.current);

  function cameraWindow(length: number) {
    const distanceMax = replay.bounds.distanceMax;
    const distance = Math.max(0, Math.min(distanceMax, replay.leader));
    const edge = Math.min(1, distance / length);
    const following = distance - length * 0.3 * edge * edge * (3 - 2 * edge);
    const center = finishCentre(following, {
      leader: distance,
      finish: distanceMax,
      window: length
    });

    return { min: center - length / 2, max: center + length / 2 };
  }

  const positionViewport = $derived(cameraWindow(viewport.max - viewport.min));
  const finishProgress = $derived(
    finishFocus(
      replay.leader,
      replay.bounds.distanceMax,
      positionViewport.max - positionViewport.min
    )
  );

  const timeline = $derived(
    buildLiveRaceTimeline(capture, {
      skillNames,
      distanceMax: replay.bounds.distanceMax
    })
  );
  const visibleEvents = $derived(visibleLiveRaceEvents(timeline, replay.time));

  const isFinished = $derived(
    capture.frames.length > 0 && replay.time >= replay.bounds.endTime - 1e-4
  );
  const hasStarted = $derived(replay.time > replay.bounds.startTime + 1e-4);

  const phaseLabel = $derived(
    liveRacePhaseLabel(replay.readoutLeader, replay.bounds.distanceMax, isFinished)
  );
  const phaseTone = $derived<'neutral' | 'accent' | 'warning' | 'success'>(
    isFinished
      ? 'success'
      : phaseLabel === 'Final stretch'
        ? 'warning'
        : phaseLabel === 'At gate'
          ? 'neutral'
          : 'accent'
  );

  const displayedDistance = $derived(
    Math.round(Math.min(replay.readoutLeader, replay.bounds.distanceMax))
  );
  const totalDistance = $derived(Math.round(replay.bounds.distanceMax));
  const progressPercent = $derived(
    replay.bounds.distanceMax > 0
      ? Math.min(100, Math.max(0, (replay.readoutLeader / replay.bounds.distanceMax) * 100))
      : 0
  );

  const conditionParts = $derived.by(() => {
    const parts: string[] = [];
    if (course) {
      parts.push(`${Math.round(course.distance).toLocaleString('en-US')} m`);
      if (course.surface === 1) parts.push('Turf');
      else if (course.surface === 2) parts.push('Dirt');
    } else if (capture.raceDistance && capture.raceDistance > 0) {
      parts.push(`${Math.round(capture.raceDistance).toLocaleString('en-US')} m`);
    }

    if (capture.track.condition) parts.push(trackDetailName('condition', capture.track.condition));
    if (capture.track.weather) parts.push(trackDetailName('weather', capture.track.weather));
    if (capture.track.season) parts.push(trackDetailName('season', capture.track.season));
    return parts;
  });

  const playButtonLabel = $derived.by(() => {
    if (replay.playing) return 'Pause';
    if (isFinished) return 'Replay race';
    if (hasStarted) return 'Resume';
    return 'Start race';
  });

  const raceIdentity = $derived(capture.original ?? `${capture.fileName}#${activeIndex}`);
  let laneScaleCapture: ParsedRaceCapture | undefined;

  async function hydrateCaptures(input: ParsedRaceCapture[], seq: number): Promise<void> {
    const working = input.map((item) => ({
      ...item,
      runners: item.runners.map((runner) => ({ ...runner }))
    }));

    try {
      await resolveReplayCourses(working);
    } catch {
      // Keep captures usable if course resolution fails.
    }

    try {
      const characters = await loadCharacters();
      for (const item of working) {
        for (const runner of item.runners) {
          runner.name = runnerName(runner, characters);
        }
      }
    } catch {
      // Keep fallback runner names if character data fails.
    }

    if (seq !== hydrationSeq) return;
    loadedCaptures = working;
  }

  async function loadGeometry(): Promise<void> {
    geometryError = '';
    try {
      shapes = await loadReplayGeometry();
    } catch {
      geometryError = 'Course geometry could not be loaded from resources.';
    }
  }

  function restartRace(): void {
    replay.pause();
    replay.seek(0);
  }

  async function toggleFullscreen(): Promise<void> {
    fullscreenError = '';
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await fullscreenTarget?.requestFullscreen();
      }
    } catch {
      fullscreenError = 'Fullscreen is unavailable in this browser.';
    }
  }

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || settingsOpen) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code !== 'Space') return;

    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest('input, textarea, select, button, a, [contenteditable="true"]')
    ) {
      return;
    }

    if (capture.frames.length === 0) return;

    event.preventDefault();
    replay.play();
  }

  $effect(() => {
    const incoming = captures;
    untrack(() => {
      hydrationSeq += 1;
      const currentSeq = hydrationSeq;
      replay.pause();
      selectedRound = '0';
      loadedCaptures = incoming;

      if (incoming.length > 0) {
        void hydrateCaptures(incoming, currentSeq);
      }
    });
  });

  $effect(() => {
    raceIdentity;
    untrack(() => {
      replay.pause();
      replay.seek(0);
      selected = pickLiveInitialRunner(capture);
      trackOverride = '';
      visibility = {};
    });
  });

  $effect(() => {
    const instant = laneScaleMode === 'fixed' || laneScaleCapture !== capture;
    laneScaleCapture = capture;
    void laneScale.set(laneTarget, { instant }).catch(() => {});
  });

  onMount(() => {
    let alive = true;

    void loadReplayCourses()
      .then((value) => {
        if (alive) courses = value;
      })
      .catch(() => {});

    void loadSkills()
      .then((catalog) => {
        if (alive) {
          skillNames = new Map([...catalog].map(([id, skill]) => [id, skill.name]));
        }
      })
      .catch(() => {});

    void loadGeometry();

    return () => {
      alive = false;
    };
  });

  onDestroy(() => {
    hydrationSeq += 1;
    replay.pause();
    void laneScale.set(laneScale.current, { instant: true });
  });
</script>

<svelte:document
  onvisibilitychange={() => {
    if (document.hidden) replay.pause();
  }}
/>

<svelte:window
  onkeydown={handleWindowKeydown}
  onfullscreenchange={() => (fullscreen = Boolean(document.fullscreenElement))}
/>

<section
  class="live-watch track-palette"
  data-surface={course?.surface === 2 ? 'dirt' : 'turf'}
  aria-label="Live race watch"
>
  {#if liveEnded}
    <Banner
      title="Live race ended"
      tone="info"
      reportable={false}
    >
      The race has concluded in-game. Watch it finish here, or open full analysis anytime.
    </Banner>
  {/if}

  {#if fullscreenError}
    <Banner
      title={fullscreenError}
      tone="warning"
      reportable={false}
      dismissible
      ondismiss={() => (fullscreenError = '')}
    />
  {/if}

  <header class="live-watch-header">
    <div class="live-watch-identity">
      <div class="live-watch-badges">
        <Badge tone={liveEnded ? 'warning' : 'accent'}>
          {liveEnded ? 'Ended' : 'Live'}
        </Badge>
        <Badge tone={phaseTone}>{phaseLabel}</Badge>
        <output
          class="live-watch-clock"
          aria-live="off"
        >
          {formatClock(replay.readoutTime)}
        </output>
      </div>
      <div class="live-watch-heading">
        <strong>{title}</strong>
        {#if conditionParts.length > 0 || subtitle}
          <span class="live-watch-conditions">
            {conditionParts.join(' / ')}
            {#if conditionParts.length > 0 && subtitle}
              <span>({subtitle})</span>
            {:else if subtitle}
              {subtitle}
            {/if}
          </span>
        {/if}
      </div>
    </div>

    <div class="live-watch-header-actions">
      {#if resolvedCaptures.length > 1}
        <div class="live-watch-rounds">
          <SegmentedControl
            label="Select round"
            compact
            options={roundOptions}
            bind:value={selectedRound}
          />
        </div>
      {/if}
      <Button
        variant="secondary"
        size="sm"
        icon="analysis"
        onclick={onanalyze}
      >
        Open full analysis
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon="arrow-left"
        onclick={onclose}
      >
        Back to races
      </Button>
    </div>
  </header>

  {#if !activeCapture || activeCapture.frames.length === 0}
    <div class="live-watch-empty">
      <EmptyState
        icon="race"
        title="No replay frames available"
        description="This round does not include decodable replay frame data."
      >
        {#snippet actions()}
          <Button
            variant="secondary"
            size="sm"
            icon="arrow-left"
            onclick={onclose}
          >
            Back to races
          </Button>
        {/snippet}
      </EmptyState>
    </div>
  {:else}
    <ReplayDisplayOptions
      {capture}
      {courses}
      frameIndex={replay.frameIndex}
      time={replay.time}
      onseek={replay.seek}
      allowFrameSeek={false}
      hiddenOptions={phone.current ? ['field'] : []}
      bind:open={settingsOpen}
      bind:trackOverride
      bind:windowMeters
      bind:laneScaleMode
      bind:mapLaneSpacing
      bind:toggles
    />

    <div
      class="live-watch-stage-card"
      bind:this={fullscreenTarget}
    >
      <div class="live-watch-stage-head">
        <SegmentedControl
          label="Primary replay view"
          compact
          options={VIEW_OPTIONS}
          bind:value={focusView}
        />
        <ReplayStageTools
          {fullscreen}
          onsettings={() => (settingsOpen = true)}
          onfullscreen={toggleFullscreen}
        />
      </div>

      <div class="live-watch-stage-frame">
        {#if !mapPrimary}
          <ReplayPositionStage
            {replay}
            {course}
            {toggles}
            {callouts}
            shape={shapes?.[trackId]}
            laneMax={displayedLaneMax}
            {laneTarget}
            {positionViewport}
            finishFocus={finishProgress}
            {visibility}
            {fieldInset}
            bind:selected
          />
        {:else if shapes}
          <ReplayCourseMap
            {replay}
            {toggles}
            {callouts}
            {course}
            shape={shapes[trackId]}
            viewDistance={courses?.baseViewDistance}
            viewport={positionViewport}
            {cameraWindow}
            laneMax={displayedLaneMax}
            {visibility}
            {fieldInset}
            doubledLanes={mapLaneSpacing === 'doubled'}
            onselectcourse={() => (settingsOpen = true)}
            bind:selected
          />
        {:else}
          <div class="live-watch-map-loading">
            {#if geometryError}
              <EmptyState
                compact
                icon="warning"
                title="Course map unavailable"
                description={geometryError}
              >
                {#snippet actions()}
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="refresh"
                    onclick={loadGeometry}
                  >
                    Retry course geometry
                  </Button>
                {/snippet}
              </EmptyState>
            {:else}
              <Spinner
                centered
                label="Loading course map"
              />
            {/if}
          </div>
        {/if}

        {#if showField && fieldOverlay}
          <ReplayRoster
            {replay}
            overlay
            showBlocked={toggles.blocked}
            bind:width={fieldWidth}
            bind:visibility
            bind:selected
          />
        {/if}
      </div>

      {#if showField && !fieldOverlay}
        <ReplayRoster
          {replay}
          overlay={false}
          showBlocked={toggles.blocked}
          bind:width={fieldWidth}
          bind:visibility
          bind:selected
        />
      {/if}
    </div>

    <div class="live-watch-controls">
      <div class="live-watch-transport">
        <Button
          variant="primary"
          size="sm"
          icon={replay.playing ? 'pause' : 'play'}
          onclick={replay.play}
        >
          {playButtonLabel}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon="restart"
          disabled={!hasStarted && !replay.playing}
          onclick={restartRace}
        >
          Restart
        </Button>
        <SegmentedControl
          label="Playback speed"
          compact
          options={SPEED_OPTIONS}
          bind:value={replay.speed}
        />
      </div>

      <div
        class="live-watch-progress"
        aria-label="Course distance progress"
      >
        <div class="live-watch-progress-meta">
          <span>Leader distance</span>
          <strong>
            {displayedDistance.toLocaleString('en-US')} m / {totalDistance.toLocaleString('en-US')}
            m
          </strong>
        </div>
        <div
          class="live-watch-progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={totalDistance}
          aria-valuenow={displayedDistance}
        >
          <div
            class="live-watch-progress-fill"
            style:width={`${progressPercent.toFixed(2)}%`}
          ></div>
        </div>
      </div>
    </div>

    {#if isFinished}
      <div
        class="live-watch-complete"
        role="status"
      >
        <div class="live-watch-complete-text">
          <Badge tone="success">Finished</Badge>
          <span>Race playback complete. Full diagnostics and results are ready.</span>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon="analysis"
          onclick={onanalyze}
        >
          Open full analysis
        </Button>
      </div>
    {/if}

    <section
      class="live-watch-feed"
      aria-labelledby="live-race-events-heading"
    >
      <div class="live-watch-feed-head">
        <h3 id="live-race-events-heading">Live events</h3>
        <Badge tone="neutral">{visibleEvents.length}</Badge>
      </div>

      {#if visibleEvents.length === 0}
        <div class="live-watch-feed-empty">
          {#if !hasStarted}
            Press Start race when the gate opens to follow live events.
          {:else}
            No events yet.
          {/if}
        </div>
      {:else}
        <ol
          class="live-watch-feed-list"
          aria-live="polite"
        >
          {#each visibleEvents as event (event.id)}
            <li class="live-watch-feed-row">
              <span class="live-watch-feed-time">{formatClock(event.time)}</span>
              <Badge tone={EVENT_BADGE_TONES[event.kind]}>{EVENT_BADGE_LABELS[event.kind]}</Badge>
              <span class="live-watch-feed-content">
                <strong>{event.title}</strong>
                {#if event.runnerName}
                  <span class="live-watch-feed-runner">
                    {#if event.gate !== undefined}
                      Gate {event.gate}
                    {/if}
                    {event.runnerName}
                  </span>
                {/if}
              </span>
              {#if event.detail}
                <span class="live-watch-feed-detail">{event.detail}</span>
              {/if}
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  {/if}
</section>

<style>
  @import '../../competitive/race-analysis/replay/track-palette.css';
  @import './companion-live-race-watch.css';
</style>
