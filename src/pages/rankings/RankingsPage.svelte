<script lang="ts">
  import { trainerDisplayName } from '@/lib/profile/trainer-name';
  import { recordsAccess } from '@/services/auth/auth-state';
  import RankingsNavigation from './RankingsNavigation.svelte';
  import ContentAd from '@/layouts/ads/ContentAd.svelte';
  import { virtualScroll, type VirtualRange } from '@/lib/virtual-scroll';
  import { onMount } from 'svelte';
  import AppPage from '@/layouts/AppPage.svelte';
  import Card from '@/components/cards/Card.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Button from '@/components/controls/Button.svelte';
  import LeaderboardRow from '@/components/data/LeaderboardRow.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import { communityRepository } from '@/pages/clubs/community-repository';
  import type { PagedResult, RankingTab, TrainerRanking } from '@/pages/clubs/community-types';
  import RankingsFilters from './RankingsFilters.svelte';
  import RankingsPaginator from './RankingsPaginator.svelte';
  import { rankingYears, readRankingsRouteState } from './rankings-options';

  const today = new Date();

  let tab = $state<RankingTab>('monthly');
  let result = $state<PagedResult<TrainerRanking>>();
  let virtualRange = $state<VirtualRange>({ start: 0, end: 0 });
  let loading = $state(true);
  let error = $state('');
  let search = $state('');
  let committedSearch = $state('');
  let month = $state(String(today.getMonth() + 1));
  let year = $state(String(today.getFullYear()));
  let alltimeSort = $state('avg_month');
  let gainsSort = $state('gain_30d');
  let page = $state(1);
  let pageSize = $state('100');

  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let requestId = 0;
  const years = rankingYears(today);

  async function load(refresh = false): Promise<void> {
    const request = ++requestId;
    loading = true;
    error = '';
    result = undefined;
    try {
      const loaded = await communityRepository.rankings(
        {
          tab,
          page: page - 1,
          pageSize: Number(pageSize),
          query: committedSearch || undefined,
          month: Number(month),
          year: Number(year),
          sortBy: tab === 'alltime' ? alltimeSort : tab === 'gains' ? gainsSort : undefined
        },
        refresh
      );

      if (request === requestId) result = loaded;
    } catch (reason) {
      if (request === requestId)
        error = reason instanceof Error ? reason.message : 'The rankings could not be loaded.';
    } finally {
      if (request === requestId) loading = false;
    }
  }

  function readQuery(): void {
    if (searchTimer) clearTimeout(searchTimer);
    const state = readRankingsRouteState(location.search, today);
    tab = state.tab;
    page = state.page;
    pageSize = state.pageSize;
    search = state.search;
    committedSearch = state.search;
    month = state.month;
    year = state.year;
    alltimeSort = state.alltimeSort;
    gainsSort = state.gainsSort;
  }

  function writeQuery(push = true): void {
    const url = new URL(location.href);
    const set = (key: string, value: string, defaultValue: string) =>
      value === defaultValue ? url.searchParams.delete(key) : url.searchParams.set(key, value);

    set('tab', tab, 'monthly');
    set('page', String(page - 1), '0');
    set('pageSize', pageSize, '100');
    set('query', committedSearch, '');
    if (tab === 'monthly') {
      set('month', month, String(today.getMonth() + 1));
      set('year', year, String(today.getFullYear()));
      url.searchParams.delete('sortBy');
    } else {
      url.searchParams.delete('month');
      url.searchParams.delete('year');
      set(
        'sortBy',
        tab === 'alltime' ? alltimeSort : gainsSort,
        tab === 'alltime' ? 'avg_month' : 'gain_30d'
      );
    }

    const target = `${url.pathname}${url.search}`;
    if (push) history.pushState(history.state, '', target);
    else history.replaceState(history.state, '', target);
  }

  function selectTab(value: string): void {
    tab = value as RankingTab;
    page = 1;
    writeQuery();
    void load();
  }

  function changeFilter(): void {
    page = 1;
    writeQuery();
    void load();
  }

  function clearSearch(): void {
    if (searchTimer) clearTimeout(searchTimer);
    search = '';
    committedSearch = '';
    page = 1;
    writeQuery();
    void load();
  }

  function changeSearch(): void {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      committedSearch = search.trim();
      page = 1;
      writeQuery();
      void load();
    }, 300);
  }

  function onHistory(): void {
    readQuery();
    void load();
  }

  onMount(() => {
    readQuery();
    void load();
    addEventListener('popstate', onHistory);
    return () => {
      if (searchTimer) clearTimeout(searchTimer);
      removeEventListener('popstate', onHistory);
    };
  });
