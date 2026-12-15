<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { titleArt, titleStar } from './title-art';
  import Combobox from '@/components/controls/Combobox.svelte';
  import { router } from '@/routes/router';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Icon from '@/components/Icon.svelte';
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
    completionRate,
    labels,
    loadEntries,
    type Entry,
    filterCatalog,
    type Kind,
    type MissionScope,
    type Progress
  } from './catalog';

  interface Props {
    kind?: Kind;
    accountId?: string;
    catalog?: ProfileCatalog;
    records?: ReadonlyMap<number, Progress>;
    characters?: ReadonlyMap<number, CharacterData>;
  }
  let { accountId, kind: section, records, characters, catalog }: Props = $props();
  const unavailable = new SvelteSet<string>();
  const heroBase = '/art/ui/titles/heroes/base.webp';
  let trainee = $state(String(router.route.search.trainee ?? ''));
  let category = $state<Kind>('title');
  let scope = $state<MissionScope>('all');
  let now = $state(Date.now());
  let status = $state(router.route.search.trainee ? 'incomplete' : 'all');
  let sort = $state('id');
  let group = $state('');
  let query = $state('');
  let limit = $state(48);
  let retry = $state(0);
  let selected = $state<{ item: Award; entry: Entry; earned: boolean }>();
  const kind = $derived(section ?? category);
  const mission = $derived(kind === 'mission');
  const label = $derived(labels[kind].toLowerCase());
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
    })).sort((a, b) => a.label.localeCompare(b.label))
  );
  const target = $derived(kind === 'trophy' && names.has(Number(trainee)) ? Number(trainee) : null);

  function bannerPath(path?: string) {
    if (!path?.startsWith('/art/ui/titles/') || unavailable.has(path)) return;
    if (path.startsWith('/art/ui/titles/heroes/') && unavailable.has(heroBase)) return;

    return path;
  }

  function chooseTarget(id: string) {
    trainee = id;
    group = '';
    limit = 48;
    status = id ? 'incomplete' : 'all';
    query = '';
    selected = undefined;
  }

  function completionTarget(title: string) {
    if (!title.endsWith(' Completionist')) return;
    return targets.find((row) => row.label + ' Completionist' === title);
  }

  function winnerName(id: number) {
    return names.get(id) ?? characters?.get(id)?.name ?? 'Uma #' + id;
  }
  function showAward(entry: Entry, award?: Award) {
    if (kind === 'mission') return;

    const item = award ?? { kind, id: entry.id, date: '', step: null, winners: [] };
    selected = { item, entry, earned: award != null };
  }

  function change(value: string) {
    if (value !== 'mission' && value !== 'title' && value !== 'trophy') return;

    trainee = '';
    category = value;
    scope = 'all';
    status = 'all';
    sort = 'id';
    query = '';
    group = '';
    limit = 48;
  }

  function changeScope(value: string) {
    if (value !== 'available' && value !== 'all') return;

    scope = value;
    group = '';
    limit = 48;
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

<div class="catalog">
  {#if !section}
    <div class="toolbar">
      <SegmentedControl
        compact
        label="Collection catalog"
        value={kind}
        onchange={change}
        options={[
          { value: 'title', label: 'Titles' },
          { value: 'trophy', label: 'Trophies' },
          { value: 'mission', label: 'Missions' }
        ]}
      />
      <Button
        size="sm"
        variant="ghost"
        href="/rankings/achievements"
      >
        Rankings
      </Button>
    </div>
  {/if}
  {#await request}
    <Spinner
      centered
      label="Loading catalog"
    />
  {:then data}
    {@const known = data.progress.size > 0}
    {@const tracked = target === null ? data : completionist(data, target)}
    {@const view = catalogProgress(tracked, scope, now, known)}
    {@const { completed, pending, entries } = view}
    {@const activeGroup = view.options.some((o) => o.value === group) ? group : ''}
    {@const shown = filterCatalog(view, {
      query,
      status,
      sort,
      group: activeGroup,
      population: population.value,
      winnerName
    })}
    {@const defaultSort = pending ? 'In progress first' : 'Synced first'}
    {#if section && kind === 'trophy' && targets.length}
      <div class="tracker">
        <div>
          <strong>
            <Icon
              name="trophy"
              size={16}
            />
            {target ? winnerName(target) + ' Completionist' : 'Completionist'}
          </strong>
          <small>
            {#if target}{entries.length - completed} G1 to G3 trophies left. Only recorded wins with {winnerName(
                target
              )} count.{:else}Pick a trainee to find their missing G1 to G3 wins.{/if}
          </small>
        </div>
        <Combobox
          id="trophy-trainee"
          label="Completionist trainee"
          hideLabel
          placeholder="Find a trainee"
          options={targets}
          value={trainee}
          onchange={chooseTarget}
          emptyValue=""
          clearLabel="All trainees"
        />
      </div>
    {/if}
    {#if mission || known}
      <div class="toolbar">
        {#if mission}
          <SegmentedControl
            compact
            label="Mission availability"
            value={scope}
            onchange={changeScope}
            options={[
              { value: 'all', label: 'All missions' },
              { value: 'available', label: 'Available now' }
            ]}
          />
        {/if}
        {#if known}
          <div
            class="completion"
            aria-live="polite"
          >
            <strong>
              {completed.toLocaleString('en-US')} / {entries.length.toLocaleString('en-US')}
              {label}
            </strong>
            <progress
              aria-label="Catalog progress"
              value={completed}
              max={entries.length || 1}
            ></progress>
            {completionRate(completed, entries.length)}
          </div>
          <SegmentedControl
            compact
            label="Completion"
            value={status}
            onchange={(value) => {
              status = value;
              limit = 48;
            }}
            options={[
              { value: 'all', label: 'All' },
              { value: 'complete', label: mission ? 'Completed' : 'Earned' },
              ...(pending || status === 'started'
                ? [{ value: 'started', label: pending.toLocaleString('en-US') + ' in progress' }]
                : []),
              { value: 'incomplete', label: 'Missing' }
            ]}
          />
        {/if}
      </div>
    {/if}
    {#if !known && section}
      <p>No {label} synced yet. Browsing the Global catalog.</p>
    {/if}
    <div
      class="categories"
      role="group"
      aria-label="Category"
    >
      {#each view.options as option (option.value)}
        <button
          type="button"
          aria-pressed={option.value === activeGroup}
          onclick={() => {
            group = option.value;
            limit = 48;
          }}
        >
          <strong
            class:grade={kind === 'trophy' && !!option.value}
            data-grade={option.value}
          >
            {option.label}
          </strong>
          <span>{option.description}</span>
        </button>
      {/each}
    </div>
    <div class="controls">
      <TextField
        id="collection-query"
        type="search"
        prefixIcon="search"
        label={'Search ' + label}
        hideLabel
        placeholder={mission
          ? 'Search missions or rewards'
          : kind === 'trophy'
            ? 'Search races, courses or trainees'
            : 'Search titles or requirements'}
        bind:value={query}
        oninput={() => (limit = 48)}
      />
      <div class="category-select">
        <SelectField
          id="catalog-group"
          label="Category"
          hideLabel
          options={view.options}
          value={activeGroup}
          onchange={(value) => {
            group = value;
            limit = 48;
          }}
        />
      </div>
      <SelectField
        id="catalog-sort"
        label="Sort by"
        hideLabel
        bind:value={sort}
        options={[
          { value: 'id', label: known ? defaultSort : 'Catalog order' },
          { value: 'name', label: 'Name' },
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
        onchange={() => (limit = 48)}
      />
    </div>
    <div class="toolbar">
      <span>{shown.length.toLocaleString('en-US')} results</span>
      {#if population.value.status === 'ready'}<span>
          Across {population.value.trainers.toLocaleString('en-US')} synced trainers
        </span>
      {:else if population.value.status === 'loading'}<span>Loading rates...</span>
      {:else if population.value.status === 'small'}<span>Rates need 10 synced trainers</span>
      {:else}<span>
          Rates unavailable <Button
            variant="ghost"
            size="sm"
            onclick={population.retry}
          >
            Retry
          </Button>
        </span>{/if}
    </div>
    {#if shown.length}
      <div
        class="entry headings"
        class:mission
        class:known
      >
        <span>
          {labels[kind]}{#if mission}
            / Reward{/if}
        </span>

        {#if known}<span>Progress</span>{/if}
        <span>{mission ? 'Finishers' : 'Owners'}</span>
      </div>
      {#each shown.slice(0, limit) as item (item.id)}
        {@const current = tracked.progress.get(item.id)}
        {@const award = data.progress.get(item.id)?.award}
        {@const banner = bannerPath(item.art)}
        {@const detail = item.window ? missionTiming(item.window, now) : item.detail}
        <div
          class="entry"
          class:mission
          class:known
        >
          <div class="identity">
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
            {#if item.banner}<img
                class="race"
                src={raceBanner(item.banner)}
                loading="lazy"
                alt=""
                onerror={(event) => event.currentTarget.setAttribute('hidden', '')}
              />{/if}
            <div class:with-banner={Boolean(banner)}>
              {#if kind !== 'mission'}
                <button
                  type="button"
                  class="name"
                  aria-label={'Details for ' + item.name}
                  onclick={() => showAward(item, award)}
                >
                  {#if banner}
                    {@render titleBanner(banner, item.name)}
                  {:else}
                    {item.name}
                  {/if}
                  <Icon
                    name="info"
                    size={12}
                  />
                </button>
              {:else}<strong>{item.name}</strong>{/if}
              {#if detail || !activeGroup}
                <small title={item.window && item.detail ? item.detail : undefined}>
                  {#if kind === 'trophy'}<span
                      class="grade"
                      data-grade={item.group}
                    >
                      {item.group}
                    </span>{:else if !activeGroup}<span class="category-name">
                      {item.group}
                    </span>{/if}
                  {detail}
                </small>
              {/if}
            </div>
          </div>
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

          {#if known}
            <div class="value">
              {#if current?.complete}
                {#if award?.winners.length}
                  <button
                    class="portraits"
                    aria-label={'Winning trainees for ' + item.name}
                    onclick={() => showAward(item, award)}
                  >
                    {#each award.winners.slice(0, 2) as id (id)}<Artwork
                        src={characterIcon(id)}
                        alt={winnerName(id)}
                        size="xs"
                        shape="circle"
                      />{/each}
                    {#if award.winners.length > 2}+{award.winners.length - 2}{/if}
                  </button>
                {:else}<b>{mission ? 'Complete' : 'Earned'}</b>
                  {#if current.date}<small>{recordDate(current.date)}</small>{/if}
                {/if}
              {:else if current?.progress != null}
                {current.progress}{#if item.goal}{' / ' + item.goal}
                  <progress
                    aria-label={item.name}
                    value={Math.min(current.progress, item.goal)}
                    max={item.goal}
                  ></progress>{/if}
              {:else if current}In progress{:else}<span>Missing</span>{/if}
            </div>
          {/if}
          {#if population.value.status === 'ready'}<OwnerRate
              population={population.value}
              id={item.id}
            />{:else}<span>-</span>{/if}
        </div>
      {/each}
      {#if shown.length > limit}<div class="more">
          <Button
            size="sm"
            variant="secondary"
            onclick={() => (limit += 48)}
          >
            Show {Math.min(48, shown.length - limit)} more
          </Button>
        </div>{/if}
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
            limit = 48;
          }}
        >
          Reset filters
        </Button>
      </div>
    {/if}
    {#if mission}
      <p>
        Global catalog. {#if scope === 'available'}Only missions open now count toward completion.{:else}Includes
          past events and their daily missions.{/if} Regular and club dailies are excluded.
      </p>
    {/if}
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
          href={'/profile/' + accountId + '/achievements?trainee=' + goal.value}
        >
          Track {goal.label} trophies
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
      {#if item.winners.length}
        <h2>
          Winning trainees <span>{item.winners.length}</span>
        </h2>
        <div class="list winners">
          {#each item.winners as id (id)}
            <button
              class="line"
              title={'Track ' + winnerName(id) + ' trophies'}
              onclick={() => chooseTarget(String(id))}
            >
              <Artwork
                src={characterIcon(id)}
                size="sm"
                shape="circle"
                alt=""
              />
              <span>{winnerName(id)}</span>
              <Icon
                name="arrow-right"
                size={14}
              />
            </button>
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
</style>
