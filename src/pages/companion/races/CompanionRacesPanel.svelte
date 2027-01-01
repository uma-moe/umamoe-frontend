<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import Card from '@/components/cards/Card.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { loadProfileCatalog, type MeetingCatalog } from '@/lib/game-data/profile/profile-catalog';
  import ReplayList from '@/pages/profile/collection/replays/ReplayList.svelte';
  import ReplaySharePrompt from '@/pages/profile/collection/replays/ReplaySharePrompt.svelte';
  import { ReplaySharing } from '@/pages/profile/collection/replays/replay-access.svelte';
  import type { ReplayListEntry } from '@/pages/profile/collection/replays/replay-summary';
  import CareerRaceSetsPanel from '@/pages/profile/collection/replays/career-races/CareerRaceSetsPanel.svelte';
  import { recordsRepository } from '@/pages/profile/records/records-repository';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import {
    loadReplayCourses,
    type CourseData
  } from '@/pages/competitive/race-analysis/replay/replay-course';
  import type { CompanionBridgeSession } from '../companion-bridge.svelte';
  import { companionRepository, type RaceReplayRow } from '../companion-repository';
  import {
    discoverCompanionRaces,
    fetchCompanionRacePayload,
    listCompanionRaces,
    mergeRecordedRaces,
    type LocalRaceArchiveEntry,
    type RecordedRaceItem
  } from './companion-races-client';
  import {
    canShowLiveRacePayload,
    countRecordedRacesByKind,
    countRecordedRacesBySource,
    filterRecordedRaces,
    formatLiveRaceHeadline,
    formatRaceSummary,
    formatRaceTimestamp,
    parseRacePayloadCaptures,
    recordedRaceSourceLabel,
    type RaceKindFilter
  } from './companion-races-helpers';
  import CompanionLiveRaceWatch from './CompanionLiveRaceWatch.svelte';
  import CompanionRaceViewer from './CompanionRaceViewer.svelte';

  interface Props {
    session: CompanionBridgeSession;
    accountId: string;
    isSignedIn?: boolean;
    onOpenSettings?: () => void;
  }

  type ViewerSource =
    { kind: 'live'; captureId: string } | { kind: 'recorded'; itemId: string; replayId?: string };

  type ViewerMode = 'live-watch' | 'analysis';

  interface ViewerState {
    mode: ViewerMode;
    source: ViewerSource;
    captures: ParsedRaceCapture[];
    title: string;
    subtitle?: string;
    sourceLabel: string;
  }

  let { session, accountId, isSignedIn = false, onOpenSettings }: Props = $props();

  let courses = $state.raw<CourseData | undefined>(undefined);
  let localRaces = $state.raw<LocalRaceArchiveEntry[]>([]);
  let cloudReplays = $state.raw<RaceReplayRow[]>([]);
  let characters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let meetings = $state.raw<MeetingCatalog>(new Map());
  let search = $state('');
  let archiveView = $state<'replays' | 'career'>('replays');
  let careerRefresh = $state(0);
  let storage = $state('all');
  let sortKey = $state('recorded');
  let sortDirection = $state<'ascending' | 'descending'>('descending');
  const sharing = $derived(new ReplaySharing(accountId));
  const outcomes = new Map<string, never>();
  let localOrigin = $state('');
  let loading = $state(false);
  let companionOffline = $state(false);
  let cloudError = $state('');
  let actionError = $state('');
  let actionNotice = $state('');
  let filter = $state<RaceKindFilter>('all');
  let loadingRaceId = $state('');
  let isDeletingPending = $state(false);
  let pendingDeleteItem = $state.raw<RecordedRaceItem | null>(null);
  let viewer = $state.raw<ViewerState | null>(null);
  let viewerLiveEnded = $state(false);

  let playback: AbortController | undefined;
  let listing: AbortController | undefined;

  const mergedRaces = $derived(mergeRecordedRaces(localRaces, cloudReplays));
  const sourceRaces = $derived(
    storage === 'all'
      ? mergedRaces
      : mergedRaces.filter((race) => race.source === storage || race.source === 'both')
  );
  const filteredRaces = $derived(filterRecordedRaces(sourceRaces, filter));
  const rows = $derived(filteredRaces.map(replayEntry));
  const kindCounts = $derived(countRecordedRacesByKind(sourceRaces));
  const sourceCounts = $derived(countRecordedRacesBySource(mergedRaces));

  const archiveViewOptions: Segment[] = [
    { value: 'replays', label: 'Race replays', short: 'Races' },
    { value: 'career', label: 'Career races', short: 'Career' }
  ];

  const storageOptions = $derived<Segment[]>([
    { value: 'all', label: 'All sources', short: 'All' },
    {
      value: 'local',
      label: 'Local (' + (sourceCounts.local + sourceCounts.both) + ')',
      short: 'Local'
    },
    {
      value: 'cloud',
      label: 'Cloud (' + (sourceCounts.cloud + sourceCounts.both) + ')',
      short: 'Cloud'
    }
  ]);

  const filterOptions = $derived<Segment[]>([
    { value: 'all', label: `All (${kindCounts.all})`, short: 'All' },
    { value: 'cm', label: `CM (${kindCounts.cm})`, short: 'CM' },
    { value: 'room_match', label: `Room Match (${kindCounts.room_match})`, short: 'Room' },
    { value: 'tt', label: `Team Trials (${kindCounts.tt})`, short: 'TT' }
  ]);

  const activeLiveRace = $derived(session.liveRace);
  const liveRaceHeadline = $derived(
    activeLiveRace ? formatLiveRaceHeadline(activeLiveRace, courses) : ''
  );
  const isViewingCurrentLive = $derived(
    Boolean(
      viewer &&
      viewer.source.kind === 'live' &&
      activeLiveRace &&
      viewer.source.captureId === activeLiveRace.capture_id
    )
  );
  const canInspectCloud = $derived(isSignedIn && Boolean(accountId));
  const bothSourcesUnavailable = $derived(
    companionOffline && !canInspectCloud && mergedRaces.length === 0
  );

  $effect(() => {
    if (!canInspectCloud && archiveView === 'career') {
      archiveView = 'replays';
    }
  });
  function replayEntry(item: RecordedRaceItem): ReplayListEntry {
    const race_kind = item.kind === 'tt' ? 'team_trials' : item.kind;
    if (item.cloudRow) {
      return { ...item.cloudRow, race_kind, storage: item.localEntry ? 'both' : 'cloud' };
    }

    const date = new Date(item.recordedAtMs);
    return {
      replay_id: item.id,
      account_id: accountId,
      recorded_at: item.recordedAtMs && Number.isFinite(date.getTime()) ? date.toISOString() : '',
      race_kind,
      race_id: item.raceId,
      cm_id: item.cmId,
      summary: {},
      storage: 'local',
      visibility: null,
      share_id: null
    };
  }

  function closeViewer(): void {
    playback?.abort();
    loadingRaceId = '';
    viewer = null;
    viewerLiveEnded = false;
  }

  function openFullAnalysis(): void {
    if (!viewer) return;
    viewer = { ...viewer, mode: 'analysis' };
  }

  function handleLiveRaceAction(): void {
    const live = session.liveRace;
    if (!live) return;

    if (isViewingCurrentLive) {
      closeViewer();
      return;
    }

    actionError = '';
    actionNotice = '';

    if (!canShowLiveRacePayload(live)) {
      actionError = 'The active live race does not have a replay payload yet.';
      return;
    }

    try {
      const fileName = `${live.race_kind}_${live.capture_id}.json`;
      const parsed = parseRacePayloadCaptures(live.payload, fileName, live.captured_at_ms);
      playback?.abort();
      loadingRaceId = '';
      viewerLiveEnded = false;
      viewer = {
        mode: 'live-watch',
        source: { kind: 'live', captureId: live.capture_id },
        captures: parsed,
        title: formatLiveRaceHeadline(live, courses),
        subtitle: formatRaceTimestamp(live.captured_at_ms),
        sourceLabel: 'Live'
      };
    } catch (reason: unknown) {
      actionError =
        reason instanceof Error ? reason.message : 'Unable to parse the live race payload.';
    }
  }

  async function refreshRaces(): Promise<void> {
    listing?.abort();
    listing = new AbortController();
    const { signal } = listing;
    const targetOrigin = session.companionHttpOrigin;
    const targetAccount = isSignedIn && accountId ? accountId : '';

    loading = true;
    cloudError = '';

    const localTask = (async () => {
      const direct = await listCompanionRaces(targetOrigin, { signal });
      if (direct !== null) {
        return { offline: false, origin: targetOrigin, races: direct };
      }

      const discovered = await discoverCompanionRaces({ signal });
      if (discovered !== null) {
        return { offline: false, origin: discovered.origin, races: discovered.races };
      }

      return { offline: true, origin: targetOrigin, races: [] as LocalRaceArchiveEntry[] };
    })();

    const cloudTask = targetAccount
      ? companionRepository
          .listReplays(targetAccount, { limit: 100 })
          .then((rows) => ({ ok: true as const, rows }))
          .catch((reason: unknown) => ({
            ok: false as const,
            message: reason instanceof Error ? reason.message : 'Could not load cloud race replays.'
          }))
      : Promise.resolve({ ok: true as const, rows: [] as RaceReplayRow[] });

    const [localResult, cloudResult] = await Promise.all([localTask, cloudTask]);
    if (signal.aborted) return;

    companionOffline = localResult.offline;
    localOrigin = localResult.origin;
    localRaces = localResult.races;

    if (cloudResult.ok) {
      cloudReplays = cloudResult.rows;
      sharing.changes.clear();
    } else {
      cloudReplays = [];
      cloudError = cloudResult.message;
    }

    loading = false;
  }

  async function loadRecording(item: RecordedRaceItem, signal: AbortSignal) {
    if (item.localEntry) {
      const { kind, fileName } = item.localEntry;
      try {
        const payload = await fetchCompanionRacePayload(
          kind,
          fileName,
          localOrigin || session.companionHttpOrigin,
          { signal }
        );
        return parseRacePayloadCaptures(payload, fileName, item.recordedAtMs);
      } catch (reason) {
        if (signal.aborted || !item.cloudRow) throw reason;
      }
    }

    if (!item.cloudRow || !canInspectCloud) throw new Error('No recording available.');

    const payload = await recordsRepository.replay(accountId, item.cloudRow.replay_id, signal);
    return parseRacePayloadCaptures(
      payload,
      item.kind + '_' + item.id + '.json',
      item.recordedAtMs
    );
  }

  async function analyzeRace(id: string): Promise<void> {
    const item = filteredRaces.find((race) => race.id === id);
    if (!item || id === loadingRaceId) return;

    playback?.abort();
    playback = new AbortController();
    const { signal } = playback;
    loadingRaceId = id;
    actionError = '';
    actionNotice = '';

    try {
      const parsed = await loadRecording(item, signal);
      if (signal.aborted) return;
      viewerLiveEnded = false;
      viewer = {
        mode: 'analysis',
        source: {
          kind: 'recorded',
          itemId: item.id,
          replayId: item.cloudRow?.replay_id
        },
        captures: parsed,
        title: formatRaceSummary(item, courses),
        subtitle: formatRaceTimestamp(item.recordedAtMs),
        sourceLabel: recordedRaceSourceLabel(item.source)
      };
    } catch (reason: unknown) {
      if (signal.aborted) return;
      actionError = reason instanceof Error ? reason.message : 'Could not open race replay.';
    } finally {
      if (!signal.aborted) {
        loadingRaceId = '';
      }
    }
  }

  function requestDeleteCloudReplay(id: string): void {
    const item = filteredRaces.find((race) => race.id === id);
    if (!item?.cloudRow || !accountId || isDeletingPending) return;

    pendingDeleteItem = item;
  }

  function cancelDeleteCloudReplay(): void {
    if (isDeletingPending) return;
    pendingDeleteItem = null;
  }

  async function confirmDeleteCloudReplay(): Promise<void> {
    const item = pendingDeleteItem;
    const row = item?.cloudRow;
    if (!item || !row || !accountId || isDeletingPending) return;

    isDeletingPending = true;
    actionError = '';
    actionNotice = '';

    try {
      await companionRepository.deleteReplay(accountId, row.replay_id);
      cloudReplays = cloudReplays.filter((candidate) => candidate.replay_id !== row.replay_id);

      sharing.changes.delete(row.replay_id);

      actionNotice = 'Deleted cloud replay.';
    } catch (reason: unknown) {
      actionError = reason instanceof Error ? reason.message : 'Could not delete cloud replay.';
    } finally {
      pendingDeleteItem = null;
      isDeletingPending = false;
    }
  }

  onMount(() => {
    void Promise.allSettled([loadReplayCourses(), loadCharacters(), loadProfileCatalog()]).then(
      ([courseData, names, catalog]) => {
        if (courseData.status === 'fulfilled') courses = courseData.value;
        if (names.status === 'fulfilled') characters = names.value;
        if (catalog.status === 'fulfilled') meetings = catalog.value.meetings;
      }
    );
  });

  onDestroy(() => {
    listing?.abort();
    playback?.abort();
  });

  $effect(() => {
    const _account = accountId;
    const _signedIn = isSignedIn;
    const _origin = session.companionHttpOrigin;
    untrack(() => {
      pendingDeleteItem = null;
      void refreshRaces();
    });
  });

  $effect(() => {
    const live = session.liveRace;
    untrack(() => {
      if (viewer?.source.kind !== 'live') return;

      if (!live || live.capture_id !== viewer.source.captureId) {
        viewerLiveEnded = true;
      } else {
        viewerLiveEnded = false;
      }
    });
  });
