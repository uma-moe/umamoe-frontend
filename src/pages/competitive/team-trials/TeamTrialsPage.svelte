<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import AppPage from '@/layouts/AppPage.svelte';
  import pages from '@/config/seo-pages.json';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import {
    loadSkillEffects,
    type SkillEffectAlternative
  } from '@/lib/game-data/skills/skill-effects';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import {
    discoverCompanionTeamTrials,
    fetchCompanionTeamTrialCaptures,
    listCompanionTeamTrials,
    resolveCaptureCourses,
    subscribeCompanionTeamTrials,
    type CompanionTeamTrialArchiveEntry,
    type CompanionTeamTrialMatchNotice
  } from '@/lib/race/capture/companion-team-trials';
  import { readRaceCaptures, type ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import Button from '@/components/controls/Button.svelte';
  import FileDrop from '@/components/controls/FileDrop.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { demoSkillCatalog, demoSkills, makeDemoTeamTrials } from '../demo-races';
  import { runnerName } from '../race-analysis/race-character-display';
  import RaceReplay from '../race-analysis/replay/RaceReplay.svelte';
  import { loadReplayCourses, type CourseData } from '../race-analysis/replay/replay-course';
  import { trainerDisplayName } from '@/lib/profile/trainer-name';
  import { activeWorkspace } from '@/lib/workspaces/workspace-state';
  import type { ProfileResponse } from '@/pages/profile/profile-repository';
  import { consumePendingTeamTrialsFiles } from './team-trials-handoff';
  import { mergeVeteranSources, type TtVeteranCandidate } from './optimizer/tt-veterans';
  import TeamTrialsOptimizer from './optimizer/TeamTrialsOptimizer.svelte';
  import TeamTrialsTracker from './tracker/TeamTrialsTracker.svelte';

  const MAX_SYNC_MATCHES = 60;
  const FETCH_BATCH_SIZE = 4;

  const compactActionsQuery = new MediaQuery('max-width: 1080px');

  let workspace = $state<'tracker' | 'optimizer'>('tracker');
  let captures = $state.raw<ParsedRaceCapture[]>([]);
  let demo = $state(false);
  let sourceKind = $state<'none' | 'companion' | 'upload' | 'demo'>('none');

  let companionOrigin = $state<string | null>(null);
  let companionAvailable = $state(false);
  let companionDiscoveryDone = $state(false);
  let companionMatchCount = $state<number | null>(null);
  let syncing = $state(false);
  let uploading = $state(false);
  let uploadsOpen = $state(false);
  let errors = $state<string[]>([]);

  let replayOpen = $state(false);
  let replayRaceIndex = $state(0);
  let replayRunnerIndex = $state<number>();

  let skillCatalog = $state.raw<Map<number, SkillData>>();
  let skillNames = $state.raw(new Map<number, string>());
  let skillEffects = $state.raw<Map<number, SkillEffectAlternative[]>>();
  let characters = $state.raw<Map<number, CharacterData>>();
  let courses = $state.raw<CourseData>();

  let rosterLoading = $state(false);
  let veterans = $state.raw<TtVeteranCandidate[]>([]);
  let profile = $state.raw<ProfileResponse | null>(null);
  let sourceCounts = $state({ profile: 0, companion: 0, local: 0 });

  let syncAbort: AbortController | undefined;
  let unsubscribeCompanion: (() => void) | undefined;
  let alive = true;
  let rosterEpoch = 0;
  const loadedMatches = new Set<string>();

  const effectiveSkillCatalog = $derived(demo ? demoSkillCatalog : skillCatalog);
  const effectiveSkillNames = $derived(demo ? demoSkills : skillNames);

  const resolvedCaptures = $derived.by(() =>
    captures.map((capture) => {
      const course = capture.courseId ? courses?.courses[capture.courseId] : undefined;
      const raceDistance = course?.distance ?? capture.raceDistance;
      const runners = characters
        ? capture.runners.map((runner) => ({
            ...runner,
            name: runnerName(runner, characters!)
          }))
        : capture.runners;
      return { ...capture, raceDistance, runners };
    })
  );

  const matchCount = $derived.by(() => {
    const keys = new Set<string>();
    for (const capture of resolvedCaptures) {
      if (capture.teamTrial !== undefined) {
        keys.add(capture.teamTrial.matchKey ?? capture.fileName);
      }
    }
    return keys.size;
  });

  const raceCount = $derived(
    resolvedCaptures.filter((capture) => capture.teamTrial !== undefined).length
  );

  const sourceDescription = $derived.by(() => {
    if (syncing) return 'Syncing replays from Companion...';
    if (uploading) return 'Reading replay files...';
    if (raceCount > 0) {
      const matchWord = matchCount === 1 ? 'match' : 'matches';
      const raceWord = raceCount === 1 ? 'race' : 'races';
      if (sourceKind === 'demo') {
        return `Demo dataset, ${matchCount} ${matchWord} (${raceCount} ${raceWord})`;
      }
      if (sourceKind === 'companion') {
        return `${matchCount} ${matchWord} (${raceCount} ${raceWord}) from Companion`;
      }
      return `${matchCount} ${matchWord} (${raceCount} ${raceWord}) from uploaded files`;
    }
    if (companionAvailable) {
      return `Companion connected (${companionMatchCount ?? 0} archived matches)`;
    }
    return 'Connect Companion or upload Team Trials replays';
  });

  const mobileMenuItems = $derived<MenuItem[]>([
    { id: 'upload', label: 'Upload replays', icon: 'upload', disabled: uploading },
    { id: 'demo', label: 'Load demo', icon: 'dice', disabled: syncing || uploading },
    ...(captures.length > 0
      ? [
          {
            id: 'clear',
            label: 'Clear replays',
            icon: 'trash' as const,
            danger: true,
            separator: true
          }
        ]
      : [])
  ]);

  const activeReplayCapture = $derived(resolvedCaptures[replayRaceIndex]);
  const replayDialogTitle = $derived.by(() => {
    if (!activeReplayCapture) return 'Race replay';
    const tt = activeReplayCapture.teamTrial;
    if (!tt) return activeReplayCapture.fileName;
    const distance = activeReplayCapture.raceDistance
      ? ` (${activeReplayCapture.raceDistance}m)`
      : '';
    const opponent = trainerDisplayName(tt.opponent, undefined, 'Opponent');
    return `Round ${tt.round} vs ${opponent}${distance}`;
  });

  function captureKey(capture: ParsedRaceCapture): string {
    return `${capture.teamTrial?.matchKey ?? capture.fileName}#${capture.teamTrial?.round ?? 0}`;
  }

  function mergeCaptures(incoming: ParsedRaceCapture[], replaceExisting: boolean) {
    if (!incoming.length) return;
    if (replaceExisting) loadedMatches.clear();
    const base = replaceExisting ? [] : captures;
    const seen = new Set(base.map(captureKey));
    const additions: ParsedRaceCapture[] = [];
    for (const capture of incoming) {
      if (capture.teamTrial === undefined) continue;
      const key = captureKey(capture);
      if (seen.has(key)) continue;
      seen.add(key);
      if (capture.teamTrial.matchKey) loadedMatches.add(capture.teamTrial.matchKey);
      additions.push(capture);
    }
    if (additions.length || replaceExisting) {
      captures = [...base, ...additions];
    }
  }

  function sortArchiveEntries(entries: readonly CompanionTeamTrialArchiveEntry[]) {
    return [...entries].sort(
      (a, b) => b.modifiedAtMs - a.modifiedAtMs || b.fileName.localeCompare(a.fileName)
    );
  }

  async function fetchMatchList(
    origin: string,
    entries: CompanionTeamTrialArchiveEntry[],
    replaceDemo: boolean,
    signal?: AbortSignal
  ) {
    const ordered = sortArchiveEntries(entries).slice(0, MAX_SYNC_MATCHES);
    const pending = ordered.filter((entry) => replaceDemo || !loadedMatches.has(entry.fileName));
    if (!pending.length) return;

    let firstBatch = replaceDemo;
    for (let i = 0; i < pending.length; i += FETCH_BATCH_SIZE) {
      if (signal?.aborted || !alive) return;
      const slice = pending.slice(i, i + FETCH_BATCH_SIZE);
      const settled = await Promise.allSettled(
        slice.map((entry) => fetchCompanionTeamTrialCaptures(origin, entry, { signal }))
      );
      if (signal?.aborted || !alive) return;

      const batchCaptures: ParsedRaceCapture[] = [];
      for (let j = 0; j < settled.length; j += 1) {
        const outcome = settled[j]!;
        const entry = slice[j]!;
        if (outcome.status === 'fulfilled') {
          loadedMatches.add(entry.fileName);
          batchCaptures.push(...outcome.value);
        } else if (!signal?.aborted) {
          const msg =
            outcome.reason instanceof Error
              ? outcome.reason.message
              : `Failed to read ${entry.fileName}.`;
          errors = [...errors, msg];
        }
      }

      if (batchCaptures.length) {
        demo = false;
        sourceKind = 'companion';
        mergeCaptures(batchCaptures, firstBatch);
        firstBatch = false;
      }
    }
  }

  async function handleLiveMatch(origin: string, match: CompanionTeamTrialMatchNotice) {
    if (!alive) return;
    companionAvailable = true;
    companionMatchCount = (companionMatchCount ?? 0) + 1;
    try {
      const loaded = await fetchCompanionTeamTrialCaptures(origin, match);
      if (!alive || !loaded.length) return;
      const replaceDemo = demo;
      demo = false;
      if (sourceKind === 'none' || replaceDemo) sourceKind = 'companion';
      mergeCaptures(loaded, replaceDemo);
    } catch (error) {
      if (!alive) return;
      errors = [
        ...errors,
        error instanceof Error ? error.message : `Failed to load live match ${match.fileName}.`
      ];
    }
  }

  function attachCompanionSubscription(origin: string) {
    unsubscribeCompanion?.();
    unsubscribeCompanion = subscribeCompanionTeamTrials(origin, (match) => {
      void handleLiveMatch(origin, match);
    });
  }

  async function syncFromCompanion() {
    syncAbort?.abort();
    const controller = new AbortController();
    syncAbort = controller;
    syncing = true;
    errors = [];

    try {
      let origin = companionOrigin;
      let matches = origin
        ? await listCompanionTeamTrials(origin, { signal: controller.signal })
        : null;

      if (!matches) {
        const discovered = await discoverCompanionTeamTrials({ signal: controller.signal });
        if (discovered) {
          origin = discovered.origin;
          matches = discovered.matches;
        }
      }

      if (!alive || controller.signal.aborted) return;

      if (!origin || !matches) {
        companionAvailable = false;
        errors = [
          'Companion was not found on ports 42420 to 42429. Start the desktop companion or upload replay files directly.'
        ];
        return;
      }

      companionOrigin = origin;
      companionAvailable = true;
      companionMatchCount = matches.length;
      attachCompanionSubscription(origin);

      if (!matches.length) {
        errors = ['Companion is connected, but no Team Trials matches were found in its archive.'];
        return;
      }

      await fetchMatchList(origin, matches, demo, controller.signal);
    } finally {
      if (syncAbort === controller) syncing = false;
    }
  }

  async function receiveFiles(files: FileList | File[]) {
    const fileArray = Array.from(files);
    if (!fileArray.length) return;

    uploading = true;
    errors = [];
    const loaded: ParsedRaceCapture[] = [];
    const nextErrors: string[] = [];

    for (const file of fileArray) {
      try {
        if (file.size > 50 * 1024 * 1024) throw new Error('File exceeds the 50 MB limit.');
        const parsed = await readRaceCaptures(file);
        const ttOnly = parsed.filter((capture) => capture.teamTrial !== undefined);
        if (!ttOnly.length) {
          nextErrors.push(
            `${file.name}: Not a Team Trials capture. Use Race Analysis for single races or Champions Meeting.`
          );
          continue;
        }
        await resolveCaptureCourses(ttOnly);
        loaded.push(...ttOnly);
      } catch (error) {
        nextErrors.push(
          `${file.name}: ${error instanceof Error ? error.message : 'Unable to read replay.'}`
        );
      }
    }

    if (!alive) return;
    if (nextErrors.length) errors = nextErrors;
    if (loaded.length) {
      const replaceDemo = demo || captures.length === 0;
      demo = false;
      if (sourceKind === 'none' || replaceDemo) sourceKind = 'upload';
      mergeCaptures(loaded, replaceDemo);
      uploadsOpen = false;
    }
    uploading = false;
  }

  function loadDemo() {
    syncAbort?.abort();
    syncing = false;
    errors = [];
    loadedMatches.clear();
    demo = true;
    sourceKind = 'demo';
    captures = makeDemoTeamTrials();
    uploadsOpen = false;
  }

  function clearReplays() {
    syncAbort?.abort();
    syncing = false;
    captures = [];
    loadedMatches.clear();
    demo = false;
    sourceKind = 'none';
    errors = [];
    replayOpen = false;
  }

  function openReplay(raceIndex: number, runnerIndex?: number) {
    replayRaceIndex = raceIndex;
    replayRunnerIndex = runnerIndex;
    replayOpen = true;
  }

  function handleActionMenu(id: string) {
    if (id === 'upload') uploadsOpen = true;
    else if (id === 'demo') loadDemo();
    else if (id === 'clear') clearReplays();
  }

  async function refreshRoster() {
    const epoch = ++rosterEpoch;
    rosterLoading = true;
    try {
      const ws = $activeWorkspace;
      const result = await mergeVeteranSources({
        accountId: ws.kind === 'account' ? ws.accountId : null,
        companionOrigin,
        workspaceId: ws.id,
        characters
      });
      if (!alive || epoch !== rosterEpoch) return;
      veterans = result.veterans;
      profile = result.profile;
      sourceCounts = result.sourceCounts;
    } finally {
      if (alive && epoch === rosterEpoch) rosterLoading = false;
    }
  }

  $effect(() => {
    if (!companionDiscoveryDone) return;
    companionOrigin;
    characters;
    $activeWorkspace.id;
    $activeWorkspace.accountId;
    void refreshRoster();
  });

  $effect(() => {
    if (
      workspace === 'optimizer' &&
      companionAvailable &&
      sourceCounts.companion === 0 &&
      !rosterLoading
    ) {
      void refreshRoster();
    }
  });

  onMount(() => {
    alive = true;
    void loadSkills()
      .then((catalog) => {
        if (!alive) return;
        skillCatalog = catalog;
        skillNames = new Map([...catalog].map(([id, skill]) => [id, skill.name]));
      })
      .catch(() => {});

    void loadSkillEffects()
      .then((effects) => {
        if (alive) skillEffects = effects;
      })
      .catch(() => {});

    void loadReplayCourses()
      .then((data) => {
        if (alive) courses = data;
      })
      .catch(() => {});

    void loadCharacters()
      .then((data) => {
        if (alive) characters = data;
      })
      .catch(() => {});

    const pendingFiles = consumePendingTeamTrialsFiles();
    if (pendingFiles.length) {
      void receiveFiles(pendingFiles);
    }

    const controller = new AbortController();
    syncAbort = controller;

    void (async () => {
      try {
        const discovered = await discoverCompanionTeamTrials({ signal: controller.signal });
        if (!alive || controller.signal.aborted) return;
        if (!discovered) {
          companionDiscoveryDone = true;
          return;
        }

        companionOrigin = discovered.origin;
        companionAvailable = true;
        companionMatchCount = discovered.matches.length;
        companionDiscoveryDone = true;
        attachCompanionSubscription(discovered.origin);

        if (pendingFiles.length === 0 && captures.length === 0 && discovered.matches.length > 0) {
          syncing = true;
          try {
            await fetchMatchList(discovered.origin, discovered.matches, false, controller.signal);
          } finally {
            if (syncAbort === controller) syncing = false;
          }
        }
      } catch {
        if (alive) companionDiscoveryDone = true;
      }
    })();
  });

  onDestroy(() => {
    alive = false;
    syncAbort?.abort();
    unsubscribeCompanion?.();
  });
</script>

<svelte:head>
  <title>{pages['/competitive/team-trials'].title}</title>
  <meta
    name="description"
    content={pages['/competitive/team-trials'].description}
  />
</svelte:head>

<AppPage
  routeId="team-trials"
  title="Team Trials"
  description={sourceDescription}
  width="wide"
  compactHeading
>
  {#snippet actions()}
    <div class="tt-page-actions">
      <div class="tt-workspace-switch">
        <SegmentedControl
          compact
          label="Team Trials workspace"
          options={[
            { value: 'tracker', label: 'Tracker' },
            { value: 'optimizer', label: 'Lineup Optimizer', short: 'Optimizer' }
          ]}
          bind:value={workspace}
        />
      </div>

      <Button
        variant={captures.length > 0 || syncing ? 'secondary' : 'primary'}
        size="sm"
        icon="refresh"
        loading={syncing}
        onclick={() => void syncFromCompanion()}
      >
        {#if compactActionsQuery.current}
          {syncing ? 'Syncing...' : 'Sync'}
        {:else}
          {syncing ? 'Syncing...' : 'Sync from Companion'}
        {/if}
      </Button>

      {#if compactActionsQuery.current}
        <Menu
          label="Replay actions"
          icon="more"
          iconOnly
          items={mobileMenuItems}
          onselect={handleActionMenu}
        />
      {:else}
        <Button
          variant="secondary"
          size="sm"
          icon="upload"
          disabled={uploading}
          onclick={() => (uploadsOpen = true)}
        >
          Upload replays
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon="dice"
          disabled={syncing || uploading}
          onclick={loadDemo}
        >
          Load demo
        </Button>
        {#if captures.length > 0}
          <Button
            variant="ghost"
            size="sm"
            icon="trash"
            onclick={clearReplays}
          >
            Clear
          </Button>
        {/if}
      {/if}
    </div>
  {/snippet}

  <div
    class="tt-page-shell"
    role="region"
    aria-label="Team Trials workspace"
    ondragover={(event) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    }}
    ondrop={(event) => {
      if (event.dataTransfer?.files?.length) {
        event.preventDefault();
        void receiveFiles(event.dataTransfer.files);
      }
    }}
  >
    {#if errors.length}
      <Banner
        title="Replay notices"
        tone="warning"
        reportable={false}
        dismissible
        ondismiss={() => (errors = [])}
      >
        <ul class="tt-error-list">
          {#each errors as err (err)}
            <li>{err}</li>
          {/each}
        </ul>
      </Banner>
    {/if}

    {#if workspace === 'tracker'}
      {#if resolvedCaptures.length === 0}
        <section
          class="tt-empty-workspace"
          aria-label="Load Team Trials replays"
        >
          <FileDrop
            id="tt-replay-drop"
            label="Drop Team Trials replay files here"
            description=".json or .json.gz match files from Companion or game captures"
            actionLabel={uploading ? 'Reading files...' : 'Choose replay files'}
            accept=".json,.gz"
            multiple
            disabled={uploading}
            onfiles={(files) => void receiveFiles(files)}
          />
          <div class="tt-empty-actions">
            <Button
              variant="primary"
              size="sm"
              icon="refresh"
              loading={syncing}
              onclick={() => void syncFromCompanion()}
            >
              Sync from Companion
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="dice"
              disabled={syncing || uploading}
              onclick={loadDemo}
            >
              Load demo
            </Button>
          </div>
        </section>
      {:else}
        <TeamTrialsTracker
          captures={resolvedCaptures}
          skillCatalog={effectiveSkillCatalog}
          skillNames={effectiveSkillNames}
          {skillEffects}
          {courses}
          {veterans}
          onwatchreplay={openReplay}
        />
      {/if}
    {:else}
      <TeamTrialsOptimizer
        captures={resolvedCaptures}
        {courses}
        {characters}
        skillNames={effectiveSkillNames}
        skillCatalog={effectiveSkillCatalog}
        {companionOrigin}
        sharedVeterans={veterans}
        sharedProfile={profile}
        sharedSourceCounts={sourceCounts}
        sharedRosterLoading={rosterLoading}
        onrefreshroster={() => void refreshRoster()}
      />
    {/if}
  </div>
</AppPage>

<Dialog
  bind:open={uploadsOpen}
  title="Upload Team Trials replays"
  maxWidth="580px"
>
  <FileDrop
    id="tt-dialog-upload"
    label="Drop Team Trials match files"
    description="Supports .json and .json.gz files"
    actionLabel={uploading ? 'Reading files...' : 'Choose replay files'}
    accept=".json,.gz"
    multiple
    disabled={uploading}
    onfiles={(files) => void receiveFiles(files)}
  />
</Dialog>

<Dialog
  bind:open={replayOpen}
  title={replayDialogTitle}
  maxWidth="1280px"
  maxHeight="94dvh"
  mobileMaxHeight="94dvh"
  mobileFill
  contentPadding="12px"
  mobileContentPadding="8px"
  onclose={() => (replayOpen = false)}
>
  {#if activeReplayCapture}
    {#if activeReplayCapture.frames.length === 0}
      <Banner
        title="Race scenario did not decode"
        tone="warning"
        reportable={false}
      >
        Frame-by-frame playback is unavailable for this round, so only finish order and runner
        builds are shown.
      </Banner>
    {/if}
    <RaceReplay
      capture={activeReplayCapture}
      skillNames={effectiveSkillNames}
      skillCatalog={effectiveSkillCatalog}
      focus={replayRunnerIndex !== undefined ? { runner: replayRunnerIndex } : undefined}
    />
  {/if}
</Dialog>

<style>
  .tt-page-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    --control-height: 30px;
    --segmented-compact-height: 30px;
  }

  .tt-workspace-switch {
    display: flex;
    align-items: center;
    padding-right: 4px;
    margin-right: 2px;
    border-right: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .tt-page-actions :global(.ui-button) {
    min-height: var(--control-height);
  }

  .tt-page-shell {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }

  .tt-error-list {
    margin: 0;
    padding-left: 18px;
    font-size: var(--font-sm);
  }

  .tt-empty-workspace {
    display: grid;
    gap: var(--space-3);
    padding: 16px;
    border-radius: var(--radius-lg);
    background: var(--surface-1);
  }

  .tt-empty-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }

  @media (max-width: 767px) {
    .tt-page-actions {
      gap: 6px;
      width: 100%;
    }

    .tt-workspace-switch {
      padding-right: 0;
      margin-right: auto;
      border-right: 0;
    }

    .tt-empty-workspace {
      padding: 8px;
    }
  }
</style>
