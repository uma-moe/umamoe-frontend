<script lang="ts">
  import { trainerDisplayName } from '@/lib/profile/trainer-name';
  import { recordsAccess } from '@/services/auth/auth-state';
  import RankingsNavigation from './RankingsNavigation.svelte';
  import ContentAd from '@/layouts/ads/ContentAd.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { loadFactors } from '@/lib/game-data/factors/factors';
  import { loadSkills, skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import { virtualScroll, type VirtualRange } from '@/lib/virtual-scroll';
  import { onMount } from 'svelte';
  import AppPage from '@/layouts/AppPage.svelte';
  import PageHeading from '@/layouts/PageHeading.svelte';
  import Card from '@/components/cards/Card.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Button from '@/components/controls/Button.svelte';
  import LeaderboardRow from '@/components/data/LeaderboardRow.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import { communityRepository } from '@/pages/clubs/community-repository';
  import type { PagedResult, RankingTab, TrainerRanking } from '@/pages/clubs/community-types';
  import type { ProfileVeteran } from '@/pages/profile/profile-repository';
  import type { PlannerAffinity } from '@/lib/lineage/planner';
  import type RankedUmaDialog from './RankedUmaDialog.svelte';
  import { rankedUmaRepository } from './ranked-uma-repository';
  import RankingsFilters from './RankingsFilters.svelte';
  import RankingsPaginator from './RankingsPaginator.svelte';
  import { rankingQueryFromState, rankingYears, readRankingsRouteState } from './rankings-options';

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
  let umaSort = $state('rating');
  let cardId = $state<number>();
  let characters = $state.raw(new Map<number, CharacterData>());
  let charactersError = $state('');
  let skillCatalog = $state.raw(new Map<number, SkillData>());
  let openingViewerId = $state<number>();
  let failedUma = $state<TrainerRanking>();
  let openedUma = $state.raw<ProfileVeteran>();
  let openedUmaAffinity = $state.raw<PlannerAffinity>();
  let umaDialogOpen = $state(false);
  // Loaded with the first opened uma, since the dialog brings the simulator and lineage code.
  let UmaDialog = $state.raw<typeof RankedUmaDialog>();
  let page = $state(1);
  let pageSize = $state('100');

  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let requestId = 0;
  const years = rankingYears(today);

  async function loadCharacterData(): Promise<void> {
    charactersError = '';
    try {
      characters = await loadCharacters();
    } catch {
      charactersError = 'Character data could not be loaded.';
    }
  }

  async function loadSkillCatalog(): Promise<void> {
    if (!skillCatalog.size) skillCatalog = await loadSkills();
  }

  function rankedUma(id: number) {
    const character = characters.get(id);
    return {
      name: character?.name ?? `Outfit ${id}`,
      outfit: character?.subtitle,
      image: umaPortrait(id)
    };
  }

  /** Boards from before the workers priced skills come without effective SP, so it is priced here. */
  function statsOf(entry: TrainerRanking): TrainerRanking['stats'] {
    if (entry.cardId === undefined) return entry.stats;

    const effectiveSp =
      entry.effectiveSp ??
      (entry.skills && skillCatalog.size ? skillPointTotal(skillCatalog, entry.skills) : null);
    const [rating, ...umaStats] = entry.stats;
    return [
      ...(rating ? [rating] : []),
      {
        label: 'Effective SP',
        mobileLabel: 'SP',
        value: effectiveSp?.toLocaleString() ?? '-',
        emphasized: true
      },
      ...umaStats
    ];
  }

  async function openUma(entry: TrainerRanking): Promise<void> {
    if (entry.cardId === undefined) return;

    openingViewerId = entry.viewerId;
    failedUma = undefined;
    try {
      const [uma, , , training, dialog] = await Promise.all([
        rankedUmaRepository.load(entry.viewerId, entry.cardId),
        loadSkillCatalog(),
        loadFactors(),
        import('./ranked-uma-affinity'),
        import('./RankedUmaDialog.svelte')
      ]);
      const affinity = await training.loadTrainingAffinity(uma);

      // Another row or another tab may have been picked while this one loaded.
      if (openingViewerId !== entry.viewerId) return;
      UmaDialog = dialog.default;
      openedUma = uma;
      openedUmaAffinity = affinity;
      umaDialogOpen = true;
    } catch {
      if (openingViewerId === entry.viewerId) failedUma = entry;
    } finally {
      if (openingViewerId === entry.viewerId) openingViewerId = undefined;
    }
  }

  async function load(refresh = false): Promise<void> {
    if (tab === 'umas') {
      if (!characters.size) void loadCharacterData();
      // Rows show no effective SP without the catalog; opening an uma retries it.
      loadSkillCatalog().catch(() => undefined);
    }

    const request = ++requestId;
    loading = true;
    error = '';
    result = undefined;
    openingViewerId = undefined;
    failedUma = undefined;
    try {
      const loaded = await communityRepository.rankings(
        rankingQueryFromState({
          tab,
          page,
          pageSize,
          search: committedSearch,
          month,
          year,
          alltimeSort,
          gainsSort,
          umaSort,
          cardId
        }),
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
    umaSort = state.umaSort;
    cardId = state.cardId;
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
    } else {
      url.searchParams.delete('month');
      url.searchParams.delete('year');
    }

    if (tab === 'alltime') set('sortBy', alltimeSort, 'avg_month');
    else if (tab === 'gains') set('sortBy', gainsSort, 'gain_30d');
    else if (tab === 'umas') set('sortBy', umaSort, 'rating');
    else url.searchParams.delete('sortBy');

    set('uma', tab === 'umas' && cardId !== undefined ? String(cardId) : '', '');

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
  title="Trainer Rankings"
  heading={false}
  width="wide"
>
  <!-- Inside the page, so the top ad sits above the title instead of splitting it from the ranking. -->
  <div class="heading">
    <PageHeading
      id="rankings-title"
      title="Trainer Rankings"
      description={$recordsAccess
        ? undefined
        : 'Monthly, all-time, and recent fan rankings, plus uma ratings.'}
      compact={$recordsAccess}
      actions={$recordsAccess ? navigation : undefined}
    />
  </div>
  <div
    class="fan-board"
    class:gains={tab === 'gains'}
    class:umas={tab === 'umas'}
  >
    <div class="toolbar">
      <Tabs
        compact
        variant="pills"
        label="Ranking type"
        items={[
          { id: 'monthly', label: 'Monthly', icon: 'calendar' },
          { id: 'alltime', label: 'All-Time', icon: 'trophy' },
          { id: 'gains', label: 'Gains', icon: 'trending-up' },
          { id: 'umas', label: 'Uma Rating', icon: 'star' }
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
        bind:umaSort
        bind:cardId
        {characters}
        {charactersError}
        oncharactersretry={() => void loadCharacterData()}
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
        {@const headings = result.items[0] ? statsOf(result.items[0]) : []}
        {#if failedUma}
          <Banner
            title="Uma details unavailable"
            tone="danger"
          >
            <p>The uma of {failedUma.name} could not be loaded.</p>
            <Button
              variant="secondary"
              size="sm"
              onclick={() => failedUma && void openUma(failedUma)}
            >
              Retry
            </Button>
          </Banner>
        {/if}
        {#if sharedHeadings}
          <div
            class="columns table-heading"
            aria-hidden="true"
          >
            <span>Rank</span>
            <span>{tab === 'umas' ? 'Trainer' : 'Name'}</span>
            {#if tab === 'umas'}
              <span>Uma</span>
            {/if}
            <div class="labels">
              {#each headings as stat}
                <span
                  class:mobile-hidden={stat.mobileHidden}
                  class:emphasized={stat.emphasized}
                  class:rated={stat.rankScore !== undefined}
                >
                  {#if stat.mobileLabel}
                    <span class="full-label">{stat.label}</span>
                    <span class="mobile-label">{stat.mobileLabel}</span>
                  {:else}
                    {stat.label}
                  {/if}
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
                uma={entry.cardId ? rankedUma(entry.cardId) : undefined}
                stats={statsOf(entry)}
                onclick={entry.cardId && entry.hasUmaDetails
                  ? () => void openUma(entry)
                  : undefined}
                opening={openingViewerId === entry.viewerId}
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
{#if openedUma && UmaDialog}
  <UmaDialog
    uma={openedUma}
    {characters}
    {skillCatalog}
    affinity={openedUmaAffinity}
    bind:open={umaDialogOpen}
  />
{/if}

<style>
  @import './fan-rankings.css';
  /* The page already pads and spaces its sections. */
  .heading {
    --page-gutter-current: 0px;
    margin-block: calc(-1 * var(--space-3));
  }
  @import '@/components/data/table-heading.css';
</style>
