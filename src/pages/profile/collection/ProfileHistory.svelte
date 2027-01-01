<script lang="ts">
  import { fitScenarioLogo } from '@/lib/game-assets/fit-scenario-logo';
  import { getAbortSignal } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { router } from '@/routes/router';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { winRates } from '../results/meetings/meeting-repository';
  import type { LobbyOutcome } from '../results/meetings/win-rates';
  import { RaceLauncher } from './replays/race-launcher.svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import ScenarioTotals from './runs/ScenarioTotals.svelte';
  import LocalCareersPanel from './runs/LocalCareersPanel.svelte';
  import { diffLocalCareers, type LocalCareerDiffItem } from './runs/local-careers';
  import { historyRun, orderOptions, runsOnPage } from './runs/history-page';
  import UploadHealthNotice from '@/pages/companion/connection/UploadHealthNotice.svelte';
  import {
    getUploadStatus,
    listLocalCareers
  } from '@/pages/companion/connection/umapyon-uploads-client';
  import type { UploadHealth } from '@/pages/companion/connection/upload-health';
  import { scenarios } from '@/lib/game-data/scenarios';
  import { loadProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
  import { companionRepository, type RunListFilters } from '@/pages/companion/companion-repository';
  import {
    comparisonPath,
    loadRunDirectory,
    pageSize,
    type RunSummary
  } from '@/pages/training/logs/log-repository';
  import {
    nextOrder,
    runColumns,
    type RunColumn,
    type RunOrder
  } from '@/pages/training/logs/run-order';
  import { loadLogScores } from '@/pages/training/logs/log-scores.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import ReplayList from './replays/ReplayList.svelte';
  import { ReplaySharing } from './replays/replay-access.svelte';
  import ReplaySharePrompt from './replays/ReplaySharePrompt.svelte';
  import { replayPages, replaySources } from './replays/replay-sources';
  import CareerRaceSetsPanel from './replays/career-races/CareerRaceSetsPanel.svelte';
  import RunDirectory from '@/pages/training/logs/RunDirectory.svelte';
  import RunSelection from '@/pages/training/logs/RunSelection.svelte';
  import RecordError from '../records/RecordError.svelte';
  import LuckComparison from './LuckComparison.svelte';

  let {
    accountId,
    mode,
    characters
  }: {
    accountId: string;
    mode: 'runs' | 'replays';
    characters: ReadonlyMap<number, CharacterData>;
  } = $props();
  const options = [
    { value: '', label: 'All scenarios' },
    ...scenarios.map(({ id, label, image }) => ({ value: String(id), label, image }))
  ];
  const launcher = new RaceLauncher();
  let replaySort = $state('recorded');
  let replayDirection = $state<'ascending' | 'descending'>('descending');
  let historySection: HTMLDivElement;
  let offset = $state(0);
  let pageSearch = $state('');
  let replayView = $derived<'replays' | 'career'>(
    router.route.search.source === 'career' ? 'career' : 'replays'
  );
  let careerRefresh = $state(0);
  let source = $derived<string>(router.route.search.source === 'cm' ? 'cm' : '');
  const replayViewOptions = [
    { value: 'replays', label: 'Race replays', short: 'Races' },
    { value: 'career', label: 'Career races', short: 'Career' }
  ];
  const replayKinds = new SvelteSet<string>();
  let replayResults = $state.raw<ReadonlyMap<string, LobbyOutcome>>(new Map());
  const hasMeetings = $derived(replayKinds.has('cm') || replayKinds.has('champions_meeting'));
  let attempt = $state(0);
  let filters = $state<RunListFilters>({});
  let sort = $state<RunOrder>({ column: 'Newest' });
  let showScenarios = $state(false);
  let selected = $state.raw<{ run: RunSummary; name: string } | null>(null);
  let showLuck = $state(false);
  let showHistory = $state(false);
  let localOrigin = $state<string | null>(null);
  let uploadHealth = $state<UploadHealth | null>(null);
  let missingLocalCareers = $state.raw<LocalCareerDiffItem[]>([]);
  let lastLocalAccountId = '';
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  const localDiffCloudLimit = 100;
  const view = $derived(mode === 'runs' && router.route.search.view === 'luck' ? 'luck' : 'runs');
  const scores = loadLogScores(() => mode === 'runs' && showHistory);
  const catalog = $derived.by(() => {
    attempt;
    return mode === 'runs' && showHistory ? loadRunDirectory() : null;
  });
  const filtered = $derived(Boolean(filters.run_mode || filters.scenario_id || filters.status));
  const firstReplays = $derived.by(() => {
    attempt;
    if (mode !== 'replays' || replayView !== 'replays') return null;
    return companionRepository.listReplays(accountId, { limit: pageSize + 1, offset: 0 });
  });
  const sharing = $derived(new ReplaySharing(accountId));
  const getReplayPage = $derived(
    firstReplays ? replayPages({ accountId, first: firstReplays, pageSize, source }) : null
  );
  const request = $derived.by(() => {
    attempt;
    const owner = accountId;
    const page = { limit: pageSize + 1, offset };
    if (catalog) {
      return Promise.all([
        companionRepository.listRuns(owner, { ...page, ...filters }),
        catalog
      ]).then(([rows, data]) => ({
        kind: 'runs' as const,
        catalog: data,
        rows: rows.map((run) => historyRun(run, owner))
      }));
    }

    if (!getReplayPage) return null;

    return Promise.all([getReplayPage(offset), loadProfileCatalog()]).then(([rows, data]) => {
      for (const row of rows) replayKinds.add(row.race_kind);
      return { kind: 'replays' as const, rows, meetings: data.meetings };
    });
  });
  const totals = $derived.by(() => {
    attempt;
    return mode === 'runs' && showHistory ? companionRepository.getAnalytics(accountId) : null;
  });

  function changeReplayView(value: string) {
    const next = value === 'career' ? 'career' : 'replays';
    replayView = next;
    pageSearch = '';
    offset = 0;

    const url = new URL(location.href);
    if (next === 'career') url.searchParams.set('source', 'career');
    else if (source === 'cm') url.searchParams.set('source', 'cm');
    else url.searchParams.delete('source');

    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }

  function changeSource(value: string) {
    source = value;
    pageSearch = '';
    offset = 0;

    const url = new URL(location.href);
    if (value === 'cm') url.searchParams.set('source', value);
    else url.searchParams.delete('source');

    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }

  function toggleSort(column: RunColumn) {
    sort = nextOrder(sort, column);
  }

  function selectSort(value: string) {
    const column = runColumns.find((key) => key === value);
    if (column) toggleSort(column);
    else sort = { column: 'Newest' };
  }

  function selectScenario(next: RunListFilters) {
    showScenarios = false;
    pageSearch = '';
    applyFilters(next);
  }

  function refreshHistory() {
    if (mode === 'replays' && replayView === 'career') {
      careerRefresh++;
      return;
    }

    attempt++;
    if (mode === 'runs') scores.retry();
    else sharing.changes.clear();
  }

  function scheduleHistoryRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined;
      refreshHistory();
    }, 1200);
  }

  async function loadLocalUmapyonRuns(owner: string, signal: AbortSignal): Promise<void> {
    const [statusResult, careersResult] = await Promise.all([
      getUploadStatus({ signal }),
      listLocalCareers({ signal })
    ]);
    if (signal.aborted) return;

    localOrigin = statusResult?.origin ?? careersResult?.origin ?? null;
    uploadHealth = statusResult?.health ?? null;

    const careers = careersResult?.data.careers ?? [];
    if (careers.length === 0) {
      missingLocalCareers = [];
      return;
    }

    try {
      const cloudRuns = await companionRepository.listRuns(owner, { limit: localDiffCloudLimit });
      if (signal.aborted) return;

      missingLocalCareers = diffLocalCareers(careers, cloudRuns, {
        windowExhausted: cloudRuns.length >= localDiffCloudLimit
      });
    } catch {
      if (!signal.aborted) missingLocalCareers = [];
    }
  }

  function clearRunFilters() {
    pageSearch = '';
    if (filtered) applyFilters({});
  }

  function changePage(delta: number) {
    pageSearch = '';
    offset += delta;
    historySection.scrollIntoView({ block: 'start' });
  }

  function changeStatus(status: string) {
    if (status === 'completed' || status === 'in_progress' || status === 'abandoned') {
      applyFilters({ ...filters, status });
      return;
    }
    applyFilters({ ...filters, status: undefined });
  }

  function emptyTitle() {
    if (offset > 0) return 'No more records';
    if (source) return 'No replays from this source';
    return filtered ? 'No matching runs' : 'No ' + mode + ' synced yet';
  }

  function emptyDescription() {
    if (source) return;
    if (filtered) return 'Try another scenario, mode or status.';
    return 'Sync your records in Companion to see them here.';
  }

  function applyFilters(next: RunListFilters) {
    filters = next;
    offset = 0;
  }

  $effect(() => {
    if (mode !== 'replays' || !hasMeetings) return;

    attempt;
    const signal = getAbortSignal();
    replayResults = new Map();
    void winRates(accountId, signal)
      .then((outcomes) => {
        if (signal.aborted) return;

        const recorded = new Map<string, LobbyOutcome>();
        for (const outcome of outcomes) {
          if (outcome.replayId) recorded.set(outcome.replayId, outcome);
        }

        replayResults = recorded;
      })
      .catch(() => {
        // The replay remains available when the separate CM results section is private.
        if (!signal.aborted) replayResults = new Map();
      });
  });

  $effect(() => {
    if (mode !== 'runs' || !showHistory || offset !== 0) return;

    attempt;
    const owner = accountId;
    if (owner !== lastLocalAccountId) {
      lastLocalAccountId = owner;
      missingLocalCareers = [];
    }

    const signal = getAbortSignal();
    void loadLocalUmapyonRuns(owner, signal);
  });

  $effect(() => () => clearTimeout(refreshTimer));

  // Keep the first view mounted so returning does not restart the history and luck requests.
  $effect(() => {
    if (view === 'luck') showLuck = true;
    else showHistory = true;
  });
