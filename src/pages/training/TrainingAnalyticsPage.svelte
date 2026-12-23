<script lang="ts">
  import './training.css';
  import { onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import AppPage from '@/layouts/AppPage.svelte';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import {
    companionRepository,
    type TrainingRunDetail,
    type TrainingRunRow
  } from '@/pages/companion/companion-repository';
  import { authRepository } from '@/services/auth/auth-repository';
  import { authReady, authUser } from '@/services/auth/auth-state';
  import { router } from '@/routes/router';
  import RunAnalysisView from './RunAnalysisView.svelte';
  import { ownerRunPath, sharedRunPath } from './run-links';
  import { formatCountdownHm, msUntilDailyReset } from './training-analysis';
  import {
    buildPreviewTurnLog,
    mergeUserRunsIntoDecks,
    mergeUserRunsIntoFeed,
    trainingRepository
  } from './training-repository';
  import type { TrainingAnalyticsDataset, TrainingRunFeedRow, TrainingTab } from './training-types';
  import TrainingCardsTab from './TrainingCardsTab.svelte';
  import TrainingDecksTab from './TrainingDecksTab.svelte';
  import TrainingOverviewTab from './TrainingOverviewTab.svelte';
  import TrainingRunsTab from './TrainingRunsTab.svelte';
  import TrainingScheduleTab from './TrainingScheduleTab.svelte';

  function initialTabFromPath(pathname: string): TrainingTab {
    if (pathname.startsWith('/training/decks')) return 'decks';
    if (pathname.startsWith('/run/') || pathname.startsWith('/training/runs')) return 'runs';
    if (pathname.startsWith('/training/cards')) return 'cards';
    if (pathname.startsWith('/training/schedule')) return 'schedule';
    return 'overview';
  }

  function runIdFromPath(pathname: string): string | null {
    const match = pathname.match(/^\/(?:run|training\/runs)\/([^/?#]+)$/);
    if (!match?.[1]) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }

  let activeTab = $state<TrainingTab>(
    typeof window !== 'undefined' ? initialTabFromPath(window.location.pathname) : 'overview'
  );
  let routeRunId = $state<string | null>(
    typeof window !== 'undefined' ? runIdFromPath(window.location.pathname) : null
  );
  let dataset = $state.raw<TrainingAnalyticsDataset | null>(null);
  let loading = $state(true);
  let error = $state('');

  let characters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let supportCards = $state.raw<ReadonlyMap<number, SupportCardData>>(new Map());
  let skills = $state.raw<ReadonlyMap<number, SkillData>>(new Map());

  let accountId = $state('');
  let accountLookupDone = $state(false);
  let ownedRoster = $state.raw<ReadonlyMap<number, number>>(new Map());
  let ownRuns = $state.raw<TrainingRunRow[]>([]);
  let runsInitialSearch = $state('');

  let inspectingRun = $state<TrainingRunDetail | null>(null);
  let inspectingBusy = $state(false);
  let runNotFoundId = $state('');
  let lastResolvedRouteKey = '';
  let lastRouterPath = typeof window !== 'undefined' ? window.location.pathname : '/training';
  let resetCountdown = $state(formatCountdownHm(msUntilDailyReset()));

  const tabs: TabItem[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'decks', label: 'Decks' },
    { id: 'runs', label: 'Runs' },
    { id: 'cards', label: 'Support Cards' },
    { id: 'schedule', label: 'Schedule' }
  ];

  const scenarioIds = $derived(dataset ? dataset.overview.scenarios.map((s) => s.scenario_id) : []);

  const mergedRuns = $derived(
    dataset
      ? mergeUserRunsIntoFeed(dataset.runs.runs, ownRuns, dataset.benchmarks, dataset.decks.decks)
      : []
  );

  const mergedDecks = $derived(
    dataset ? mergeUserRunsIntoDecks(dataset.decks.decks, mergedRuns, supportCards) : []
  );

  const myFeedRuns = $derived(mergedRuns.filter((r) => r.is_mine));

  const activeBenchmark = $derived.by(() => {
    if (!dataset || !inspectingRun) return null;
    return (
      dataset.benchmarks.scenarios.find((s) => s.scenario_id === inspectingRun?.scenario_id) ?? null
    );
  });

  onMount(() => {
    let active = true;

    void loadAll(false);

    void Promise.allSettled([loadCharacters(), loadSupportCards(), loadSkills()]).then(
      ([charRes, cardRes, skillRes]) => {
        if (!active) return;
        if (charRes.status === 'fulfilled') characters = charRes.value;
        if (cardRes.status === 'fulfilled') {
          supportCards = new Map(cardRes.value.map((c) => [Number(c.id), c]));
        }
        if (skillRes.status === 'fulfilled') skills = skillRes.value;
      }
    );

    const handlePopState = () => {
      const nextRunId = runIdFromPath(window.location.pathname);
      activeTab = initialTabFromPath(window.location.pathname);
      routeRunId = nextRunId;
      lastRouterPath = window.location.pathname;
      if (!nextRunId) {
        inspectingRun = null;
        runNotFoundId = '';
        lastResolvedRouteKey = '';
      }
    };
    window.addEventListener('popstate', handlePopState);

    const timer = setInterval(() => {
      resetCountdown = formatCountdownHm(msUntilDailyReset());
    }, 30_000);

    return () => {
      active = false;
      window.removeEventListener('popstate', handlePopState);
      clearInterval(timer);
    };
  });

  $effect(() => {
    const pathname = router.route.pathname;
    if (!pathname.startsWith('/training') && !pathname.startsWith('/run/')) return;
    if (pathname === lastRouterPath) return;
    lastRouterPath = pathname;
    const nextRunId = runIdFromPath(pathname);
    activeTab = initialTabFromPath(pathname);
    routeRunId = nextRunId;
    if (!nextRunId) {
      inspectingRun = null;
      runNotFoundId = '';
      lastResolvedRouteKey = '';
    }
  });

  $effect(() => {
    const targetRunId = routeRunId;
    if (!targetRunId || !dataset) return;
    if (inspectingRun?.run_id === targetRunId) return;

    const feedHit = mergedRuns.find(
      (entry) =>
        entry.run_id === targetRunId || (entry.share_id !== null && entry.share_id === targetRunId)
    );
    if (feedHit) {
      lastResolvedRouteKey = `${targetRunId}:${accountId}`;
      void inspectFeedRun(feedHit, false);
      return;
    }

    // Wait for linked-account resolution before concluding a private/direct run is missing.
    if (!accountLookupDone) {
      inspectingBusy = true;
      return;
    }

    const resolveKey = `${targetRunId}:${accountId}`;
    if (lastResolvedRouteKey === resolveKey) return;
    lastResolvedRouteKey = resolveKey;
    void openRunById(targetRunId);
  });

  $effect(() => {
    if (!$authReady) {
      accountLookupDone = false;
      return;
    }
    if (!$authUser) {
      accountId = '';
      ownedRoster = new Map();
      ownRuns = [];
      accountLookupDone = true;
      return;
    }
    let cancelled = false;
    accountLookupDone = false;
    void authRepository
      .linkedAccounts(true)
      .then(async (accounts) => {
        if (cancelled) return;
        const verified = accounts.find((a) => a.verification_status === 'verified');
        if (!verified) return;
        accountId = verified.account_id;
        const [rosterRes, runsRes] = await Promise.allSettled([
          companionRepository.getSupportRoster(verified.account_id),
          companionRepository.listRuns(verified.account_id, { limit: 100 })
        ]);
        if (cancelled) return;
        if (rosterRes.status === 'fulfilled') {
          ownedRoster = new Map(rosterRes.value.map((r) => [r.support_card_id, r.limit_break]));
        }
        if (runsRes.status === 'fulfilled') {
          ownRuns = runsRes.value;
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) accountLookupDone = true;
      });

    return () => {
      cancelled = true;
    };
  });

  async function loadAll(refresh: boolean): Promise<void> {
    loading = true;
    error = '';
    try {
      dataset = await trainingRepository.loadDataset(refresh);
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Failed to load training analytics.';
    } finally {
      loading = false;
    }
  }

  function selectTab(tab: TrainingTab): void {
    activeTab = tab;
    routeRunId = null;
    inspectingRun = null;
    runNotFoundId = '';
    lastResolvedRouteKey = '';
    if (typeof window !== 'undefined') {
      const target = tab === 'overview' ? '/training' : `/training/${tab}`;
      lastRouterPath = target;
      window.history.replaceState(null, '', target);
    }
  }

  function closeRunAnalysis(): void {
    routeRunId = null;
    inspectingRun = null;
    runNotFoundId = '';
    lastResolvedRouteKey = '';
    if (typeof window !== 'undefined') {
      const target = activeTab === 'overview' ? '/training' : `/training/${activeTab}`;
      lastRouterPath = target;
      window.history.pushState(null, '', target);
    }
  }

  function openDeckRuns(deckHash: string): void {
    runsInitialSearch = deckHash;
    selectTab('runs');
  }

  function buildDetailFromShared(
    shared: Awaited<ReturnType<typeof companionRepository.getPublicRunShare>>
  ): TrainingRunDetail {
    return {
      run_id: shared.run_id,
      account_id: shared.account_id ?? 'public',
      trained_chara_id: shared.trained_chara_id,
      card_id: shared.card_id,
      scenario_id: shared.scenario_id,
      region: shared.region,
      run_mode: shared.run_mode,
      status: shared.status,
      has_turn_log: shared.has_turn_log,
      turn_count: shared.turn_count,
      last_turn: shared.turn_count,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      rank_score: shared.rank_score,
      luck_score: shared.luck_score,
      final_stats: shared.final_stats,
      deck: shared.deck,
      parents: shared.parents,
      sparks: shared.sparks,
      summary_metrics: shared.summary_metrics,
      share_id: shared.share_id,
      visibility: 'public',
      share_scope: shared.share_scope === 'full_replay' ? 'full_replay' : 'summary_only',
      redact_trainer: shared.redact_trainer,
      started_at: null,
      completed_at: shared.completed_at,
      created_at: shared.completed_at ?? new Date().toISOString(),
      updated_at: shared.completed_at ?? new Date().toISOString(),
      turn_log: shared.turn_log
    };
  }

  async function openRunById(targetId: string): Promise<void> {
    runNotFoundId = '';
    const feedMatch = mergedRuns.find(
      (entry) =>
        entry.run_id === targetId || (entry.share_id !== null && entry.share_id === targetId)
    );
    if (feedMatch) {
      await inspectFeedRun(feedMatch, false);
      return;
    }

    inspectingBusy = true;
    try {
      if (accountId) {
        try {
          inspectingRun = await companionRepository.getRunDetail(accountId, targetId, true);
          return;
        } catch {
          /* Fall through to public share lookup. */
        }
      }
      const shared = await companionRepository.getPublicRunShare(targetId, true);
      inspectingRun = buildDetailFromShared(shared);
    } catch {
      inspectingRun = null;
      runNotFoundId = targetId;
    } finally {
      inspectingBusy = false;
    }
  }

  async function inspectFeedRun(row: TrainingRunFeedRow, updateUrl = true): Promise<void> {
    inspectingBusy = true;
    runNotFoundId = '';
    routeRunId = row.run_id;
    lastResolvedRouteKey = `${row.run_id}:${accountId}`;
    if (typeof window !== 'undefined') {
      if (updateUrl && (row.share_id || (row.is_mine && accountId))) {
        const target = row.share_id
          ? sharedRunPath(row.share_id)
          : ownerRunPath(accountId, row.run_id);
        lastRouterPath = target;
        if (window.location.pathname !== target) {
          window.history.pushState(null, '', target);
        }
      }
      window.scrollTo({ top: 0 });
    }
    try {
      // If it's the user's own run and we have their accountId, fetch the full R2 turn log.
      if (row.is_mine && accountId) {
        inspectingRun = await companionRepository.getRunDetail(accountId, row.run_id, true);
        return;
      }
      // If it has a public share_id, load the shared full turn log from backend.
      if (row.share_id) {
        const shared = await companionRepository.getPublicRunShare(row.share_id, true);
        inspectingRun = buildDetailFromShared(shared);
        return;
      }
    } catch {
      /* Fall back cleanly to summary scorecard from the feed row. */
    } finally {
      inspectingBusy = false;
    }

    // Construct scorecard directly from the feed row (with realistic preview turn log when in preview mode).
    const previewTurnLog =
      dataset?.isPreview && row.has_turn_log ? buildPreviewTurnLog(row) : undefined;
    inspectingRun = {
      run_id: row.run_id,
      account_id: 'community',
      trained_chara_id: null,
      card_id: row.card_id,
      scenario_id: row.scenario_id,
      region: row.region,
      run_mode: row.run_mode === 'independent' ? 'independent' : 'manual',
      status: 'completed',
      has_turn_log: row.has_turn_log,
      turn_count: row.turn_count,
      last_turn: row.turn_count,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      rank_score: row.rank_score,
      luck_score: row.luck_score,
      final_stats: {
        speed: row.stats[0],
        stamina: row.stats[1],
        power: row.stats[2],
        guts: row.stats[3],
        wit: row.stats[4]
      },
      deck: row.deck_cards,
      parents: dataset?.isPreview
        ? [
            {
              card_id: 100401,
              blue_stars: 3,
              pink_stars: 3,
              green_stars: 2,
              white_count: 6,
              rank_score: 22800,
              is_borrowed: false
            },
            {
              card_id: 101301,
              blue_stars: 3,
              pink_stars: 2,
              green_stars: 3,
              white_count: 8,
              rank_score: 23450,
              is_borrowed: true
            }
          ]
        : [],
      sparks: dataset?.isPreview
        ? {
            blue_stat: 'Speed',
            blue_stars: 3,
            pink_type: 'Mile',
            pink_stars: 3,
            green_stars: 2,
            total_3star_count: row.sparks_3star,
            white_count: row.white_sparks
          }
        : {
            total_3star_count: row.sparks_3star,
            white_count: row.white_sparks
          },
      summary_metrics: {
        player_label: row.player_label,
        unspent_sp: row.unspent_sp,
        races_run: row.races_run,
        fans: row.fans
      },
      share_id: row.share_id,
      visibility: 'public',
      share_scope: previewTurnLog ? 'full_replay' : 'summary_only',
      redact_trainer: true,
      started_at: null,
      completed_at: row.completed_at,
      created_at: row.completed_at,
      updated_at: row.completed_at,
      ...(previewTurnLog ? { turn_log: previewTurnLog } : {})
    };
  }
</script>

<AppPage
  routeId="training"
  title="Training Analytics & Run Logs"
  description="Crowdsourced deck performance, empirical support card telemetry, FFLogs-style run parse analysis, and career schedule comparator."
  eyebrow="Companion Flywheel"
  badge="Beta"
  width="wide"
  adsEnabled={false}
>
  {#snippet actions()}
    <Button
      variant="secondary"
      size="sm"
      href="/companion"
    >
      Open Companion
    </Button>
    <Button
      variant="ghost"
      size="sm"
      icon="refresh"
      onclick={() => void loadAll(true)}
    >
      Refresh
    </Button>
  {/snippet}

  <div class="training-stack">
    <header class="training-topbar">
      <div class="training-tabs">
        <Tabs
          items={tabs}
          value={inspectingRun ? '' : activeTab}
          variant="pills"
          compact
          label="Training analytics sections"
          onchange={(next) => selectTab(next as TrainingTab)}
        />
      </div>

      <div class="training-topbar-meta">
        <span
          class="reset-pill"
          title="Daily reset at 15:00 UTC"
        >
          Reset in {resetCountdown}
        </span>
        {#if dataset}
          <Badge tone={dataset.isPreview ? 'warning' : 'success'}>
            {dataset.sourceLabel}
          </Badge>
        {/if}
      </div>
    </header>

    {#if dataset?.isPreview}
      <Banner
        title="Preview dataset active (live R2 flywheel ready)"
        tone="info"
        reportable={false}
      >
        Showing sample training analytics until <code>umamoe-training-analytics</code>
        publishes its first
        <code>data.uma.moe/training/</code>
        snapshot. Your own linked account runs &amp; support box still merge automatically when signed
        in.
      </Banner>
    {/if}

    {#if error}
      <Banner
        title={error}
        tone="danger"
        reportable={false}
      />
    {/if}

    {#if runNotFoundId}
      <Banner
        title={`Run "${runNotFoundId}" could not be loaded`}
        tone="warning"
        reportable={false}
      >
        This run may be private or no longer in the recent feed.
        <div style="margin-top: 8px;">
          <Button
            variant="secondary"
            size="sm"
            onclick={() => selectTab('runs')}
          >
            Browse All Runs
          </Button>
        </div>
      </Banner>
    {/if}

    {#if loading && !dataset}
      <Spinner
        centered
        minHeight="240px"
        label="Loading training flywheel analytics"
      />
    {:else if inspectingBusy}
      <Spinner
        centered
        minHeight="200px"
        label="Loading run turn log & benchmarks"
      />
    {:else if inspectingRun}
      <RunAnalysisView
        run={inspectingRun}
        benchmark={activeBenchmark}
        {characters}
        {supportCards}
        {skills}
        onClose={closeRunAnalysis}
      />
    {:else if dataset}
      {#if activeTab === 'overview'}
        <TrainingOverviewTab
          overview={dataset.overview}
          ownRuns={myFeedRuns}
          {characters}
          onOpenTab={selectTab}
          onInspectRun={(run) => void inspectFeedRun(run)}
        />
      {:else if activeTab === 'decks'}
        <TrainingDecksTab
          decks={mergedDecks}
          {scenarioIds}
          {ownedRoster}
          hasOwnRuns={myFeedRuns.length > 0}
          {characters}
          {supportCards}
          {skills}
          onSelectDeckRuns={openDeckRuns}
        />
      {:else if activeTab === 'runs'}
        <TrainingRunsTab
          runs={mergedRuns}
          {scenarioIds}
          initialSearch={runsInitialSearch}
          hasOwnRuns={myFeedRuns.length > 0}
          {characters}
          {supportCards}
          onInspectRun={(run) => void inspectFeedRun(run)}
          onClearInitialSearch={() => (runsInitialSearch = '')}
        />
      {:else if activeTab === 'cards'}
        <TrainingCardsTab
          cards={dataset.cards.cards}
          {scenarioIds}
          {ownedRoster}
          {supportCards}
          {skills}
        />
      {:else}
        <TrainingScheduleTab {characters} />
      {/if}
    {/if}
  </div>
</AppPage>