</script>

<div class="races-stack">
  {#if activeLiveRace}
    <Card padding="sm">
      <div class="live-race">
        <h2>Live race</h2>
        <span>{liveRaceHeadline}</span>
        <Button
          variant={isViewingCurrentLive ? 'secondary' : 'primary'}
          size="sm"
          icon={isViewingCurrentLive ? 'eye-off' : 'play'}
          onclick={handleLiveRaceAction}
        >
          {isViewingCurrentLive ? 'Hide live race' : 'Show live race'}
        </Button>
      </div>
    </Card>
  {/if}

  {#if actionError}
    <Banner
      title={actionError}
      tone="danger"
      reportable={false}
      dismissible
      ondismiss={() => (actionError = '')}
    />
  {/if}

  {#if actionNotice}
    <Banner
      title={actionNotice}
      tone="success"
      reportable={false}
      dismissible
      ondismiss={() => (actionNotice = '')}
    />
  {/if}

  {#if viewer}
    {#if viewer.mode === 'live-watch'}
      <CompanionLiveRaceWatch
        captures={viewer.captures}
        title={viewer.title}
        subtitle={viewer.subtitle}
        liveEnded={viewerLiveEnded}
        onanalyze={openFullAnalysis}
        onclose={closeViewer}
      />
    {:else}
      <CompanionRaceViewer
        captures={viewer.captures}
        title={viewer.title}
        subtitle={viewer.subtitle}
        sourceLabel={viewer.sourceLabel}
        liveEnded={viewerLiveEnded}
        {courses}
        onClose={closeViewer}
      />
    {/if}
  {:else}
    {#if companionOffline || cloudError || (!canInspectCloud && !bothSourcesUnavailable)}
      <div class="races-notice-list">
        {#if companionOffline && !bothSourcesUnavailable}
          <Banner
            title="Desktop companion offline"
            tone="warning"
            reportable={false}
          >
            Showing cloud replays only. Start the companion app to browse local race archives.
          </Banner>
        {/if}

        {#if cloudError}
          <Banner
            title="Cloud replays unavailable"
            tone="warning"
            reportable={false}
          >
            {cloudError}
          </Banner>
        {:else if !canInspectCloud && !bothSourcesUnavailable}
          <Banner
            title="Sign in to view cloud replays"
            tone="info"
            reportable={false}
          >
            Showing local companion archives only. Sign in and link a trainer account for cloud
            sync.
          </Banner>
        {/if}
      </div>
    {/if}

    {#if bothSourcesUnavailable && !loading}
      <EmptyState
        icon="race"
        title="No race sources available"
        description="Start the desktop companion to view local archives, or sign in with a verified trainer account to access cloud replays."
      >
        {#snippet actions()}
          {#if !isSignedIn}
            <Button
              variant="primary"
              size="sm"
              href="/login?returnTo=/companion/races"
            >
              Sign In
            </Button>
          {:else}
            <Button
              variant="primary"
              size="sm"
              href="/settings"
            >
              Link Trainer ID
            </Button>
          {/if}
          {#if onOpenSettings}
            <Button
              variant="secondary"
              size="sm"
              onclick={onOpenSettings}
            >
              Open Settings
            </Button>
          {/if}
          <Button
            variant="ghost"
            size="sm"
            icon="refresh"
            onclick={() => void refreshRaces()}
          >
            Retry
          </Button>
        {/snippet}
      </EmptyState>
    {:else}
      <Card padding="sm">
        <section
          class="replay-archive"
          aria-labelledby="recorded-races-heading"
        >
          <div
            class="archive-toolbar"
            class:career-mode={archiveView === 'career'}
          >
            <div class="archive-head">
              {#if canInspectCloud}
                <h2
                  id="recorded-races-heading"
                  class="sr-only"
                >
                  {archiveView === 'career' ? 'Career races' : 'Race replays'}
                </h2>
                <SegmentedControl
                  label="Archive category"
                  compact
                  options={archiveViewOptions}
                  value={archiveView}
                  onchange={(value) => {
                    archiveView = value === 'career' ? 'career' : 'replays';
                    search = '';
                  }}
                />
              {:else}
                <h2 id="recorded-races-heading">Race replays</h2>
              {/if}
              {#if archiveView === 'replays'}
                <SegmentedControl
                  label="Recording source"
                  compact
                  options={storageOptions}
                  bind:value={storage}
                />
              {/if}
              <Button
                variant="secondary"
                size="sm"
                icon="refresh"
                title={archiveView === 'career' ? 'Refresh career races' : 'Refresh replays'}
                ariaLabel={archiveView === 'career' ? 'Refresh career races' : 'Refresh replays'}
                loading={archiveView === 'replays' ? loading : false}
                onclick={() => {
                  if (archiveView === 'career') careerRefresh++;
                  else void refreshRaces();
                }}
              />
            </div>
            <div class="archive-tools">
              {#if archiveView === 'replays'}
                <SegmentedControl
                  label="Filter race kind"
                  compact
                  options={filterOptions}
                  bind:value={filter}
                />
              {/if}
              <TextField
                id="companion-replay-search"
                label={archiveView === 'career' ? 'Search career races' : 'Search replays'}
                hideLabel
                prefixIcon="search"
                type="search"
                placeholder={archiveView === 'career' ? 'Search career races' : 'Search replays'}
                bind:value={search}
              />
            </div>
          </div>
          {#if archiveView === 'career' && canInspectCloud}
            <CareerRaceSetsPanel
              {accountId}
              {characters}
              {search}
              refreshKey={careerRefresh}
              clearSearch={() => (search = '')}
            />
          {:else if loading && mergedRaces.length === 0}
            <Spinner
              centered
              minHeight="120px"
              label="Loading recorded races"
            />
          {:else if filteredRaces.length === 0}
            <EmptyState
              compact
              icon="race"
              title={mergedRaces.length === 0 ? 'No recorded races yet' : 'No matching races'}
              description={mergedRaces.length === 0
                ? 'Play a Champions Meeting, Room Match, or Team Trials race with the companion running to record it here.'
                : 'Try selecting a different race filter.'}
            />
          {:else}
            <ReplayList
              {rows}
              {sharing}
              {meetings}
              {characters}
              {outcomes}
              {search}
              open={analyzeRace}
              loadingId={loadingRaceId}
              deleteCloud={requestDeleteCloudReplay}
              clear={() => (search = '')}
              bind:sortKey
              bind:sortDirection
            />
          {/if}
        </section>
      </Card>
    {/if}
  {/if}

  <ReplaySharePrompt {sharing} />
  <Dialog
    open={Boolean(pendingDeleteItem)}
    title="Delete cloud replay"
    icon="trash"
    compact
    maxWidth="420px"
    onclose={cancelDeleteCloudReplay}
  >
    {#if pendingDeleteItem}
      <p class="races-delete-copy">
        Delete <strong>{formatRaceSummary(pendingDeleteItem, courses)}</strong>
        from cloud storage? This removes any shared link for this replay.
        {#if pendingDeleteItem.localEntry}
          Your local archive copy will remain on this device.
        {/if}
      </p>
    {/if}

    {#snippet actions()}
      <Button
        variant="secondary"
        size="sm"
        disabled={isDeletingPending}
        onclick={cancelDeleteCloudReplay}
      >
        Cancel
      </Button>
      <Button
        variant="danger"
        size="sm"
        icon="trash"
        loading={isDeletingPending}
        onclick={() => void confirmDeleteCloudReplay()}
      >
        Delete replay
      </Button>
    {/snippet}
  </Dialog>
</div>

<style>
  @import './companion-races.css';
</style>
