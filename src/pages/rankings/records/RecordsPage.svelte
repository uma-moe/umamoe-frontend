<script lang="ts">
  import AppPage from '@/layouts/AppPage.svelte';
  import AwardCatalog from '@/pages/profile/awards/AwardCatalog.svelte';
  import { router } from '@/routes/router';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { loadCharacters } from '@/lib/game-data/characters';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { scenarios, scenarioLabel } from '@/lib/game-data/scenarios';
  import { sharedRunPath } from '@/pages/training/run-links';
  import { rankingLinks } from '@/routes/ranking-links';
  import { pageSize, fetchStandings } from './record-boards';

  const runs = $derived(router.route.pathname === '/rankings/runs');
  const title = $derived(runs ? 'Run rankings' : 'Achievement rankings');
  const browsing = $derived(!runs && router.route.search.view === 'catalog');
  const scenarioOptions = [
    { label: 'All scenarios', value: '' },
    ...scenarios.map((item) => ({ label: item.label, value: String(item.id), image: item.image }))
  ];
  const awardOptions = [
    { value: 'awards', label: 'All awards' },
    { value: 'titles', label: 'Titles' },
    { value: 'trophies', label: 'Trophies' }
  ];
  let category = $state('awards');
  let region = $state(router.route.search.region === 'jp' ? 'jp' : 'global');
  let mode = $state(router.route.search.mode === 'independent' ? 'independent' : 'manual');
  let scenario = $state(
    Number(router.route.search.scenario) > 0 ? String(Number(router.route.search.scenario)) : ''
  );
  let card = $state(
    Number(router.route.search.card) > 0 ? String(Number(router.route.search.card)) : ''
  );
  let offset = $state(0);
  let attempt = $state(0);
  const characters = $derived.by(() => {
    attempt;
    return runs ? loadCharacters() : null;
  });
  const result = $derived.by(() => {
    attempt;
    const filters = runs
      ? {
          board: 'runs',
          region,
          scenario: scenario || undefined,
          card: card || undefined,
          independent: mode === 'independent'
        }
      : { board: category };
    return Promise.all([fetchStandings({ ...filters, offset }), characters]);
  });

  function resetPage() {
    offset = 0;
  }

  $effect(() => {
    runs;
    resetPage();
  });
</script>

<svelte:head><title>{title} / uma.moe</title></svelte:head>
<AppPage
  routeId="rankings"
  title={browsing ? 'Collection catalog' : 'Trainer Rankings'}
  width="wide"
  description={browsing
    ? 'Global titles, trophies and missions across synced trainers.'
    : runs
      ? 'Best completed public run per trainer. Ties share a rank.'
      : 'Ranked by distinct titles and trophies earned. Ties share a rank.'}
