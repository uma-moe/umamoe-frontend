<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { titleArt, titleStar } from './title-art';
  import Card from '@/components/cards/Card.svelte';
  import CatalogOverview from './CatalogOverview.svelte';
  import { router } from '@/routes/router';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Icon from '@/components/Icon.svelte';
  import Pagination from '@/components/navigation/Pagination.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { characterIcon, raceBanner } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { ProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
  import { globalTreeLink } from '@/lib/game-assets/art-trees';
  import { recordDate, type Award } from '../records/records-data';
  import { loadPopulation } from '../records/population.svelte';
  import OwnerRate from '../records/OwnerRate.svelte';
  import RecordError from '../records/RecordError.svelte';
  import { missionTiming } from './missions';
  import {
    completionist,
    catalogProgress,
    type CompletionistWins,
    labels,
    loadEntries,
    type Entry,
    filterCatalog,
    type Kind,
    type MissionScope,
    type Progress
  } from './catalog';

  interface Props {
    kind: Kind;
    accountId?: string;
    catalog?: ProfileCatalog;
    records?: ReadonlyMap<number, Progress>;
    characters?: ReadonlyMap<number, CharacterData>;
    wins?: CompletionistWins;
  }
  let { accountId, kind, records, characters, catalog, wins }: Props = $props();
  const pageSize = 48;
  const linkedPage = Number(router.route.search.page);
  let width = $state(0);
  let catalogTop: HTMLDivElement;
  let listStart = $state<HTMLDivElement>();
  const unavailable = new SvelteSet<string>();
  const heroBase = '/art/ui/titles/heroes/base.webp';
  let trainee = $state(String(router.route.search.trainee ?? ''));
  let scope = $state<MissionScope>('all');
  let now = $state(Date.now());
  let status = $state(router.route.search.status === 'complete' ? 'complete' : '');
  let sort = $state('');
  let group = $state('');
  let query = $state(String(router.route.search.q ?? ''));
  let page = $state(Number.isSafeInteger(linkedPage) && linkedPage > 0 ? linkedPage : 1);
  let retry = $state(0);
  let selected = $state<{ item: Award; entry: Entry; earned: boolean }>();
  let winnerSearch = $state('');
  const mission = $derived(kind === 'mission');
  const label = $derived(labels[kind].toLowerCase());
  const placeholders = {
    mission: 'Search missions or rewards',
    trophy: 'Search races',
    title: 'Search titles or requirements'
  };
  const population = loadPopulation(() => ({ kind }));
  const request = $derived.by(() => {
    retry;
    return loadEntries(kind, records ?? new Map<number, Progress>(), catalog);
  });
  const names = $derived.by(() => {
    const map = new Map<number, string>();
    if (!characters) return map;

    for (const [id, chara] of characters) map.set(Math.floor(id / 100), chara.name);

    return map;
  });
  const targets = $derived(
    Array.from(names, ([id, label]) => ({
      label,
      value: String(id),
      image: characterIcon(id)
    })).sort((a, b) => {
      const first = wins?.byTrainee.get(Number(a.value)) ?? 0;
      const second = wins?.byTrainee.get(Number(b.value)) ?? 0;
      return second - first || a.label.localeCompare(b.label);
    })
  );
  const target = $derived(kind === 'trophy' && names.has(Number(trainee)) ? Number(trainee) : null);

  function bannerPath(path?: string) {
    if (!path?.startsWith('/art/ui/titles/') || unavailable.has(path)) return;
    if (path.startsWith('/art/ui/titles/heroes/') && unavailable.has(heroBase)) return;

    return path;
  }

  function setPage(next: number) {
    if (next === page) return;

    page = next;
    const url = new URL(location.href);
    if (next > 1) url.searchParams.set('page', String(next));
    else url.searchParams.delete('page');

    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }

  function changeGroup(value: string) {
    group = value;
    setPage(1);
  }

  function changePage(next: number) {
    setPage(next);
    listStart?.scrollIntoView({ block: 'start' });
  }

  function chooseTarget(id: string) {
    trainee = id;
    group = '';
    setPage(1);
    status = '';
    sort = '';
    query = '';

    if (selected) {
      selected = undefined;
      catalogTop.scrollIntoView({ block: 'start' });
    }
  }

  function completionTarget(title: string) {
    if (!title.endsWith(' Completionist')) return;
    return targets.find((row) => row.label + ' Completionist' === title);
  }

  function trophyLink(traineeId: string, filter: 'earned' | 'progress') {
    const path = '/profile/' + accountId + '/achievements?trainee=' + traineeId;

    return filter === 'earned' ? path + '&status=complete' : path;
  }

  function winnerName(id: number) {
    return names.get(id) ?? characters?.get(id)?.name ?? 'Uma #' + id;
  }

  function showAward(entry: Entry, award?: Award) {
    if (kind === 'mission') return;

    const item = award ?? { kind, id: entry.id, date: '', step: null, winners: [] };
    winnerSearch = '';
    selected = { item, entry, earned: award != null };
  }

  function changeScope(value: string) {
    if (value !== 'available' && value !== 'all') return;

    scope = value;
    group = '';
    setPage(1);
  }

  $effect(() => {
    if (!mission) return;

    let timer: ReturnType<typeof setTimeout>;
    function refreshAvailability() {
      const current = Date.now();
      now = current;
      timer = setTimeout(refreshAvailability, 60_000 - (current % 60_000));
    }

    refreshAvailability();
    return () => clearTimeout(timer);
  });
