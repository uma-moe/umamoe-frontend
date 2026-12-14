<script lang="ts">
  import type { Snippet } from 'svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import { statIcon, supportCardHalf, umaPortrait } from '@/lib/game-assets/art-links';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { recordDate } from '@/pages/profile/records/records-data';
  import { statNames } from './compare';
  import type { Catalog, RunSummary } from './log-repository';

  let {
    catalog,
    item,
    side,
    children
  }: { catalog: Catalog; item?: RunSummary; side?: string; children?: Snippet } = $props();
  const title = $derived(item?.card ? catalog.characters.get(item.card)?.name : null);
  const scenario = $derived(
    item ? (scenarioLabel(item.scenario) ?? 'Scenario ' + item.scenario) : ''
  );
  const total = $derived(item?.stats?.reduce((sum, value) => sum + value, 0));
</script>

<div
  class="line"
  class:header={!item}
  class:selected={side}
  class:second={side === 'B'}
>
  {#if item}
    {@const name = title ?? item.fallback}
    <div class="identity">
      {#if side}
        <b class="side">{side}</b>
      {/if}
      <Artwork
        src={item.card ? umaPortrait(item.card) : undefined}
        size="sm"
        shape="circle"
        alt=""
      />
      <div>
        {#if item.href}
          <a
            class="trainee"
            href={item.href}
          >
            {name}
          </a>
        {:else}
          <strong class="trainee">{name}</strong>
        {/if}
        <small>
          {item.name ?? scenario}
          {#if item.name}
            <span class="compact">/ {scenario}</span>
          {/if}
        </small>
      </div>
    </div>
    <div class="course">
      <span>{scenario}</span>
      <small>{item.region} / {item.turns} turns</small>
    </div>
    <div class="rating">
      {#if item.score !== null}
        <RankBadge
          size="sm"
          score={item.score}
        />
        <strong>{item.score.toLocaleString('en-US')}</strong>
      {:else}-{/if}
    </div>
  {:else}
    <span>Trainee / trainer</span>
    <span class="course">Scenario</span>
    <span class="rating">Rating</span>
  {/if}
  <div class="stats">
    {#each statNames as stat, index}
      <div
        class="stat"
        style:--tone={'var(--stat-' + stat.toLowerCase() + ')'}
        title={stat}
      >
        {#if !item || item.stats}
          <img
            src={statIcon(stat)}
            alt={stat}
            width="16"
            height="16"
          />
        {/if}
        {#if item}
          <strong>{item.stats?.[index]?.toLocaleString('en-US') ?? '-'}</strong>
        {:else}
          <span>{stat}</span>
        {/if}
      </div>
    {/each}
    <div class="sum">
      {#if item}
        <span class="compact">Total</span>
        <strong>{total?.toLocaleString('en-US') ?? '-'}</strong>
      {:else}Total{/if}
    </div>
  </div>
  {#if item}
    <div class="deck">
      {#each item.deck as card}
        {@const name = catalog.supports.get(card.id)?.name ?? 'Support #' + card.id}
        <span title={name}>
          <img
            loading="lazy"
            src={supportCardHalf(card.id)}
            alt={name}
          />
          {#if card.lb != null}
            <LimitBreak value={card.lb} />
          {/if}
        </span>
      {:else}
        <small>Deck unavailable</small>
      {/each}
    </div>
    <small class="date">{item.date ? recordDate(item.date) : '-'}</small>
    <div class="actions">{@render children?.()}</div>
  {:else}
    <span class="deck">Support deck</span>
    <span class="date">Completed</span>
    <span></span>
  {/if}
</div>

<style>
  @import './run-line.css';
</style>