>
  <Tabs
    label="Rankings"
    items={rankingLinks}
    value={runs ? 'runs' : 'awards'}
  />
  {#if browsing}<AwardCatalog />{:else}
    <div class="filters">
      {#if runs}
        <SegmentedControl
          label="Region"
          compact
          options={[
            { value: 'global', label: 'Global' },
            { value: 'jp', label: 'JP' }
          ]}
          bind:value={region}
          onchange={() => {
            card = '';
            resetPage();
          }}
        />
        <SegmentedControl
          label="Training mode"
          compact
          options={[
            { value: 'manual', label: 'Manual' },
            { value: 'independent', label: 'Independent' }
          ]}
          bind:value={mode}
          onchange={resetPage}
        />
        <div class="filter">
          <SelectField
            id="scenario-ranking"
            label="Scenario"
            hideLabel
            options={scenarioOptions}
            bind:value={scenario}
            onchange={resetPage}
          />
        </div>
        {#await characters then catalog}
          {#if catalog}
            {@const entries = [...catalog]
              .filter(([, entry]) => region === 'jp' || entry.isReleased_en)
              .sort(([, a], [, b]) => a.name.localeCompare(b.name))}
            <div class="filter">
              <SelectField
                id="trainee-ranking"
                label="Trainee"
                hideLabel
                options={[
                  { label: 'All trainees', value: '' },
                  ...entries.map(([id, item]) => ({
                    label: item.name,
                    value: String(id),
                    description: item.subtitle,
                    image: umaPortrait(id)
                  }))
                ]}
                bind:value={card}
                onchange={resetPage}
              />
            </div>
          {/if}
        {:catch}
          <span>Trainees unavailable</span>
        {/await}
        <Button
          variant="ghost"
          size="sm"
          href="/training?view=statistics"
        >
          Global analytics
        </Button>
      {:else}
        <SegmentedControl
          compact
          label="Rank by"
          options={awardOptions}
          bind:value={category}
          onchange={resetPage}
        />
      {/if}
    </div>
    {#await result}
      <Spinner
        centered
        label="Loading rankings"
      />
    {:then [rows, catalog]}
      {@const total = rows[0]?.total ?? 0}
      {#if !rows.length}
        <EmptyState
          icon="trophy"
          title="No ranked trainers"
          description={runs
            ? 'No completed public runs match these filters.'
            : 'No visible awards have synced yet.'}
        >
          {#snippet actions()}
            {#if offset > 0}<Button
                size="sm"
                onclick={resetPage}
              >
                First page
              </Button>{/if}
          {/snippet}
        </EmptyState>
      {:else}
        <div class="summary">
          <strong>{total.toLocaleString('en-US')} {total === 1 ? 'trainer' : 'trainers'}</strong>
          <span>Only verified profiles show names.</span>
          <a href="/settings">Link your trainer</a>
          {#if runs}
            <Button
              href="/training"
              size="sm"
              variant="secondary"
              icon="chart"
            >
              Compare logs
            </Button>
          {/if}
        </div>
        <div
          class="standings"
          class:runs
          role="table"
          aria-label={title}
        >
          <div
            class="head row"
            role="row"
          >
            <span role="columnheader">Rank</span>
            <span role="columnheader">{runs ? 'Trainee / Trainer' : 'Trainer'}</span>
            {#if runs}
              <span
                class="scenario"
                role="columnheader"
              >
                Scenario
              </span>
              <span role="columnheader">Rating</span>
              <span role="columnheader">Details</span>
            {:else}
              <span
                role="columnheader"
                class:primary={category === 'titles'}
              >
                Titles
              </span>
              <span
                role="columnheader"
                class:primary={category === 'trophies'}
              >
                Trophies
              </span>
              <span
                role="columnheader"
                class:primary={category === 'awards'}
              >
                Total
              </span>
            {/if}
          </div>
          {#each rows as row}
            {@const name = row.name ?? 'Anonymous'}
            {@const path = row.account ? '/profile/' + row.account : null}
            <div
              class="row"
              role="row"
            >
              <span
                role="cell"
                class="rank"
              >
                #{row.rank}
              </span>
              <div
                class="identity"
                role="cell"
              >
                {#if runs}
                  {@const trainee = row.card ? catalog?.get(row.card) : null}
                  <Artwork
                    src={row.card ? umaPortrait(row.card) : undefined}
                    alt=""
                    shape="circle"
                    size="sm"
                  />
                  <div class="trainee">
                    <strong>{trainee?.name ?? 'Unknown trainee'}</strong>
                    {#if path}<a href={path}>{name}</a>{:else}<span>{name}</span>{/if}
                    <small>{row.scenario ? scenarioLabel(row.scenario) : '-'}</small>
                  </div>
                {:else if path}
                  <a href={path + (category === 'titles' ? '/titles' : '/achievements')}>{name}</a>
                {:else}
                  <span>{name}</span>
                {/if}
              </div>
              {#if runs}
                <span
                  class="scenario"
                  role="cell"
                >
                  {row.scenario ? scenarioLabel(row.scenario) : '-'}
                </span>
                <span
                  class="rating"
                  role="cell"
                >
                  <RankBadge
                    size="sm"
                    score={row.score}
                  />{row.score.toLocaleString('en-US')}
                </span>
                <span role="cell">
                  {#if row.share}
                    <Button
                      size="sm"
                      variant="secondary"
                      href={sharedRunPath(row.share)}
                    >
                      {row.fullLog ? 'Run' : 'Summary'}
                    </Button>
                  {:else}
                    -
                  {/if}
                </span>
              {:else}
                <span
                  role="cell"
                  class:primary={category === 'titles'}
                >
                  {row.titles ?? '-'}
                </span>
                <span
                  role="cell"
                  class:primary={category === 'trophies'}
                >
                  {row.trophies ?? '-'}
                </span>
                <span
                  role="cell"
                  class:primary={category === 'awards'}
                >
                  {(row.titles ?? 0) + (row.trophies ?? 0)}
                </span>
              {/if}
            </div>
          {/each}
        </div>
        {#if total > pageSize}
          <div class="pager">
            <Button
              size="sm"
              variant="secondary"
              disabled={!offset}
              onclick={() => (offset -= pageSize)}
            >
              Previous
            </Button>
            <span>{offset + 1} - {offset + rows.length} of {total}</span>
            <Button
              size="sm"
              variant="secondary"
              disabled={offset + rows.length >= total}
              onclick={() => (offset += pageSize)}
            >
              Next
            </Button>
          </div>
        {/if}
      {/if}
    {:catch}
      <EmptyState
        icon="warning"
        title="Rankings unavailable"
        description="Could not load the leaderboard."
      >
        {#snippet actions()}<Button
            size="sm"
            onclick={() => attempt++}
          >
            Retry
          </Button>{/snippet}
      </EmptyState>
    {/await}
  {/if}
</AppPage>

<style>
  @import './record-boards.css';
</style>
