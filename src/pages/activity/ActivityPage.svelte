<script lang="ts">
  import { untrack } from 'svelte';
  import { router } from '@/routes/router';
  import type { ActivityHall, ActivityReport } from '@/lib/activity/activity-types';
  import AppPage from '@/layouts/AppPage.svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import Icon from '@/components/Icon.svelte';
  import Pagination from '@/components/navigation/Pagination.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import { activityRepository } from './activity-repository';
  import {
    activityHallQuery,
    pageSizeOptions,
    readActivityQuery,
    writeActivityQuery
  } from './activity-query';
  import ActivityFilters from './ActivityFilters.svelte';
  import ActivityHallList from './ActivityHallList.svelte';
  import ActivityReportSummary from './report/ActivityReportSummary.svelte';
  import ActivityReportSignals from './report/ActivityReportSignals.svelte';
  import ActivityReportPatterns from './report/ActivityReportPatterns.svelte';
  import ActivityReportRecords from './report/ActivityReportRecords.svelte';

  let hall = $state<ActivityHall>();
  let report = $state<ActivityReport>();
  let loading = $state(true);
  let error = $state('');
  let query = $state(readActivityQuery(''));
  let search = $state('');
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let loadGeneration = 0;

  const viewerId = $derived(Number(router.route.params.viewerId || 0));

  async function load(refresh = false): Promise<void> {
    const request = ++loadGeneration;
    const requestedViewer = viewerId;
    loading = true;
    error = '';

    try {
      if (requestedViewer) {
        const result = await activityRepository.report(requestedViewer, refresh);
        if (request === loadGeneration) report = result;
        return;
      }

      const result = await activityRepository.hall(activityHallQuery(query), refresh);
      if (request === loadGeneration) hall = result;
    } catch (reason) {
      if (request !== loadGeneration) return;

      error = reason instanceof Error ? reason.message : 'Could not load activity reports.';
    } finally {
      if (request === loadGeneration) loading = false;
    }
  }

  function applyFilters(): void {
    clearTimeout(searchTimer);
    query.search = search.trim();
    query.page = 1;
    writeActivityQuery(query);
    void load();
  }

  function changeSearch(): void {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applyFilters, 300);
  }

  function clearFilters(): void {
    search = '';
    query = { ...readActivityQuery(''), pageSize: query.pageSize };
    applyFilters();
  }

  function changePage(): void {
    writeActivityQuery(query);
    window.scrollTo({ top: 0 });
    void load();
  }

  $effect(() => {
    viewerId;
    untrack(() => {
      query = readActivityQuery(location.search);
      search = query.search;
      void load();
    });

    return () => {
      loadGeneration++;
      clearTimeout(searchTimer);
    };
  });
</script>

<svelte:head>
  <title>{viewerId ? `Activity report ${viewerId}` : 'Activity Reports'} | uma.moe</title>
  <meta
    name="description"
    content="Reconstructed activity signals for accounts observed in top Uma Musume clubs."
  />
</svelte:head>

<AppPage
  routeId="activity"
  title={viewerId ? 'Activity report' : 'Top 100 Club Activity Reports'}
  width="wide"
  compactHeading
>
  {#snippet actions()}
    {#if viewerId}
      <Button
        href={`/activity${typeof window === 'undefined' ? '' : window.location.search}`}
        variant="secondary"
        size="sm"
        icon="back"
        ariaLabel="Back to activity reports"
      >
        All reports
      </Button>
    {:else}
      <div class="scope">
        Snapshot scores cannot prove botting.
        <InspectPopover
          label="How activity scores work"
          align="end"
          openOnHover
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p>
            Scores flag unusual activity in periodic snapshots of the top 100 clubs. Even a score of
            99/100 can reflect an outlier.
          </p>
          <p>
            Scores use a rolling 60-day window. Older records can remain for inactive accounts.
            Accounts with zero scores are included.
          </p>
          <p>
            Banned or deleted accounts and accounts inactive for at least 14 days are hidden by
            default. Select both filters to include accounts with both statuses.
          </p>
        </InspectPopover>
      </div>
    {/if}
  {/snippet}

  <div class="activity">
    {#if !viewerId}
      <ActivityFilters
        bind:search
        bind:query
        onsearch={changeSearch}
        onapply={applyFilters}
        onclear={clearFilters}
      >
        {#if hall && !loading && !error}
          <span>{hall.total.toLocaleString()} {hall.total === 1 ? 'account' : 'accounts'}</span>
          {#if hall.last_refreshed_at}
            <time datetime={hall.last_refreshed_at}>
              Updated {new Date(hall.last_refreshed_at).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit'
              })}
            </time>
          {/if}
        {/if}
      </ActivityFilters>
    {/if}

    {#if loading}
      <Spinner
        centered
        minHeight="180px"
        label={viewerId ? 'Loading activity report…' : 'Loading activity scores…'}
      />
    {:else if error}
      <section
        class="error-state"
        role="alert"
      >
        <Icon name="warning" />
        <p>{error}</p>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => load(true)}
        >
          Retry
        </Button>
      </section>
    {:else if viewerId}
      {#if report?.score}
        {@const score = report.score}
        <ActivityReportSummary {score} />
        <ActivityReportSignals {score} />
        <ActivityReportPatterns
          {report}
          {score}
        />
        <ActivityReportRecords
          {report}
          {score}
        />
      {:else}
        <EmptyState
          icon="activity"
          title="No activity report"
          description={`Viewer ${viewerId} is missing from the retained Top 100 club snapshots.`}
        />
      {/if}
    {:else if hall}
      {#if hall.entries.length}
        <ActivityHallList
          {hall}
          sortBy={query.sortBy}
        />
      {:else}
        <EmptyState
          icon="search"
          title="No matching reports"
          description="Try a different search, lower the thresholds or include inactive and banned accounts."
        />
      {/if}

      {#if hall.total > 0}
        {@const offset = hall.page * hall.limit}
        <footer class="pager">
          <div class="page-size">
            <span>Per page</span>
            <SelectField
              id="activity-page-size"
              label="Items per page"
              hideLabel
              options={pageSizeOptions}
              bind:value={query.pageSize}
              onchange={applyFilters}
            />
          </div>
          <span>
            {#if hall.entries.length}
              {(offset + 1).toLocaleString()}–{(offset + hall.entries.length).toLocaleString()} of {hall.total.toLocaleString()}
            {:else}
              {hall.total.toLocaleString()} results
            {/if}
          </span>
          <Pagination
            bind:page={query.page}
            pages={hall.total_pages}
            showPageNumbers={false}
            onchange={changePage}
          />
        </footer>
      {/if}
    {/if}
  </div>
</AppPage>

<style>
  @import './activity-page.css';
</style>
