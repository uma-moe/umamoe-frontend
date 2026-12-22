<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import Badge from '@/components/Badge.svelte';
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
    formatFileSize,
    formatLiveRaceHeadline,
    formatRaceSummary,
    formatRaceTimestamp,
    liveRaceKindLabel,
    parseRacePayloadCaptures,
    recordedRaceKindLabel,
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

  type CloudActionKind = 'share' | 'copy' | 'delete';

  interface BusyCloudAction {
    replayId: string;
    action: CloudActionKind;
  }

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
  let shareUrls = $state.raw(new Map<string, string>());
  let localOrigin = $state('');
  let loading = $state(false);
  let companionOffline = $state(false);
  let cloudError = $state('');
  let actionError = $state('');
  let actionNotice = $state('');
  let filter = $state<RaceKindFilter>('all');
  let loadingRaceId = $state('');
  let busyCloudAction = $state<BusyCloudAction | null>(null);
  let pendingDeleteItem = $state.raw<RecordedRaceItem | null>(null);
  let viewer = $state.raw<ViewerState | null>(null);
  let viewerLiveEnded = $state(false);

  let listRequestSeq = 0;
  let viewerRequestSeq = 0;

  const mergedRaces = $derived(mergeRecordedRaces(localRaces, cloudReplays));
  const filteredRaces = $derived(filterRecordedRaces(mergedRaces, filter));
  const kindCounts = $derived(countRecordedRacesByKind(mergedRaces));
  const sourceCounts = $derived(countRecordedRacesBySource(mergedRaces));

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
  const isDeletingPending = $derived(
    Boolean(
      pendingDeleteItem?.cloudRow &&
      busyCloudAction?.replayId === pendingDeleteItem.cloudRow.replay_id &&
      busyCloudAction.action === 'delete'
    )
  );

  function isCloudActionLoading(replayId: string, action: CloudActionKind): boolean {
    return busyCloudAction?.replayId === replayId && busyCloudAction.action === action;
  }

  function closeViewer(): void {
    viewerRequestSeq += 1;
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
      viewerRequestSeq += 1;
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
    listRequestSeq += 1;
    const seq = listRequestSeq;
    const targetOrigin = session.companionHttpOrigin;
    const targetAccount = isSignedIn && accountId ? accountId : '';

    loading = true;
    cloudError = '';

    const localTask = (async () => {
      const direct = await listCompanionRaces(targetOrigin);
      if (direct !== null) {
        return { offline: false, origin: targetOrigin, races: direct };
      }

      const discovered = await discoverCompanionRaces();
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
    if (seq !== listRequestSeq) return;

    companionOffline = localResult.offline;
    localOrigin = localResult.origin;
    localRaces = localResult.races;

    if (cloudResult.ok) {
      cloudReplays = cloudResult.rows;
    } else {
      cloudReplays = [];
      cloudError = cloudResult.message;
    }

    loading = false;
  }

  async function loadCloudReplayPayload(
    row: RaceReplayRow,
    kind: RecordedRaceItem['kind']
  ): Promise<{ payload: unknown; fileName: string }> {
    const detail = await companionRepository.getReplayDetail(accountId, row.replay_id, true);
    if (detail.share_cdn_url) {
      const nextUrls = new Map(shareUrls);
      nextUrls.set(row.replay_id, detail.share_cdn_url);
      shareUrls = nextUrls;
    }

    return {
      payload: detail.payload,
      fileName: `${kind}_${row.replay_id}.json`
    };
  }

  async function analyzeRace(item: RecordedRaceItem): Promise<void> {
    if (loadingRaceId) return;

    viewerRequestSeq += 1;
    const seq = viewerRequestSeq;
    loadingRaceId = item.id;
    actionError = '';
    actionNotice = '';

    try {
      let payload: unknown;
      let fileName = item.localEntry?.fileName ?? `${item.kind}_${item.id}.json`;

      if (item.localEntry) {
        const origin = localOrigin || session.companionHttpOrigin;
        try {
          payload = await fetchCompanionRacePayload(
            item.localEntry.kind,
            item.localEntry.fileName,
            origin
          );
        } catch (localError: unknown) {
          if (!item.cloudRow || !canInspectCloud) {
            throw localError;
          }

          const cloudResult = await loadCloudReplayPayload(item.cloudRow, item.kind);
          payload = cloudResult.payload;
          fileName = cloudResult.fileName;
        }
      } else if (item.cloudRow && canInspectCloud) {
        const cloudResult = await loadCloudReplayPayload(item.cloudRow, item.kind);
        payload = cloudResult.payload;
        fileName = cloudResult.fileName;
      } else {
        throw new Error('No local file or signed-in cloud account is available for this race.');
      }

      if (seq !== viewerRequestSeq) return;

      const parsed = parseRacePayloadCaptures(payload, fileName, item.recordedAtMs);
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
      if (seq !== viewerRequestSeq) return;
      actionError = reason instanceof Error ? reason.message : 'Could not open race replay.';
    } finally {
      if (seq === viewerRequestSeq) {
        loadingRaceId = '';
      }
    }
  }

  async function toggleShareReplay(item: RecordedRaceItem): Promise<void> {
    const row = item.cloudRow;
    if (!row || !accountId || busyCloudAction) return;

    busyCloudAction = { replayId: row.replay_id, action: 'share' };
    actionError = '';
    actionNotice = '';

    const nextVisibility = row.visibility === 'private' ? 'unlisted' : 'private';

    try {
      const updated = await companionRepository.updateReplayShare(accountId, row.replay_id, {
        visibility: nextVisibility,
        redact_trainer: row.redact_trainer
      });

      cloudReplays = cloudReplays.map((candidate) => {
        if (candidate.replay_id !== row.replay_id) return candidate;

        return {
          ...candidate,
          visibility: updated.visibility as RaceReplayRow['visibility'],
          share_id: updated.share_id,
          redact_trainer: updated.redact_trainer
        };
      });

      const nextUrls = new Map(shareUrls);
      if (updated.share_cdn_url) {
        nextUrls.set(row.replay_id, updated.share_cdn_url);
      } else if (nextVisibility === 'private') {
        nextUrls.delete(row.replay_id);
      }
      shareUrls = nextUrls;

      actionNotice =
        nextVisibility === 'private'
          ? 'Replay set to private.'
          : 'Replay is now unlisted and ready to share.';
    } catch (reason: unknown) {
      actionError = reason instanceof Error ? reason.message : 'Could not update share settings.';
    } finally {
      busyCloudAction = null;
    }
  }

  async function copyShareLink(item: RecordedRaceItem): Promise<void> {
    const row = item.cloudRow;
    if (!row || !accountId || busyCloudAction) return;

    busyCloudAction = { replayId: row.replay_id, action: 'copy' };
    actionError = '';
    actionNotice = '';

    try {
      let shareUrl = shareUrls.get(row.replay_id) ?? '';
      if (!shareUrl) {
        const detail = await companionRepository.getReplayDetail(accountId, row.replay_id, false);
        shareUrl = detail.share_cdn_url ?? '';
        if (shareUrl) {
          const nextUrls = new Map(shareUrls);
          nextUrls.set(row.replay_id, shareUrl);
          shareUrls = nextUrls;
        }
      }

      if (!shareUrl) {
        throw new Error('No share link is available for this replay yet.');
      }

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        actionNotice = 'Share link copied to clipboard.';
      } else {
        actionNotice = `Share link: ${shareUrl}`;
      }
    } catch (reason: unknown) {
      actionError = reason instanceof Error ? reason.message : 'Could not copy share link.';
    } finally {
      busyCloudAction = null;
    }
  }

  function requestDeleteCloudReplay(item: RecordedRaceItem): void {
    if (!item.cloudRow || !accountId || busyCloudAction) return;
    pendingDeleteItem = item;
  }

  function cancelDeleteCloudReplay(): void {
    if (isDeletingPending) return;
    pendingDeleteItem = null;
  }

  async function confirmDeleteCloudReplay(): Promise<void> {
    const item = pendingDeleteItem;
    const row = item?.cloudRow;
    if (!item || !row || !accountId || busyCloudAction) return;

    busyCloudAction = { replayId: row.replay_id, action: 'delete' };
    actionError = '';
    actionNotice = '';

    try {
      await companionRepository.deleteReplay(accountId, row.replay_id);
      cloudReplays = cloudReplays.filter((candidate) => candidate.replay_id !== row.replay_id);

      const nextUrls = new Map(shareUrls);
      nextUrls.delete(row.replay_id);
      shareUrls = nextUrls;

      actionNotice = 'Deleted cloud replay.';
    } catch (reason: unknown) {
      actionError = reason instanceof Error ? reason.message : 'Could not delete cloud replay.';
    } finally {
      pendingDeleteItem = null;
      busyCloudAction = null;
    }
  }

  onMount(() => {
    void loadReplayCourses()
      .then((value) => {
        courses = value;
      })
      .catch(() => {});
  });

  onDestroy(() => {
    listRequestSeq += 1;
    viewerRequestSeq += 1;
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
    <Banner
      title={`Live race detected: ${liveRaceKindLabel(activeLiveRace.race_kind)}`}
      tone="info"
      reportable={false}
    >
      <div class="races-live-banner-row">
        <div class="races-live-meta">
          <Badge tone="accent">Live</Badge>
          <span>{liveRaceHeadline}</span>
        </div>
        <div class="races-live-actions">
          <Button
            variant={isViewingCurrentLive ? 'secondary' : 'primary'}
            size="sm"
            icon={isViewingCurrentLive ? 'eye-off' : 'race'}
            onclick={handleLiveRaceAction}
          >
            {isViewingCurrentLive ? 'Hide live race' : 'Show live race'}
          </Button>
        </div>
      </div>
    </Banner>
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
      <section
        class="races-card"
        aria-labelledby="recorded-races-heading"
      >
        <div class="races-head">
          <div class="races-title-group">
            <h2 id="recorded-races-heading">Recorded Races</h2>
            <div class="races-source-counts">
              <Badge tone="neutral">Local {sourceCounts.local}</Badge>
              <Badge tone="neutral">Cloud {sourceCounts.cloud}</Badge>
              {#if sourceCounts.both > 0}
                <Badge tone="neutral">Both {sourceCounts.both}</Badge>
              {/if}
            </div>
          </div>

          <div class="races-toolbar">
            <SegmentedControl
              label="Filter race kind"
              compact
              options={filterOptions}
              bind:value={filter}
            />
            <Button
              variant="secondary"
              size="sm"
              icon="refresh"
              {loading}
              onclick={() => void refreshRaces()}
            >
              Refresh
            </Button>
          </div>
        </div>

        {#if loading && mergedRaces.length === 0}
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
          <div class="races-list">
            {#each filteredRaces as item (item.id)}
              <article class="race-row">
                <div class="race-row-main">
                  <div class="race-row-badges">
                    <Badge tone="accent">{recordedRaceKindLabel(item.kind)}</Badge>
                    <Badge tone="neutral">{recordedRaceSourceLabel(item.source)}</Badge>
                    {#if item.cloudRow && item.cloudRow.visibility !== 'private'}
                      <Badge tone="success">Shared</Badge>
                    {/if}
                  </div>
                  <div
                    class="race-row-summary"
                    title={formatRaceSummary(item, courses)}
                  >
                    {formatRaceSummary(item, courses)}
                  </div>
                  <div class="race-row-meta">
                    <span>{formatRaceTimestamp(item.recordedAtMs)}</span>
                    {#if item.localEntry && item.localEntry.sizeBytes > 0}
                      <span>{formatFileSize(item.localEntry.sizeBytes)}</span>
                    {/if}
                  </div>
                </div>

                <div class="race-row-actions">
                  <Button
                    variant="primary"
                    size="sm"
                    icon="analysis"
                    loading={loadingRaceId === item.id}
                    disabled={Boolean(loadingRaceId && loadingRaceId !== item.id)}
                    onclick={() => void analyzeRace(item)}
                  >
                    Analyze
                  </Button>
                  {#if item.cloudRow && canInspectCloud}
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={item.cloudRow.visibility === 'private' ? 'share' : 'lock'}
                      loading={isCloudActionLoading(item.cloudRow.replay_id, 'share')}
                      disabled={Boolean(busyCloudAction)}
                      onclick={() => void toggleShareReplay(item)}
                    >
                      {item.cloudRow.visibility === 'private' ? 'Share' : 'Make Private'}
                    </Button>
                    {#if item.cloudRow.visibility !== 'private'}
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="copy"
                        loading={isCloudActionLoading(item.cloudRow.replay_id, 'copy')}
                        disabled={Boolean(busyCloudAction)}
                        onclick={() => void copyShareLink(item)}
                      >
                        Copy Link
                      </Button>
                    {/if}
                    <Button
                      variant="danger"
                      size="sm"
                      icon="trash"
                      loading={isCloudActionLoading(item.cloudRow.replay_id, 'delete')}
                      disabled={Boolean(busyCloudAction)}
                      onclick={() => requestDeleteCloudReplay(item)}
                    >
                      Delete
                    </Button>
                  {/if}
                </div>
              </article>
            {/each}
          </div>
        {/if}
      </section>
    {/if}
  {/if}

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
