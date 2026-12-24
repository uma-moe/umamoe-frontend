<script lang="ts">
  import { getAbortSignal, onDestroy, onMount, tick, untrack } from 'svelte';
  import { authReady, recordsAccess } from '@/services/auth/auth-state';
  import { router } from '@/routes/router';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import { receiveRaceAnalysis, sharedRaceAnalysis, takeRaceToken } from './race-handoff';
  import AppPage from '@/layouts/AppPage.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import { readRaceCaptures, type ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import { groupMultiRaceCaptures } from '@/lib/race/multi-race-analysis';
  import { resimulateRace } from '@/services/race/race-resimulation';
  import { loadCharacters } from '@/lib/game-data/characters';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import { runnerName } from './race-character-display';
  import { demoSkillCatalog, demoSkills, makeDemoRaces } from '@/pages/competitive/demo-races';
  import { setPendingTeamTrialsFiles } from '@/pages/competitive/team-trials/team-trials-handoff';
  import RaceReplay from './replay/RaceReplay.svelte';
  import RaceStart from './start/RaceStart.svelte';
  import RaceUploadDialog from './RaceUploadDialog.svelte';
  import RaceSourceBar from './RaceSourceBar.svelte';
  import RaceSessionReport from './RaceSessionReport.svelte';
  import { downloadDetailedReplay, raceChoices } from './race-session';
  import { missingSimulationInput, type DetailedSimulation } from './detailed-simulation';
  import { loadReplayCourses, resolveReplayCourses, type CourseData } from './replay/replay-course';
  import { RaceSimulation } from './simulation/race-simulation.svelte';
  import { provideSkillImpacts, RaceSkillImpacts } from './simulation/skill-impact.svelte';
  import { recordedImpactRace, type SkillImpactRace } from './simulation/skill-impact';
  import { runnerAtSource } from './simulation/race-simulation';
  import RaceSimulationMenu from './simulation/RaceSimulationMenu.svelte';
  import RaceWinRates from './simulation/win-rates/RaceWinRates.svelte';

  const token = takeRaceToken();
  const share = $derived(router.route.search.share);
  let attempt = $state(0);
  let incoming = $state<'waiting' | 'error' | 'denied' | null>(
    token || location.search.includes('share=') ? 'waiting' : null
  );

  // Course resolution makes shallow copies, so identify original recordings by their frame arrays.
  const recordings = new WeakSet<ParsedRaceCapture['frames']>();
  let courses = $state<CourseData>();

  onMount(() => {
    void loadReplayCourses()
      .then((value) => (courses = value))
      .catch(() => {});
  });

  let captures = $state.raw<ParsedRaceCapture[]>([]),
    errors = $state<string[]>([]),
    teamTrialsNotice = $state<string[]>([]),
    loading = $state(false),
    demo = $state(false);

  let selected = $state('0'),
    group = $state('all'),
    uploadsOpen = $state(false),
    reportTarget = $state<HTMLElement>();

  let replayFocus = $state<{ runner: number; time?: number }>(),
    sessionBusy = $state(false),
    simulationErrors = $state<string[]>([]);

  let simulating = $state.raw<ParsedRaceCapture['original']>(),
    simulationFailures = $state.raw(new Map<ParsedRaceCapture['original'], string>());

  let sessionController: AbortController | undefined;

  const simulation = new RaceSimulation();
  const skillImpacts = new RaceSkillImpacts();
  provideSkillImpacts(skillImpacts);

  onDestroy(() => {
    sessionController?.abort();
    simulation.reset();
    skillImpacts.reset();
  });

  let skillCatalog = $state.raw<Map<number, SkillData>>();
  let skillNames = $state.raw(new Map<number, string>());

  onMount(() => {
    void loadSkills()
      .then((catalog) => {
        skillCatalog = catalog;
        skillNames = new Map([...catalog].map(([id, skill]) => [id, skill.name]));
      })
      .catch(() => {});
  });

  const resolvedCaptures: ParsedRaceCapture[] = $derived(
    captures.map((capture) => ({
      ...capture,
      raceDistance: courses?.courses[capture.courseId ?? '']?.distance ?? capture.raceDistance
    }))
  );

  const groups = $derived(groupMultiRaceCaptures(resolvedCaptures));
  const filtered = $derived(
    group === 'all' ? resolvedCaptures : (groups.find((item) => item.key === group)?.captures ?? [])
  );

  const active = $derived(captures[Number(selected)]);
  const activeFilteredIndex = $derived.by(() => {
    const resolved = resolvedCaptures[Number(selected)];
    if (!resolved) return undefined;
    const index = filtered.indexOf(resolved);
    return index >= 0 ? index : undefined;
  });
  const activeCourse = $derived(active ? courses?.courses[active.courseId ?? ''] : undefined);
  const choices = $derived(raceChoices(captures));

  const simulable = $derived(!demo && Boolean(active?.original) && Boolean(active?.courseId));
  const shownRerun = $derived(ofActive(simulation.rerun));
  const pendingRerun = $derived(ofActive(simulation.pendingRerun));
  const shownEstimate = $derived(ofActive(simulation.estimate));
  const shown = $derived(shownRerun?.capture ?? active);

  const resimulable = $derived(
    captures.filter((capture) => capture.original && !recordings.has(capture.frames))
  );
  const sessionProgress = $derived.by(() => {
    const finished = resimulable.filter(
      (capture) => capture.detailed || simulationFailures.has(capture.original)
    ).length;

    return Math.min(finished + 1, resimulable.length) + ' / ' + resimulable.length;
  });

  const activeSimulation = $derived.by((): DetailedSimulation => {
    if (shownRerun)
      return {
        status: 'ready',
        rerun: {
          seed: shownRerun.seed,
          newGates: shownRerun.gates !== undefined,
          newMoods: shownRerun.moods !== undefined
        }
      };
    if (!active || active.detailed) return { status: 'ready' };

    if (demo)
      return {
        status: 'unavailable',
        reason: 'Demo races are synthetic, so they have no detailed simulation.'
      };

    if (recordings.has(active.frames))
      return { status: 'unavailable', reason: 'This replay uses the original recording.' };

    if (!active.original) return { status: 'unavailable', reason: missingSimulationInput };

    const failure = simulationFailures.get(active.original);
    if (failure !== undefined) return { status: 'failed', reason: failure };

    return { status: simulating === active.original ? 'running' : 'queued' };
  });

  const impactRace = $derived.by((): SkillImpactRace | undefined => {
    if (!simulable || !active || activeSimulation.status !== 'ready') return undefined;

    if (shownRerun) {
      const settings = { seed: shownRerun.seed, gates: shownRerun.gates, moods: shownRerun.moods };
      return { shown: shownRerun.capture, recorded: active, settings };
    }

    return recordedImpactRace(active);
  });

  $effect(() => {
    const race = impactRace;
    if (race) untrack(() => skillImpacts.prepare(race));
  });

  function ofActive<T extends { source: ParsedRaceCapture['original'] }>(value: T | undefined) {
    if (value === undefined || active?.original === undefined) return undefined;

    return value.source === active.original ? value : undefined;
  }

  async function examples(count: number) {
    simulation.reset();
    skillImpacts.reset();
    uploadsOpen = false;
    teamTrialsNotice = [];
    captures = makeDemoRaces(count);
    demo = true;
    selected = '0';
    group = 'all';
    errors = [];
    await tick();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function hydrateCaptures(loaded: ParsedRaceCapture[]) {
    await resolveReplayCourses(loaded);
    try {
      const characters = await loadCharacters();
      for (const capture of loaded)
        for (const runner of capture.runners) runner.name = runnerName(runner, characters);
    } catch {
      return;
    }
  }

  async function commitCaptures(
    loaded: ParsedRaceCapture[],
    options: { replace: boolean; resimulate: boolean; scrollTop?: boolean; signal?: AbortSignal }
  ) {
    if (!loaded.length) return;
    await hydrateCaptures(loaded);
    options.signal?.throwIfAborted();

    uploadsOpen = false;
    captures = options.replace ? loaded : [...captures, ...loaded];
    demo = false;
    group = 'all';
    if (options.replace) {
      simulation.reset();
      skillImpacts.reset();
      simulationErrors = [];
      simulationFailures = new Map();
      selected = '0';
      await tick();
      if (options.scrollTop !== false) {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
    if (options.resimulate) void resimulateSession();
  }

  async function receive(files: FileList) {
    loading = true;
    errors = [];
    teamTrialsNotice = [];
    const loaded: ParsedRaceCapture[] = [];
    const teamTrialFiles: File[] = [];

    for (const file of Array.from(files)) {
      try {
        if (file.size > 50 * 1024 * 1024) throw new Error('File exceeds the 50 MB limit.');
        const parsed = await readRaceCaptures(file);
        if (parsed.some((capture) => capture.teamTrial !== undefined)) {
          teamTrialFiles.push(file);
        } else {
          loaded.push(...parsed);
        }
      } catch (error) {
        errors.push(
          `${file.name}: ${error instanceof Error ? error.message : 'Unable to read capture.'}`
        );
      }
    }

    if (teamTrialFiles.length) {
      setPendingTeamTrialsFiles(teamTrialFiles);
      teamTrialsNotice = teamTrialFiles.map((file) => file.name);
      uploadsOpen = false;
    }

    if (loaded.length) {
      const replace = demo || !captures.length;
      await commitCaptures(loaded, { replace, resimulate: true });
    }

    loading = false;
  }

  function clear() {
    sessionController?.abort();
    simulation.reset();
    skillImpacts.reset();
    captures = [];
    errors = [];
    teamTrialsNotice = [];
    simulationErrors = [];
    simulationFailures = new Map();
    demo = false;
    uploadsOpen = false;
    selected = '0';
    group = 'all';
    replayFocus = undefined;
  }

  function remove() {
    simulation.reset();
    replayFocus = undefined;
    const index = Number(selected);
    captures = captures.filter((_, i) => i !== index);
    selected = String(Math.min(index, Math.max(0, captures.length - 1)));
    group = 'all';
    if (!captures.length) {
      sessionController?.abort();
      simulationErrors = [];
      uploadsOpen = false;
      demo = false;
    }
  }

  function scrollReport(section: string) {
    reportTarget
      ?.querySelector<HTMLElement>('[data-report-section="' + section + '"]')
      ?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  async function selectRace(index: number, runner?: number, time?: number) {
    replayFocus = undefined;
    const targetCapture = filtered[index];
    selected = String(targetCapture ? resolvedCaptures.indexOf(targetCapture) : index);
    await tick();
    replayFocus = runner === undefined ? undefined : { runner, time };
  }

  async function watchRace(index: number, runner?: number, time?: number) {
    await selectRace(index, runner, time);
    await tick();
    scrollReport('replay');
  }

  function keepSimulation(result: ParsedRaceCapture) {
    captures = captures.map((capture) => (capture.original === result.original ? result : capture));
  }

  function download() {
    if (!shown?.detailed) return;
    downloadDetailedReplay(shown);
  }

  function openInSimulator() {
    if (!active) return;

    simulation.openInSimulator(active, active.fileName + ' from race analysis');
  }

  async function watchEstimatedRace(run: number, source: number) {
    if (!active) return;

    const showing = await simulation.watchEstimatedRace(active, run);
    const winner = shownRerun ? runnerAtSource(shownRerun.capture, source) : undefined;
    if (!showing || !winner) return;

    replayFocus = undefined;
    await tick();
    replayFocus = { runner: winner.index };

    await tick();
    scrollReport('replay');
  }

  function awaitsSimulation(capture: ParsedRaceCapture) {
    return (
      Boolean(capture.original) &&
      !recordings.has(capture.frames) &&
      !capture.detailed &&
      !simulationFailures.has(capture.original)
    );
  }

  function nextSimulation() {
    if (captures.length === 1 && active && awaitsSimulation(active)) return active;

    return filtered.find(awaitsSimulation) ?? captures.find(awaitsSimulation);
  }

  async function resimulateSession() {
    if (sessionBusy) return;

    const controller = new AbortController();
    sessionController = controller;
    sessionBusy = true;

    try {
      for (let input = nextSimulation(); input; input = nextSimulation()) {
        if (controller.signal.aborted) break;

        simulating = input.original;
        try {
          const result = await resimulateRace(input, input.courseId ?? 0, {
            signal: controller.signal
          });

          if (!controller.signal.aborted) keepSimulation(result);
        } catch (error) {
          if (controller.signal.aborted) break;

          const reason = error instanceof Error ? error.message : 'Resimulation failed.';
          simulationFailures = new Map(simulationFailures).set(input.original, reason);
          simulationErrors = [...simulationErrors, input.fileName + ': ' + reason];
        }
      }
    } finally {
      if (sessionController === controller) {
        sessionBusy = false;
        simulating = undefined;
      }
    }
  }

  async function openRecording(signal: AbortSignal, shareId: string) {
    try {
      const recording = token
        ? await receiveRaceAnalysis(token, signal)
        : await sharedRaceAnalysis(shareId, signal);

      signal.throwIfAborted();
      for (const race of recording.captures) recordings.add(race.frames);
      await commitCaptures(recording.captures, { replace: true, resimulate: false, signal });
      if (signal.aborted) return;

      replayFocus = recording.focus;
      incoming = null;
    } catch {
      if (!signal.aborted) incoming = 'error';
    }
  }

  $effect(() => {
    const shareId = token ? undefined : share;
    if (!token && shareId == null) {
      incoming = null;
      return;
    }

    attempt;
    untrack(clear);
    incoming = 'waiting';
    if (!token && !$authReady) return;
    if (!token && !$recordsAccess) {
      incoming = 'denied';
      return;
    }

    void openRecording(getAbortSignal(), typeof shareId === 'string' ? shareId : '');
    return () => untrack(clear);
  });

  function retrySimulation() {
    if (!active?.original) return;

    const failures = new Map(simulationFailures);
    failures.delete(active.original);
    simulationFailures = failures;
    void resimulateSession();
  }
</script>

<svelte:head>
  <title>Race Analysis - uma.moe</title>
  <meta
    name="description"
    content="Upload one or multiple race captures for local replay and team session analysis."
  />
</svelte:head>
<div
  class="race-page"
  class:loaded={captures.length > 0}
>
  <AppPage
    routeId="race-analysis"
    title="Race Analysis"
    description={captures.length ? undefined : 'Replay and analyse your races.'}
    width="wide"
    compactHeading={captures.length > 0}
  >
    {#snippet actions()}
      {#if captures.length}
        <div class="file-actions">
          {#if shown?.detailed}
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              onclick={download}
            >
              Export detailed replay
            </Button>
          {/if}<Button
            variant="secondary"
            size="sm"
            icon="upload"
            disabled={loading || sessionBusy}
            onclick={() => (uploadsOpen = true)}
          >
            Add race files
          </Button>{#if captures.length > 1}
            <Button
              variant="secondary"
              size="sm"
              icon="trash"
              disabled={loading}
              onclick={clear}
            >
              Clear races
            </Button>
          {/if}
        </div>
      {/if}
    {/snippet}
    <div class="race-workspace">
      {#if teamTrialsNotice.length}
        <Banner
          title={teamTrialsNotice.length === 1
            ? 'Team Trials replay detected'
            : `${teamTrialsNotice.length} Team Trials replays detected`}
          tone="info"
          reportable={false}
          dismissible
          ondismiss={() => (teamTrialsNotice = [])}
        >
          <p>
            Team Trials replays are analyzed on the Team Trials page ({teamTrialsNotice.join(
              ', '
            )}).
          </p>
          <div class="tt-funnel-action">
            <Button
              variant="primary"
              size="sm"
              icon="trophy"
              href="/competitive/team-trials"
            >
              Open Team Trials
            </Button>
          </div>
        </Banner>
      {/if}
      {#if errors.length}
        <Banner
          title="Some files could not be imported"
          tone="danger"
          reportable={false}
        >
          <ul>
            {#each errors as error}
              <li>{error}</li>
            {/each}
          </ul>
        </Banner>
      {/if}
      {#if simulationErrors.length}
        <Banner
          title="Resimulation failed, so the recorded replays were kept"
          tone="warning"
          reportable={false}
        >
          <ul>
            {#each simulationErrors as error}
              <li>{error}</li>
            {/each}
          </ul>
        </Banner>
      {/if}
      {#if incoming === 'waiting'}
        <Spinner
          centered
          showLabel
          label="Opening recorded race"
        />
      {:else if incoming === 'denied'}
        <EmptyState
          title="Companion access required"
          description="Sign in with a Companion account to view this replay."
        />
      {:else if incoming === 'error'}
        <EmptyState
          title="Replay unavailable"
          description={token
            ? 'Open the race again from the original tab.'
            : 'This replay may be private or no longer shared.'}
        >
          {#snippet actions()}
            {#if !token}
              <Button
                size="sm"
                variant="secondary"
                icon="refresh"
                onclick={() => attempt++}
              >
                Retry
              </Button>
            {/if}
          {/snippet}
        </EmptyState>
      {:else if captures.length}
        <RaceUploadDialog
          bind:open={uploadsOpen}
          {loading}
          busy={sessionBusy}
          onfiles={receive}
          onexample={examples}
        />
      {:else}
        <RaceStart
          loading={loading || sessionBusy}
          {courses}
          onfiles={receive}
          onexample={examples}
        />
      {/if}
      {#if !incoming && captures.length && active}
        {@const recorded = recordings.has(active.frames)}
        {#if recorded && !shownRerun && active.detailed && active.randomSeed != null}
          <Banner
            title={'Reconstructed from seed ' + active.randomSeed}
            tone="warning"
            reportable={false}
          >
            Playback may differ from the recorded result.
          </Banner>
        {/if}
        <div
          class="analysis-workspace"
          aria-label="Race analysis report"
          bind:this={reportTarget}
        >
          <RaceReplay
            capture={shown ?? active}
            skillNames={demo ? demoSkills : skillNames}
            skillCatalog={demo ? undefined : skillCatalog}
            hasSession={captures.length > 1}
            replayFirst={recorded}
            focus={replayFocus}
            simulation={activeSimulation}
            onretrysimulation={retrySimulation}
            onrecorded={() => simulation.backToRecording()}
          >
            {#snippet headerActions()}
              <RaceSourceBar
                count={captures.length}
                busy={sessionBusy}
                progress={sessionProgress}
                {demo}
                {loading}
                {choices}
                {selected}
                fileName={active.fileName}
                onselect={(value) => {
                  replayFocus = undefined;
                  selected = value;
                }}
                onremove={remove}
              />
            {/snippet}
            {#snippet raceTools()}
              {#if simulable}
                <RaceSimulationMenu
                  randomGates={simulation.randomGates}
                  rerunning={pendingRerun !== undefined}
                  estimating={shownEstimate?.status === 'running'}
                  estimateReady={shownEstimate?.status === 'ready'}
                  rerunShown={shownRerun !== undefined}
                  ongates={() => simulation.setRandomGates(!simulation.randomGates)}
                  onestimate={() => simulation.estimateWinRates(active)}
                  onrerun={() => simulation.rerunOnNewSeed(active)}
                  onopen={openInSimulator}
                  onrecorded={() => simulation.backToRecording()}
                />
              {/if}
            {/snippet}
            {#snippet simulationReport()}
              {#if simulation.failure || shownEstimate}
                <div class="race-simulation">
                  {#if simulation.failure}
                    <Banner
                      title={simulation.failure.title}
                      tone="warning"
                      reportable={false}
                      dismissible
                      ondismiss={() => simulation.dismissFailure()}
                    >
                      {simulation.failure.message}
                    </Banner>
                  {/if}
                  {#if shownEstimate}
                    <RaceWinRates
                      capture={active}
                      course={activeCourse}
                      raceContext={{
                        surface: activeCourse?.surface,
                        distance: activeCourse?.distance ?? active.raceDistance
                      }}
                      estimate={shownEstimate}
                      watchingSeed={pendingRerun?.seed}
                      onwatch={watchEstimatedRace}
                      onopen={openInSimulator}
                      onclose={() => simulation.closeEstimate()}
                    />
                  {/if}
                </div>
              {/if}
            {/snippet}
            {#snippet sessionReport()}
              {#if captures.length > 1}
                <RaceSessionReport
                  total={captures.length}
                  {groups}
                  {filtered}
                  activeRaceIndex={activeFilteredIndex}
                  bind:group
                  {courses}
                  skillNames={demo ? demoSkills : skillNames}
                  skillCatalog={demo ? demoSkillCatalog : skillCatalog}
                  pending={sessionBusy}
                  onselectrace={selectRace}
                  onreplay={watchRace}
                />
              {/if}
            {/snippet}
          </RaceReplay>
        </div>
      {/if}
    </div>
  </AppPage>
</div>

<style>
  @import './race-analysis-page.css';
  .tt-funnel-action {
    margin-top: 8px;
  }
</style>
