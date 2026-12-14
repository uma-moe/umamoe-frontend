<script lang="ts">
  import CollectionProgress from '../records/CollectionProgress.svelte';
  import OwnerRate from '../records/OwnerRate.svelte';
  import { collectionProgress, type OwnershipFilter } from '../records/collection-progress';
  import { loadPopulation } from '../records/population.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import { umaPortrait, supportCardHalf, statIcon } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { supportTypeName } from '@/lib/game-data/support-cards/support-card-details';
  import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
  import { companionRepository, type GameRegion } from '@/pages/companion/companion-repository';
  import { recordsRepository } from '../records/records-repository';
  import RecordError from '../records/RecordError.svelte';

  interface Props {
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    supports: boolean;
  }
  let { accountId, characters, supports }: Props = $props();
  let region = $state<GameRegion>('global');
  let filter = $state<OwnershipFilter>('owned');
  const population = loadPopulation(() => ({ kind: supports ? 'support' : 'trainee', region }));
  let query = $state('');
  let limit = $state(48);
  let retry = $state(0);
  const regions = [
    { value: 'global', label: 'Global' },
    { value: 'jp', label: 'JP' }
  ];
  const label = $derived(supports ? 'Support cards' : 'Trainees');
  const request = $derived.by(() => {
    retry;
    return roster(accountId, region, supports);
  });

  async function roster(id: string, server: GameRegion, supports: boolean) {
    if (!supports) {
      const rows = await recordsRepository.trainees(id, server);
      const catalog = [...characters]
        .filter(([, card]) => server === 'jp' || card.isReleased_en)
        .map(([id]) => id);
      const trainee = (id: number, awakening: number | null) => {
        const card = characters.get(id);
        return {
          id,
          awakening,
          name: card?.name ?? 'Uma #' + id,
          subtitle: card?.subtitle ?? '',
          kind: 'trainee' as const
        };
      };
      const owned = rows
        .map((row) => trainee(row.id, row.awakening))
        .sort((a, b) => a.name.localeCompare(b.name));
      return {
        progress: collectionProgress(owned, catalog, (id) => trainee(id, null)),
        maxed: owned.filter((row) => row.awakening === 5).length
      };
    }

    const [rows, cards] = await Promise.all([
      companionRepository.getSupportRoster(id, server),
      loadSupportCards()
    ]);
    const catalog = new Map(cards.map((card) => [Number(card.id), card]));
    const available = cards
      .filter((card) => server === 'jp' || card.isReleased_en)
      .map((card) => Number(card.id));
    const support = (id: number, level: number | null, limitBreak: number | null) => {
      const card = catalog.get(id);
      const type = card ? supportTypeName(card.type) : null;
      const rarity = card ? ['', 'R', 'SR', 'SSR'][card.rarity] : '';

      return {
        kind: 'support' as const,
        id,
        name: card?.name ?? 'Card #' + id,
        subtitle: [rarity, type, card?.cardTitle ?? card?.cardName].filter(Boolean).join(' / '),
        type,
        level,
        limitBreak
      };
    };
    const owned = rows.map((row) => support(row.support_card_id, row.level, row.limit_break));
    return {
      progress: collectionProgress(owned, available, (id) => support(id, null, null)),
      maxed: owned.filter((row) => row.limitBreak === 4).length
    };
  }

  $effect(() => {
    supports;
    region;
    filter = 'owned';
    query = '';
    limit = 48;
  });
</script>

<div class="toolbar">
  <h2>{label}</h2>
  <SegmentedControl
    label="Game region"
    compact
    options={regions}
    value={region}
    onchange={(value) => (region = value === 'jp' ? 'jp' : 'global')}
  />
  <div class="search">
    <TextField
      id="roster-search"
      label="Search collection"
      hideLabel
      prefixIcon="search"
      type="search"
      placeholder={supports ? 'Name, type or rarity' : 'Name or outfit'}
      bind:value={query}
      oninput={() => (limit = 48)}
    />
  </div>
</div>
{#await request}
  <Spinner
    centered
    label="Loading collection"
  />
{:then result}
  {@const progress = result.progress}
  {#if progress.owned}
    <CollectionProgress
      summary={progress}
      population={population.value}
      retry={population.retry}
      {filter}
      change={(value) => {
        filter = value;
        limit = 48;
      }}
    />
  {/if}
  {@const items = progress
    .items(filter)
    .filter((row) =>
      [row.name, row.subtitle, String(row.id)].some((text) =>
        text.toLowerCase().includes(query.trim().toLowerCase())
      )
    )}
  {#if filter === 'missing' && progress.owned === progress.total}
    <EmptyState
      title="All catalog entries owned"
      description="Choose Owned to browse the collection."
      icon="veterans"
    />
  {:else if !items.length}
    <EmptyState
      title={progress.owned
        ? 'No matches'
        : 'No ' + label.toLowerCase() + ' synced for this region'}
      icon="veterans"
      description={progress.owned
        ? 'Try another name.'
        : 'Check your region and collection sync in Companion.'}
    />
  {:else}
    <div class="stats">
      <span>
        <strong>{items.length}</strong>
        {label.toLowerCase()}
      </span>
      {#if filter !== 'missing' && !query.trim()}
        <span>
          <strong>{result.maxed}</strong>
          {supports ? 'at max LB' : 'at awakening 5'}
        </span>
      {/if}
    </div>
    <div class="list">
      {#each items.slice(0, limit) as item (item.id)}
        <article
          class="line"
          aria-label={item.name}
        >
          {#if item.kind === 'support'}
            <Artwork
              src={supportCardHalf(item.id)}
              kind="card"
              size="md"
              alt=""
            />
          {:else}
            <Artwork
              src={umaPortrait(item.id)}
              size="md"
              shape="circle"
              alt=""
            />
          {/if}
          <div class="name">
            <strong title={item.name}>
              {#if item.kind === 'support' && item.type}
                <img
                  src={statIcon(item.type)}
                  alt=""
                  width="15"
                  height="15"
                />
              {/if}
              {item.name}
            </strong>
            {#if item.subtitle}<small title={item.subtitle}>{item.subtitle}</small>{/if}
          </div>
          <div class="measure">
            {#if !progress.has(item.id)}<small>Missing</small>
            {:else if item.kind === 'support' && item.limitBreak != null}
              <strong>Lv {item.level}</strong>
              <LimitBreak value={item.limitBreak} />
            {:else if item.kind === 'trainee'}
              <small>Awakening</small>
              <strong>{item.awakening ?? '-'}</strong>
            {/if}
          </div>
          <OwnerRate
            population={population.value}
            id={item.id}
          />
        </article>
      {/each}
    </div>
    {#if items.length > limit}
      <div class="more">
        <Button
          size="sm"
          variant="secondary"
          onclick={() => (limit += 48)}
        >
          Show {Math.min(48, items.length - limit)} more
        </Button>
      </div>
    {/if}
  {/if}
{:catch error}
  <RecordError
    {error}
    retry={() => retry++}
  />
{/await}

<style>
  @import '../records/records.css';
  @import '../records/record-list.css';
  @import '../records/record-stats.css';
  @import '../records/record-search.css';

  img {
    display: inline-block;
    vertical-align: middle;
  }
</style>