</script>

{#snippet toolbar()}
  <header
    class="toolbar"
    class:replay-toolbar={mode === 'replays'}
  >
    {#if mode === 'runs'}
      <h2>Runs</h2>
      <div class="history-search">
        <TextField
          id="run-search"
          label="Search trainees and outfits on this page"
          hideLabel
          prefixIcon="search"
          type="search"
          placeholder="Search page"
          bind:value={pageSearch}
        />
      </div>
      <div
        class="history-filters"
        onloadcapture={fitScenarioLogo}
      >
        <SelectField
          id="history-scenario"
          label="Scenario"
          hideLabel
          {options}
          value={String(filters.scenario_id ?? '')}
          onchange={(value) =>
            applyFilters({ ...filters, scenario_id: value ? Number(value) : undefined })}
        />
        <SelectField
          id="history-mode"
          label="Training mode"
          hideLabel
          options={[
            { value: '', label: 'All modes' },
            { value: 'manual', label: 'Manual' },
            { value: 'independent', label: 'Independent' }
          ]}
          value={filters.run_mode ?? ''}
          onchange={(value) =>
            applyFilters({
              ...filters,
              run_mode: value === 'manual' || value === 'independent' ? value : undefined
            })}
        />
        <SelectField
          id="history-status"
          label="Run status"
          hideLabel
          options={[
            { value: '', label: 'All statuses' },
            { value: 'completed', label: 'Completed' },
            { value: 'in_progress', label: 'In progress' },
            { value: 'abandoned', label: 'Abandoned' }
          ]}
          value={filters.status ?? ''}
          onchange={changeStatus}
        />
      </div>
      <div class="history-sort">
        <SelectField
          id="history-sort"
          label="Sort runs on this page"
          hideLabel
          prefixIcon="sort"
          options={orderOptions(sort)}
          value={sort.column}
          onchange={selectSort}
        />
      </div>
      <Button
        icon="chart"
        variant="secondary"
        size="sm"
        ariaLabel="Runs by scenario"
        title="Runs by scenario"
        ariaExpanded={showScenarios}
        ariaControls="scenario-totals"
        onclick={() => (showScenarios = !showScenarios)}
      >
        By scenario
      </Button>
      {#if filtered || pageSearch}
        <Button
          icon="close"
          variant="toolbar"
          size="sm"
          ariaLabel="Clear run filters"
          title="Clear run filters"
          onclick={clearRunFilters}
        />
      {/if}
    {:else}
      <div class="replay-view">
        <SegmentedControl
          label="Replay category"
          compact
          options={replayViewOptions}
          value={replayView}
          onchange={changeReplayView}
        />
      </div>
      {#if replayView === 'replays' && firstReplays}
        <div class="replay-sources">
          {#await firstReplays then initial}
            {@const sources = replaySources(
              replayKinds,
              initial.length <= pageSize ? initial : undefined
            )}
            {#if sources.length > 5}
              <SelectField
                id="replay-source"
                label="Replay source"
                hideLabel
                options={sources}
                value={source}
                onchange={changeSource}
              />
            {:else}
              <SegmentedControl
                label="Replay source"
                compact
                options={sources}
                value={source}
                onchange={changeSource}
              />
            {/if}
          {:catch}
            <small>Sources unavailable</small>
          {/await}
        </div>
      {/if}
      <div class="replay-search history-search">
        <TextField
          id="replay-search"
          label={replayView === 'career'
            ? 'Search career races on this page'
            : 'Search replays on this page'}
          hideLabel
          prefixIcon="search"
          type="search"
          placeholder={replayView === 'career' ? 'Search career races' : 'Search this page'}
          bind:value={pageSearch}
        />
      </div>
    {/if}
    <Button
      variant="toolbar"
      size="sm"
      icon="refresh"
      ariaLabel="Refresh"
      title="Refresh"
      onclick={refreshHistory}
    />
  </header>
  {#if mode === 'runs'}
    <div
      id="scenario-totals"
      hidden={!showScenarios}
    >
      {#if showScenarios && totals}
        {#await totals}
          <Spinner
            centered
            label="Loading training totals"
          />
        {:then analytics}
          <ScenarioTotals
            {analytics}
            filter={selectScenario}
          />
        {:catch error}
          <RecordError
            {error}
            retry={() => attempt++}
          />
        {/await}
      {/if}
    </div>
  {/if}
{/snippet}

<div
  class="history-sections"
  class:run-list={mode === 'runs'}
  bind:this={historySection}
>
  {#if view === 'runs'}
    <div class="history-controls">
      <Card padding="sm">{@render toolbar()}</Card>
    </div>
    {#if mode === 'runs' && selected}
      <RunSelection
        run={selected.run}
        name={selected.name}
        browseHref={comparisonPath(selected.run.key)}
        clear={() => (selected = null)}
      />
    {/if}
  {/if}

  {#if showLuck}
    <div
      hidden={view !== 'luck'}
      class="history-sections"
    >
      <LuckComparison
        {accountId}
        {characters}
      />
    </div>
  {/if}
  {#if showHistory}
    <div
      hidden={view === 'luck'}
      class="history-sections"
    >
      {#if mode === 'runs'}
        <UploadHealthNotice
          health={uploadHealth}
          origin={localOrigin ?? undefined}
          onUpdated={(next) => (uploadHealth = next)}
        />
        <LocalCareersPanel
          items={missingLocalCareers}
          {accountId}
          origin={localOrigin ?? undefined}
          {characters}
          onUploaded={scheduleHistoryRefresh}
        />
      {/if}
      <Card padding="sm">
        {#if mode === 'replays' && replayView === 'career'}
          <CareerRaceSetsPanel
            {accountId}
            {characters}
            search={pageSearch}
            refreshKey={careerRefresh}
            {pageSize}
            clearSearch={() => (pageSearch = '')}
          />
        {:else if request}
          {#await request}
            <Spinner
              centered
              label="Loading history"
            />
          {:then history}
            {@const rows = history.rows}
            {#if !rows.length}
              <EmptyState
                compact
                icon="activity"
                description={emptyDescription()}
                title={emptyTitle()}
              >
                {#snippet actions()}
                  {#if source}
                    <Button
                      size="sm"
                      variant="secondary"
                      onclick={() => changeSource('')}
                    >
                      Show all sources
                    </Button>
                  {:else if !filtered && !offset}
                    <Button
                      size="sm"
                      variant="secondary"
                      href="/companion/sync"
                    >
                      Open Companion sync
                    </Button>
                  {/if}
                {/snippet}
              </EmptyState>
            {:else if history.kind === 'runs'}
              {@const matches = runsOnPage({
                rows: history.rows,
                catalog: history.catalog,
                search: pageSearch,
                scores,
                sort
              })}
              {#if history.catalog.incomplete || scores.failed}
                <div class="history-warning">
                  <span>
                    {history.catalog.incomplete
                      ? 'Some trainee, deck or skill data is unavailable.'
                      : 'Log scores are unavailable.'}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onclick={history.catalog.incomplete ? refreshHistory : scores.retry}
                  >
                    Retry
                  </Button>
                </div>
              {/if}
              {#if matches.length}
                <RunDirectory
                  catalog={history.catalog}
                  runs={matches}
                  {scores}
                  profileHistory
                  sorting={{ order: sort, toggle: toggleSort }}
                  selectedKey={selected?.run.key}
                >
                  {#snippet actions(item, name)}
                    {#if selected && selected.run.key !== item.key}
                      <Button
                        size="sm"
                        variant="row"
                        icon="add"
                        title={'Use ' + name + ' as run B'}
                        ariaLabel={'Use as B to compare ' + selected.name + ' with ' + name}
                        href={comparisonPath(selected.run.key, item.key)}
                      />
                    {:else}
                      <Button
                        size="sm"
                        variant="row"
                        ariaLabel={selected ? 'Run A, remove ' + name : 'Compare ' + name}
                        icon={selected ? 'check' : 'swap'}
                        title={selected ? 'Remove run A' : 'Compare runs'}
                        ariaPressed={Boolean(selected)}
                        onclick={() => (selected = selected ? null : { run: item, name })}
                      />
                    {/if}
                  {/snippet}
                </RunDirectory>
              {:else}
                <EmptyState
                  title="No matching trainees on this page"
                  description="Try a different name or outfit."
                  icon="search"
                  compact
                >
                  {#snippet actions()}
                    <Button
                      size="sm"
                      variant="secondary"
                      onclick={() => (pageSearch = '')}
                    >
                      Clear search
                    </Button>
                  {/snippet}
                </EmptyState>
              {/if}
            {:else}
              {#if launcher.error}
                <p role="alert">{launcher.error}</p>
              {/if}
              <ReplayList
                {sharing}
                rows={history.rows.slice(0, pageSize)}
                meetings={history.meetings}
                loadingId={launcher.loadingId}
                open={(id, title) => launcher.recorded(accountId, id, title)}
                outcomes={replayResults}
                {characters}
                bind:sortKey={replaySort}
                bind:sortDirection={replayDirection}
                search={pageSearch}
                clear={() => (pageSearch = '')}
              />
            {/if}
            {#if offset > 0 || rows.length > pageSize}
              <div class="more">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!offset}
                  onclick={() => changePage(-pageSize)}
                >
                  Previous
                </Button>
                <small>Page {offset / pageSize + 1}</small>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={rows.length <= pageSize}
                  onclick={() => changePage(pageSize)}
                >
                  Next
                </Button>
              </div>
            {/if}
          {:catch error}
            <RecordError
              {error}
              retry={() => attempt++}
            />
          {/await}
        {/if}
      </Card>
    </div>
  {/if}
</div>

{#if mode === 'replays' && replayView === 'replays'}
  <ReplaySharePrompt {sharing} />
{/if}

<style>
  @import '../records/record-toolbar.css';

  @import '../../training/logs/run-controls.css';
  @import './profile-history.css';
</style>