</script>

{#snippet titleBanner(path: string, name: string)}
  <span
    class="title-banner"
    title={name}
  >
    {#if path.startsWith('/art/ui/titles/heroes/')}
      <img
        src={globalTreeLink(heroBase)}
        alt=""
        loading="lazy"
        decoding="async"
        onerror={() => unavailable.add(heroBase)}
      />
    {/if}
    <img
      src={globalTreeLink(path)}
      alt={name}
      loading="lazy"
      decoding="async"
      onerror={() => unavailable.add(path)}
    />
  </span>
{/snippet}

{#snippet trophy(art: string | undefined, size: number)}
  {#if art && !unavailable.has(art)}
    <img
      src={globalTreeLink(art)}
      width={size}
      height={size}
      alt=""
      loading="lazy"
      decoding="async"
      onerror={() => unavailable.add(art)}
    />
  {:else}
    <Icon
      name="trophy"
      size={19}
    />
  {/if}
{/snippet}

<div
  class="catalog"
  bind:this={catalogTop}
  bind:clientWidth={width}
>
  <h2 class="sr-only">{accountId ? 'Collection catalog' : 'Global catalog'}</h2>
  {#await request}
    <Spinner
      centered
      label="Loading catalog"
    />
  {:then data}
    {@const tracking = target !== null}
    {@const tracked = target === null ? data : completionist(data, target)}
    {@const known = tracking ? Boolean(wins?.byTrainee.size) : data.progress.size > 0}
    {@const view = catalogProgress(tracked, scope, now, known)}
    {@const { completed, pending, entries } = view}
    {@const calendar = kind === 'trophy' && entries.some((entry) => entry.raceDates)}
    {@const activeGroup = view.options.some((o) => o.value === group) ? group : ''}
    {@const activeSort = sort || (tracking && calendar ? 'calendar' : 'id')}
    {@const activeStatus =
      (known && status) || (tracking && known && entries.length > completed ? 'incomplete' : 'all')}
    {@const shown = filterCatalog(view, {
      query,
      now,
      status: activeStatus,
      sort: activeSort,
      group: activeGroup,
      population: population.value,
      winnerName
    })}
    {@const pages = Math.max(1, Math.ceil(shown.length / pageSize))}
    {@const currentPage = Math.min(page, pages)}
    {@const pageEntries = shown.slice((currentPage - 1) * pageSize, currentPage * pageSize)}
    {@const trophyHeading = tracking ? 'Wins' : 'Winners'}
    {@const showProgress =
      known ||
      Boolean(
        accountId && kind === 'title' && entries.some((entry) => completionTarget(entry.name))
      )}
    {@const earnedLabel = mission ? 'Completed' : 'Earned'}
    {@const defaultSort = pending ? 'In progress first' : earnedLabel + ' first'}

    <CatalogOverview
      {kind}
      {scope}
      {known}
      {view}
      group={activeGroup}
      {target}
      {targets}
      {wins}
      {chooseTarget}
      {changeGroup}
      {changeScope}
    />
    <Card padding="sm">
      {#if !known && accountId}
        {#if tracking && data.progress.size}
          <p>These trophies have no recorded winning trainees. Showing all races.</p>
        {:else}
          <p>No {label} synced yet. Browsing the Global catalog.</p>
        {/if}
      {/if}

      <div
        class="controls"
        bind:this={listStart}
      >
        {#if known}
          <SegmentedControl
            compact
            label="Completion"
            value={activeStatus}
            onchange={(value) => {
              status = value;
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'All' },
              { value: 'complete', label: earnedLabel },
              ...(pending || status === 'started'
                ? [
                    {
                      value: 'started',
                      label: pending.toLocaleString('en-US') + ' in progress',
                      short: pending > 9 ? 'In progress' : undefined
                    }
                  ]
                : []),
              { value: 'incomplete', label: 'Missing' }
            ]}
          />
        {/if}
        <TextField
          id="collection-query"
          type="search"
          prefixIcon="search"
          label={'Search ' + label}
          hideLabel
          placeholder={width < 460 ? 'Search' : placeholders[kind]}
          bind:value={query}
          oninput={() => setPage(1)}
        />

        <SelectField
          id="catalog-sort"
          label="Sort by"
          hideLabel
          value={activeSort}
          options={[
            { value: 'id', label: known ? defaultSort : 'Catalog order' },
            { value: 'name', label: 'Name' },
            ...(mission ? [{ value: 'deadline', label: 'Ending soon' }] : []),
            ...(calendar ? [{ value: 'calendar', label: 'Race date' }] : []),
            ...(pending || sort === 'closest'
              ? [{ value: 'closest', label: 'Closest to goal' }]
              : []),
            ...(population.value.status === 'ready'
              ? [
                  { value: 'rare', label: 'Rarest first' },
                  { value: 'common', label: 'Most common' }
                ]
              : [])
          ]}
          onchange={(value) => {
            sort = value;
            setPage(1);
          }}
        />
      </div>
      <div class="summary">
        <span aria-live="polite">
          <strong>{shown.length.toLocaleString('en-US')}</strong>
          {shown.length === 1 ? 'result' : 'results'}
        </span>
        {#if population.value.status === 'ready'}
          <span>Across {population.value.trainers.toLocaleString('en-US')} synced trainers</span>
        {:else if population.value.status === 'loading'}
          <span>Loading rates...</span>
        {:else if population.value.status === 'small'}
          <span>Rates need 10 synced trainers</span>
        {:else}
          <span>
            Rates unavailable
            <Button
              variant="ghost"
              size="sm"
              onclick={population.retry}
            >
              Retry
            </Button>
          </span>
        {/if}
      </div>
      {#if shown.length}
        <div
          class="entry headings table-heading"
          class:titles={kind === 'title'}
          class:calendar
          class:mission
          class:known={showProgress}
        >
          <div class="columns">
            <span>{labels[kind]}</span>
            {#if !mission}
              <span class="detail-heading">{kind === 'trophy' ? 'Course' : 'Requirement'}</span>
            {/if}
          </div>
          {#if mission}
            <span class="reward-heading">Reward</span>
          {/if}
          {#if calendar}
            <span class="date-label">Race date</span>
          {/if}
          {#if showProgress}
            <span>{kind === 'trophy' ? trophyHeading : 'Progress'}</span>
          {/if}
          <span>{mission ? 'Finishers' : 'Owners'}</span>
        </div>
        {#each pageEntries as item (item.id)}
          {@const current = tracked.progress.get(item.id)}
          {@const award = data.progress.get(item.id)?.award}
          {@const banner = bannerPath(item.art)}
          {@const detail = item.window ? missionTiming(item.window, now) : item.detail}
          {@const goal = accountId && kind === 'title' ? completionTarget(item.name) : undefined}
          <div
            class="entry"
            class:titles={kind === 'title'}
            class:calendar
            class:mission
            class:known={showProgress}
          >
            <div class="identity">
              <div class="subject">
                {#if kind === 'title' && !banner}
                  <div class="award-art">
                    <Artwork
                      size="sm"
                      src={titleArt(item, names, catalog)}
                      fallbackSrc={titleStar}
                      alt={item.name}
                    />
                  </div>
                {/if}
                {#if kind === 'trophy'}
                  {@const statusText = current?.complete ? 'Earned' : 'No recorded win'}
                  <span
                    class="cup"
                    class:earned={!known || current?.complete}
                    title={known ? statusText : undefined}
                  >
                    {@render trophy(item.art, 32)}
                  </span>
                {/if}
                {#if item.banner}
                  <img
                    class="race"
                    src={raceBanner(item.banner)}
                    loading="lazy"
                    alt=""
                    onerror={(event) => event.currentTarget.setAttribute('hidden', '')}
                  />
                {/if}
                {#if kind !== 'mission'}
                  <button
                    type="button"
                    class="name"
                    class:has-banner={Boolean(banner)}
                    title={item.name}
                    aria-label={'Details for ' + item.name}
                    onclick={() => showAward(item, award)}
                  >
                    {#if banner}
                      {@render titleBanner(banner, item.name)}
                    {:else}
                      <span>{item.name}</span>
                    {/if}
                    <Icon
                      name="info"
                      size={12}
                    />
                  </button>
                {:else}
                  <strong>{item.name}</strong>
                {/if}
              </div>
              {#if detail || !activeGroup || kind === 'trophy' || goal}
                <div
                  class="detail"
                  title={item.detail || undefined}
                >
                  {#if kind === 'trophy'}
                    <span
                      class="grade"
                      data-grade={item.group}
                    >
                      {item.group}
                    </span>
                  {:else if !activeGroup}
                    <span class="category-name">{item.group}</span>
                  {/if}
                  {#if detail}
                    <span>{kind === 'trophy' ? detail.replace(/ m$/, '\u00a0m') : detail}</span>
                  {/if}
                  {#if goal && current?.complete}
                    <Button
                      size="sm"
                      variant="secondary"
                      ariaLabel={'View trophies for ' + goal.label}
                      href={trophyLink(goal.value, 'earned')}
                    >
                      View trophies
                    </Button>
                  {/if}
                </div>
              {/if}
            </div>
            {#if calendar}
              <span class="race-dates">{item.raceDates?.labels.join(' / ') ?? '-'}</span>
            {/if}
            {#if mission}
              <div class="reward">
                {#if item.reward}
                  {@const reward = item.reward}
                  {@const name = reward.name ?? 'Unknown reward'}
                  {@const rewardBanner = bannerPath(reward.icon)}
                  {#if rewardBanner}
                    {@render titleBanner(rewardBanner, name)}
                  {:else}
                    {@const icon = reward.icon?.startsWith('/art/ui/titles/')
                      ? undefined
                      : reward.icon}
                    {@const path = icon ?? reward.art}
                    {#if path}
                      <Artwork
                        src={globalTreeLink(path)}
                        fallbackSrc={icon && reward.art ? globalTreeLink(reward.art) : undefined}
                        size="sm"
                        alt=""
                      />
                    {/if}
                    <span>
                      {#if reward.quantity !== 1}
                        <strong>{reward.quantity.toLocaleString('en-US')}</strong>
                        {' '}
                      {/if}
                      {name}
                    </span>
                  {/if}
                {:else}
                  -
                {/if}
              </div>
            {/if}

            <div class="outcome">
              {#if showProgress}
                <div class="value">
                  {#if award?.kind === 'trophy' && award.winners.length}
                    <Button
                      size="sm"
                      variant="secondary"
                      ariaLabel={'Winning trainees for ' + item.name}
                      title={'See all winning trainees for ' + item.name}
                      onclick={() => showAward(item, award)}
                    >
                      <span class="portraits">
                        {#if tracking}
                          {#if current?.complete}
                            <b>Won</b>
                          {:else}
                            No win
                          {/if}
                        {:else}
                          {#each award.winners.slice(0, width > 740 ? 2 : 1) as id (id)}
                            <Artwork
                              src={characterIcon(id)}
                              alt={winnerName(id)}
                              size="xs"
                              shape="circle"
                            />
                          {/each}
                          <strong>
                            {award.winners.length}{#if width > 1100}{award.winners.length === 1
                                ? ' winner'
                                : ' winners'}{/if}
                          </strong>
                        {/if}
                        <Icon
                          name="arrow-right"
                          size={13}
                        />
                      </span>
                    </Button>
                  {:else if tracking}
                    {#if award}
                      <span title="Trophy earned, winning trainee unknown">Unknown</span>
                    {:else}
                      <span>No win</span>
                    {/if}
                  {:else if current?.complete}
                    <b>{mission ? 'Complete' : 'Earned'}</b>
                    {#if current.date}
                      <small>{recordDate(current.date)}</small>
                    {/if}
                  {:else if goal}
                    <Button
                      size="sm"
                      variant="ghost"
                      ariaLabel={'Track ' + goal.label + ' trophies'}
                      href={trophyLink(goal.value, 'progress')}
                    >
                      {#if wins && wins.byTrainee.size}
                        {wins.byTrainee.get(Number(goal.value)) ?? 0}/{wins.total} wins
                      {:else}
                        Track wins
                      {/if}
                    </Button>
                  {:else if current?.progress != null}
                    {current.progress}
                    {#if item.goal}
                      {' / ' + item.goal}
                      <progress
                        aria-label={item.name}
                        value={Math.min(current.progress, item.goal)}
                        max={item.goal}
                      ></progress>
                    {/if}
                  {:else if current}
                    In progress
                  {:else}
                    <span>{known ? 'Missing' : '-'}</span>
                  {/if}
                </div>
              {/if}
              {#if population.value.status === 'ready'}
                <span class="reach">
                  <Icon
                    name="users"
                    size={13}
                  />
                  <OwnerRate
                    population={population.value}
                    id={item.id}
                  />
                </span>
              {:else}
                <span>-</span>
              {/if}
            </div>
          </div>
        {/each}
        {#if pages > 1}
          <Pagination
            page={currentPage}
            {pages}
            total={shown.length}
            {pageSize}
            jump
            label={labels[kind] + ' pages'}
            onchange={changePage}
          />
        {/if}
      {:else}
        <div class="toolbar">
          <p>No matching {label}</p>
          <Button
            size="sm"
            variant="secondary"
            onclick={() => {
              query = '';
              group = '';
              status = 'all';
              setPage(1);
            }}
          >
            Reset filters
          </Button>
        </div>
      {/if}
    </Card>
  {:catch error}
    <RecordError
      {error}
      retry={() => retry++}
    />
  {/await}
</div>
{#if selected}
  {@const item = selected.item}
  <Dialog
    open
    title={selected.entry.name}
    compact
    placement="top"
    icon={item.kind === 'title' ? 'star' : 'trophy'}
    onclose={() => (selected = undefined)}
  >
    {#if population.value.status === 'ready'}<p>
        {(population.value.owners.get(item.id) ?? 0).toLocaleString('en-US')} of {population.value.trainers.toLocaleString(
          'en-US'
        )} synced trainers own this {item.kind}.
      </p>{/if}
    {#if records?.size && !selected.earned}<strong>Missing from synced awards</strong>{/if}
    {#if item.kind === 'title'}
      {@const goal = completionTarget(selected.entry.name)}
      {#if accountId && goal}<Button
          size="sm"
          variant="secondary"
          icon="trophy"
          href={trophyLink(goal.value, selected.earned ? 'earned' : 'progress')}
        >
          {selected.earned
            ? 'View trophies for ' + goal.label
            : 'Track ' + goal.label + ' trophies'}
        </Button>{/if}
      {@const banner = bannerPath(selected.entry.art)}
      <div class="stats">
        {#if banner}
          {@render titleBanner(banner, selected.entry.name)}
        {:else}
          <Artwork
            size="lg"
            src={titleArt(selected.entry, names, catalog)}
            fallbackSrc={titleStar}
            alt={selected.entry.name}
          />
        {/if}
        {#if item.date}<span>
            Earned <strong>{recordDate(item.date)}</strong>
          </span>{/if}
        {#if item.step}<span>
            Step <strong>{item.step}</strong>
          </span>{/if}
      </div>
      <p>{selected.entry.detail || 'No requirement recorded.'}</p>
    {:else}
      <div class="stats">
        {@render trophy(selected.entry.art, 48)}
        <span
          class="grade"
          data-grade={selected.entry.group}
        >
          {selected.entry.group}
        </span>
        {#if selected.entry.banner}<img
            src={raceBanner(selected.entry.banner)}
            alt=""
            width="80"
          />{/if}
        <strong>{selected.entry.detail}</strong>
      </div>
      {#if selected.entry.raceDates}
        <p>{selected.entry.raceDates.labels.join(' / ')}</p>
      {/if}
      {#if target && records?.size}
        <p>
          {item.winners.includes(target)
            ? 'Win recorded with '
            : 'No recorded win with '}{winnerName(target)}.
        </p>
      {/if}
      {#if item.winners.length}
        {@const search = winnerSearch.trim().toLowerCase()}
        {@const winners = item.winners.filter((id) =>
          winnerName(id).toLowerCase().includes(search)
        )}
        <div class="winning-title">
          <h2>
            Winning trainees <span>{item.winners.length}</span>
          </h2>
          {#if item.winners.length > 8}
            <TextField
              id="winner-search"
              label="Find a winning trainee"
              placeholder="Find a trainee"
              hideLabel
              prefixIcon="search"
              type="search"
              bind:value={winnerSearch}
            />
          {/if}
        </div>
        <div class="list winners">
          {#each winners as id (id)}
            {@const name = winnerName(id)}
            <div class="line">
              <Button
                variant="ghost"
                size="sm"
                disabled={!names.has(id)}
                ariaLabel={'Track ' + name + ' trophies'}
                title={'Track ' + name + ' trophies'}
                onclick={() => chooseTarget(String(id))}
              >
                <Artwork
                  src={characterIcon(id)}
                  size="sm"
                  shape="circle"
                  alt=""
                />
                <span>{name}</span>
                {#if names.has(id)}
                  <Icon
                    name="arrow-right"
                    size={14}
                  />
                {/if}
              </Button>
            </div>
          {:else}
            <p>No winning trainee matches this search.</p>
          {/each}
        </div>
      {:else if selected.earned}
        <p>No winning trainees recorded.</p>
      {/if}
    {/if}
  </Dialog>
{/if}

<style>
  @import '../records/record-list.css';
  @import '../records/record-stats.css';
  @import './award-catalog.css';
  @import '@/components/data/table-heading.css';
</style>
