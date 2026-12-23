<script lang="ts">
  import type { CollectionViewer } from './collection-access';
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import Card from '@/components/cards/Card.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Icon from '@/components/Icon.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import {
    umaPortrait,
    umaOutfitIcon,
    supportCardHalf,
    supportCardFull,
    supportRarityIcon,
    statIconByName
  } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { GameRegion } from '@/pages/companion/companion-repository';
  import CollectionProgress from '../records/CollectionProgress.svelte';
  import OwnerRate from '../records/OwnerRate.svelte';
  import RecordError from '../records/RecordError.svelte';
  import { ownerRate, type OwnershipFilter } from '../records/collection-progress';
  import { loadPopulation } from '../records/population.svelte';
  import {
    loadRoster,
    filterRoster,
    stage,
    traineeProgress,
    type RosterEntry
  } from './roster/roster';
  import RosterDetails from './roster/RosterDetails.svelte';
  import { loadCardSkills } from './roster/card-skills';

  interface Props {
    viewer: CollectionViewer;
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    supports: boolean;
  }

  let { accountId, characters, supports, viewer }: Props = $props();

  const pageSize = 48;
  const baseRarities = [
    { value: '', label: 'All base rarities' },
    ...[3, 2, 1].map((stars) => ({ value: String(stars), label: stars + '★ base' }))
  ];
  const currentStars = [
    { value: '', label: 'All star levels' },
    ...[5, 4, 3, 2, 1].map((stars) => ({ value: String(stars), label: stars + '★ now' }))
  ];
  const permanentHints = [
    { value: '', label: 'All hint levels' },
    { value: 'upgraded', label: 'Upgraded hints' },
    { value: 'none', label: 'No hint upgrades' }
  ];
  const gallery = { value: 'gallery', label: 'Gallery', icon: 'cards' } as const;
  const compact = { value: 'compact', label: 'Compact', icon: 'grid' } as const;
  const list = { value: 'list', label: 'List', icon: 'menu' } as const;
  const rarities = [
    { value: '', label: 'All rarities' },
    ...(['SSR', 'SR', 'R'] as const).map((value) => ({
      value,
      label: value,
      image: supportRarityIcon(value)
    }))
  ];
  const specialties = [
    { value: '', label: 'All types' },
    ...['Speed', 'Stamina', 'Power', 'Guts', 'Wit', 'Friend', 'Group'].map((value) => ({
      value,
      label: value,
      image: statIconByName(value)
    }))
  ];

  let region = $state<GameRegion>('global');
  let filter = $state<OwnershipFilter>('owned');
  let query = $state('');
  let rarity = $state('');
  let specialty = $state('');
  let upgrade = $state('');
  let stars = $state('');
  let hints = $state('');
  let order = $state('');
  let view = $state('gallery');
  let showFilters = $state(false);
  let showStats = $state(false);
  let limit = $state(pageSize);
  let retry = $state(0);
  let selected = $state<RosterEntry | null>(null);
  let skills = $state<ReturnType<typeof loadCardSkills>>();

  const population = loadPopulation(() => ({ kind: supports ? 'support' : 'trainee', region }));
  const upgrades = $derived(
    supports
      ? [
          { value: '', label: 'Limit breaks' },
          { value: '4', label: 'Max LB' },
          ...[3, 2, 1, 0].map((level) => ({ value: String(level), label: level + ' LB' })),
          { value: 'lower', label: '0 to 2 LB' }
        ]
      : [
          { value: '', label: 'All potential' },
          ...[5, 4, 3, 2, 1].map((level) => ({
            value: String(level),
            label: 'Potential Lv ' + level
          }))
        ]
  );
  const portraits = $derived(view === 'gallery');
  const sorts = $derived.by(() => {
    const options = [
      { value: 'name', label: 'Name A-Z' },
      { value: 'name-desc', label: 'Name Z-A' }
    ];
    if (supports) options.push({ value: 'type', label: 'Card type' });

    if (filter !== 'missing') {
      if (supports) {
        options.push(
          { value: 'level', label: 'Level' },
          { value: 'rank', label: 'Highest LB' },
          { value: 'rank-asc', label: 'Lowest LB' }
        );
      } else {
        options.push(
          { value: 'rank', label: 'Highest potential' },
          { value: 'rank-asc', label: 'Lowest potential' },
          { value: 'stars', label: 'Current stars' },
          { value: 'hints', label: 'Hint levels' }
        );
      }
    }

    options.push({ value: 'rarity', label: supports ? 'Rarity' : 'Base rarity' });
    if (population.value.status === 'ready') {
      options.push({ value: 'community', label: 'Least owned' });
      options.push({ value: 'popular', label: 'Most owned' });
    }

    return options;
  });
  const sort = $derived.by(() => {
    if (sorts.some((option) => option.value === order)) return order;
    return supports ? 'rarity' : 'name';
  });
  const search = $derived(query.trim().toLowerCase());
  const activeFilters = $derived([specialty, rarity, upgrade, stars, hints].filter(Boolean).length);
  const filtered = $derived(Boolean(search || activeFilters));
  const label = $derived(supports ? 'Support cards' : 'Trainees');
  const request = $derived.by(() => {
    retry;
    return loadRoster({ accountId, region, characters, supports, viewer });
  });

  function describeRosterItem(item: RosterEntry, detail: string, owned: boolean) {
    const parts = [item.name, detail, owned ? 'Owned' : 'Missing'];
    if (owned && item.kind === 'support') {
      if (item.level !== null) parts.push('Level ' + item.level);
      if (item.limitBreak !== null)
        parts.push(item.limitBreak + (item.limitBreak === 1 ? ' limit break' : ' limit breaks'));
    }

    if (item.kind === 'trainee' && item.baseRarity) parts.push(item.baseRarity + '★ base');

    if (owned && item.kind === 'trainee') {
      if (item.stars !== null) parts.push(item.stars + '★ now');
      if (item.potentialLevel !== null) parts.push('Potential Lv ' + item.potentialLevel + ' of 5');
      if (item.hintTotal !== null) parts.push(hintLabel(item.hintTotal));
    }

    return parts.filter(Boolean).join(', ');
  }

  function hintLabel(total: number) {
    return total + (total === 1 ? ' hint level' : ' hint levels');
  }

  function reset() {
    query = '';
    rarity = '';
    specialty = '';
    upgrade = '';
    stars = '';
    hints = '';
    limit = pageSize;
  }

  function changeOwnership(next: string) {
    if (next !== 'owned' && next !== 'missing' && next !== 'all') return;

    filter = next;
    if (next === 'missing') {
      upgrade = '';
      stars = '';
      hints = '';
    }

    limit = pageSize;
  }

  function inspect(entry: RosterEntry) {
    skills ??= loadCardSkills(entry.kind);
    selected = entry;
  }

  $effect(() => {
    supports;
    region;
    accountId;
    filter = 'owned';
    order = '';
    view = 'gallery';
    selected = null;
    skills = undefined;
    showFilters = false;
    showStats = false;
    reset();
  });