</script>

<svelte:head>
  <title>Trainer Rankings / uma.moe</title>
  <meta
    name="description"
    content="Global Uma Musume trainer fan rankings, recent gains, and all-time performance."
  />
</svelte:head>
{#snippet navigation()}
  <RankingsNavigation current="fans" />
{/snippet}
<AppPage
  routeId="rankings"
  actions={$recordsAccess ? navigation : undefined}
  title="Trainer Rankings"
  description={$recordsAccess
    ? undefined
    : 'Global trainer fan rankings monthly, all-time, and recent gains.'}
  compactHeading={$recordsAccess}
  width="wide"
>
  <div
    class="fan-board"
    class:gains={tab === 'gains'}
  >
    <div class="toolbar">
      <Tabs
        compact
        variant="pills"
        label="Ranking period"
        items={[
          { id: 'monthly', label: 'Monthly', icon: 'calendar' },
          { id: 'alltime', label: 'All-Time', icon: 'trophy' },
          { id: 'gains', label: 'Gains', icon: 'trending-up' }
        ]}
        value={tab}
        onchange={selectTab}
      />
      <RankingsFilters
        {tab}
        bind:search
        bind:month
        bind:year
        bind:alltimeSort
        bind:gainsSort
        {years}
        onsearch={changeSearch}
        onfilterchange={changeFilter}
        onclear={clearSearch}
      />
    </div>
    <Card padding="sm">
      {#if loading}
        <Spinner
          centered
          minHeight="220px"
          label="Loading rankings…"
        />
      {:else if error}
        <Banner
          title="Ranking data unavailable"
          tone="danger"
        >
          <p>{error}</p>
          <Button
            variant="secondary"
            size="sm"
            onclick={() => void load(true)}
          >
            Retry
          </Button>
        </Banner>
      {:else if !result?.items.length}
        <EmptyState
          icon="search"
          title="No rankings found."
        >
          {#snippet actions()}
            {#if committedSearch}
              <Button
                size="sm"
                variant="secondary"
                onclick={clearSearch}
              >
                Clear search
              </Button>
            {/if}
          {/snippet}
        </EmptyState>
      {:else}
        {@const sharedHeadings = result.items.length > 1}
        {#if sharedHeadings}
          <div
            class="columns table-heading"
            aria-hidden="true"
          >
            <span>Rank</span>
            <span>Name</span>
            <div class="labels">
              {#each result.items[0]?.stats ?? [] as stat}
                <span
                  class:mobile-hidden={stat.mobileHidden}
                  class:emphasized={stat.emphasized}
                >
                  {stat.label}
                </span>
              {/each}
            </div>
          </div>
        {/if}
        <section
          use:virtualScroll={{
            items: result.items,
            searchText: (entry) =>
              [
                entry.name,
                entry.viewerId,
                entry.circleName,
                ...entry.stats.map((stat) => stat.value)
              ].join(' '),
            key: (entry) => entry.viewerId,
            estimate: 46,
            onrange: (range) => (virtualRange = range)
          }}
          class="leaderboard"
          aria-label="Trainer ranking results"
        >
          {#each result.items.slice(virtualRange.start, virtualRange.end) as entry, localIndex (entry.viewerId)}
            {@const index = virtualRange.start + localIndex}
            <div data-virtual-index={index}>
              <LeaderboardRow
                {sharedHeadings}
                rank={entry.rank}
                name={trainerDisplayName(entry.name, entry.viewerId)}
                group={entry.circleId ? entry.circleName || 'Club' : undefined}
                groupHref={entry.circleId ? `/circles/${entry.circleId}` : undefined}
                stats={entry.stats}
              />
              {#if index % 20 === 19 && index < result.items.length - 1 && index < 60}
                <ContentAd
                  routeId="rankings"
                  index={1 + Math.floor(index / 20)}
                />
              {/if}
            </div>
          {/each}
        </section>
      {/if}
      <div class="footer">
        <RankingsPaginator
          {page}
          bind:pageSize
          {result}
          onpage={(value) => {
            page = value;
            writeQuery();
            void load();
          }}
          onpagesizechange={changeFilter}
        />
      </div>
    </Card>
  </div>
</AppPage>

<style>
  @import './fan-rankings.css';
  @import '@/components/data/table-heading.css';
</style>