</script>

{#snippet title(count?: number)}
  <div class="title">
    <h2 aria-label={label}>
      {#if supports}Support
        <span class="long-label">{' cards'}</span>{:else}{label}{/if}
    </h2>
    {#if count != null}
      <strong aria-live="polite">{count}</strong>
    {/if}
    <SegmentedControl
      label="Game region"
      compact
      options={[
        { value: 'global', label: 'Global' },
        { value: 'jp', label: 'JP' }
      ]}
      value={region}
      onchange={(value) => (region = value === 'jp' ? 'jp' : 'global')}
    />
  </div>
{/snippet}

{#snippet supportProgress(item: Extract<RosterEntry, { kind: 'support' }>)}
  <strong>Lv {item.level ?? '-'}</strong>
  <LimitBreak value={item.limitBreak} />
{/snippet}

<section
  class="roster"
  class:trainees={!supports}
>
  {#await request}
    <Card padding="sm">
      {@render title()}
      <Spinner
        centered
        label="Loading collection"
      />
    </Card>
  {:then progress}
    {@const items = filterRoster(progress.items(filter), {
      search,
      rarity,
      specialty,
      upgrade,
      stars,
      hints,
      order: sort,
      population: population.value
    })}
    <Card padding="sm">
      <div class="toolbar">
        {@render title(progress.owned ? items.length : undefined)}
        {#if progress.owned}
          <div class="ownership">
            <SegmentedControl
              label="Collection filter"
              compact
              options={[
                { value: 'owned', label: 'Owned' },
                { value: 'all', label: 'Collection' },
                { value: 'missing', label: 'Missing ' + (progress.total - progress.owned) }
              ]}
              value={filter}
              onchange={changeOwnership}
            />
          </div>
          <div class="search">
            <TextField
              id="roster-search"
              label="Search collection"
              hideLabel
              prefixIcon="search"
              type="search"
              placeholder="Search"
              bind:value={query}
              oninput={() => (limit = pageSize)}
            />
            {#if filtered}
              <Button
                size="sm"
                icon="close"
                variant="secondary"
                ariaLabel="Clear collection filters"
                title="Clear collection filters"
                onclick={reset}
              />
            {/if}
          </div>
          <div class="sort">
            <SelectField
              id="roster-sort"
              prefixIcon="sort"
              hideLabel
              label="Sort collection"
              options={sorts}
              value={sort}
              onchange={(value) => {
                order = value;
                limit = pageSize;
              }}
            />
          </div>
          <div
            class="options"
            class:active={activeFilters > 0}
          >
            <Button
              size="sm"
              variant="secondary"
              icon="filter"
              ariaLabel="Collection filters"
              title="Collection filters"
              ariaExpanded={showFilters}
              onclick={() => (showFilters = !showFilters)}
            >
              Filters{activeFilters ? ' ' + activeFilters : ''}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon="chart"
              ariaLabel="Collection stats"
              title="Collection stats"
              ariaExpanded={showStats}
              onclick={() => (showStats = !showStats)}
            >
              Stats
            </Button>
          </div>
          <div class="layout">
            <SegmentedControl
              compact
              label="Collection layout"
              options={[gallery, compact, list]}
              bind:value={view}
            />
          </div>
        {/if}
      </div>
      {#if progress.owned && showFilters}
        <div
          class="filters"
          class:supports
          class:missing={filter === 'missing'}
        >
          <SelectField
            id="roster-rarity"
            hideLabel
            label={supports ? 'Card rarity' : 'Base rarity'}
            options={supports ? rarities : baseRarities}
            bind:value={rarity}
            onchange={() => (limit = pageSize)}
          />
          {#if supports}
            <SelectField
              id="roster-type"
              hideLabel
              label="Card type"
              options={specialties}
              bind:value={specialty}
              onchange={() => (limit = pageSize)}
            />
          {/if}
          {#if filter !== 'missing'}
            <SelectField
              id="roster-upgrade"
              hideLabel
              label={supports ? 'Limit breaks' : 'Potential level'}
              options={upgrades}
              bind:value={upgrade}
              onchange={() => (limit = pageSize)}
            />
          {/if}
          {#if !supports && filter !== 'missing'}
            <SelectField
              id="roster-stars"
              label="Current stars"
              hideLabel
              options={currentStars}
              bind:value={stars}
              onchange={() => (limit = pageSize)}
            />
            <SelectField
              id="roster-hints"
              label="Permanent hints"
              hideLabel
              options={permanentHints}
              bind:value={hints}
              onchange={() => (limit = pageSize)}
            />
          {/if}
        </div>
      {/if}
      {#if progress.owned && showStats}
        <div class="stats">
          <CollectionProgress
            summary={progress}
            population={population.value}
            retry={population.retry}
          />
          {#if filter !== 'missing' && !upgrade && items.length}
            <div class="summary">
              <span>
                <strong>{items.filter((item) => stage(item) === 'max').length}</strong>
                {supports ? 'at max LB' : 'at Potential Lv 5'}
              </span>
              {#if supports}
                <span>
                  <strong>{items.filter((item) => stage(item) === 'next').length}</strong>
                  at 3 LB
                </span>
              {:else}
                {@const totals = traineeProgress(items)}
                {#if totals.stars.synced}
                  <span>
                    <strong>{totals.stars.max}/{totals.stars.synced}</strong>
                    at 5★
                  </span>
                {/if}
                {#if totals.hints.synced}
                  <span>
                    <strong>{totals.hints.upgraded}/{totals.hints.synced}</strong>
                    with hint upgrades
                  </span>
                {/if}
              {/if}
            </div>
          {/if}
        </div>
      {/if}
      {#if filter === 'missing' && progress.owned === progress.total}
        <EmptyState
          compact
          title="All catalog entries owned"
          description="Choose Owned to browse the collection."
          icon="veterans"
        />
      {:else if !items.length}
        <EmptyState
          compact
          title={progress.owned
            ? 'No matches'
            : 'No ' + label.toLowerCase() + ' synced for this region'}
          icon="veterans"
          description={progress.owned
            ? 'Try another search or clear the filters.'
            : 'Check your region and collection sync in Companion.'}
        />
      {/if}
    </Card>

    {#if items.length}
      <div
        class="entries"
        class:gallery={view !== 'list'}
        class:portraits
        class:compact={view === 'compact'}
        class:list={view === 'list'}
        class:supports
      >
        {#each view === 'list' ? items.slice(0, limit) : items as item (item.id)}
          {@const owned = progress.has(item.id)}
          {@const card = item.kind === 'support'}
          {@const detail = card
            ? [item.rarity, item.type, item.subtitle].filter(Boolean).join(' ')
            : item.subtitle}
          {@const description = describeRosterItem(item, detail, owned)}
          {@const thumbnail = card
            ? supportCardHalf(item.id)
            : umaOutfitIcon(item.id, outfitFrame(item.potentialLevel))}
          <article
            class="line"
            class:unowned={!owned}
            aria-label={item.name}
          >
            <Button
              size="sm"
              variant="ghost"
              title={description}
              ariaLabel={'Inspect ' + description}
              onclick={() => inspect(item)}
            >
              <span class="portrait">
                <Artwork
                  src={thumbnail}
                  fallbackSrc={card ? supportCardFull(item.id) : umaPortrait(item.id)}
                  kind={card ? 'card' : 'character'}
                  size="lg"
                  alt=""
                />
                {#if card && !portraits && item.type}
                  <img
                    class="specialty"
                    src={statIconByName(item.type)}
                    alt={item.type}
                  />
                {/if}
              </span>
              {#if !card && owned && view !== 'list' && item.stars !== null}
                <strong class="stars">{item.stars}★</strong>
              {/if}
              {#if !card && owned && portraits && sort === 'hints' && item.hintTotal !== null}
                <small class="hint-count">{hintLabel(item.hintTotal)}</small>
              {/if}
              {#if card && portraits}
                <span class="name">
                  <strong title={item.name}>{item.name}</strong>
                  <span class="card-progress">
                    {#if item.type}
                      <img
                        src={statIconByName(item.type)}
                        alt={item.type}
                      />
                    {/if}
                    {#if owned}
                      {@render supportProgress(item)}
                    {:else}
                      <Icon
                        name="lock"
                        size={12}
                      />
                      Missing
                    {/if}
                  </span>
                </span>
              {:else}
                {#if portraits || view === 'list'}
                  <span class="name">
                    <strong title={item.name}>{item.name}</strong>
                    {#if detail || portraits}
                      <small title={detail}>{detail}</small>
                    {/if}
                  </span>
                {/if}
                <span
                  class="measure"
                  class:complete={stage(item) === 'max'}
                >
                  {#if !owned && view !== 'list'}
                    <Icon
                      name="lock"
                      size={13}
                    />
                  {:else if !owned}
                    <small>Missing</small>
                  {:else if card}
                    {@render supportProgress(item)}
                  {:else if view === 'list'}
                    <strong>
                      {#if item.stars !== null}<span class="stars">{item.stars}★</span>{/if}
                      Lv {item.potentialLevel ?? '-'}
                    </strong>
                    {#if item.hintTotal !== null}
                      <small>{hintLabel(item.hintTotal)}</small>
                    {/if}
                  {:else}
                    {#if portraits}<small>Lv</small>{/if}
                    <strong>{item.potentialLevel ?? '-'}</strong>
                  {/if}
                </span>
              {/if}
              {#if showStats}
                {#if view === 'list'}
                  <OwnerRate
                    population={population.value}
                    id={item.id}
                  />
                {:else}
                  {@const rate = ownerRate(population.value, item.id)}
                  {#if rate}
                    <small
                      class="rate"
                      title={rate.label}
                    >
                      {rate.rate}
                    </small>
                  {/if}
                {/if}
              {/if}
              {#if view === 'list'}
                <Icon
                  name="arrow-right"
                  size={16}
                />
              {/if}
            </Button>
          </article>
        {/each}
      </div>
      {#if view === 'list' && items.length > limit}
        <div class="more">
          <Button
            size="sm"
            variant="secondary"
            onclick={() => (limit += pageSize)}
          >
            Show {Math.min(pageSize, items.length - limit)} more
          </Button>
        </div>
      {/if}
    {/if}

    {#if selected && skills}
      <RosterDetails
        item={selected}
        owned={progress.has(selected.id)}
        population={population.value}
        {region}
        {skills}
        retry={() => (skills = loadCardSkills(supports ? 'support' : 'trainee'))}
        onclose={() => (selected = null)}
      />
    {/if}
  {:catch error}
    <Card padding="sm">
      {@render title()}
      <RecordError
        {error}
        retry={() => retry++}
      />
    </Card>
  {/await}
</section>

<style>
  @import './profile-roster.css';
</style>
