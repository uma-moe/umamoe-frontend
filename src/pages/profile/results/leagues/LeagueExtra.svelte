<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import RaceStandings from '../RaceStandings.svelte';
  import type { ExtraStage } from './league-records';

  interface Props {
    result: ExtraStage;
    teamName: string;
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
  }

  let { result, teamName, accountId, characters }: Props = $props();

  function name(card: number) {
    return characters.get(card)?.name ?? 'Uma #' + card;
  }
</script>

<Card padding="sm">
  <section aria-label="Extra Stage">
    <header>
      <h3>Extra Stage</h3>
      {#if result.place}
        <strong
          class="placement"
          class:first={result.place === 1}
          class:podium={result.place <= 3 && result.place !== 1}
        >
          {ordinalPlace(result.place)}
        </strong>
      {/if}
      {#if result.group}<small>Group {result.group}</small>{/if}
      {#if result.number}<small>Race {result.number}</small>{/if}
      {#if result.finishes.length && !result.lineup}
        <small>{teamName}</small>
        <strong>{result.finishes.map(ordinalPlace).join(' / ')}</strong>
      {:else if !result.place && !result.lineup}
        <small>Result not recorded</small>
      {/if}
    </header>
    {#if result.lineup}
      <RaceStandings
        race={result.lineup}
        {teamName}
        {accountId}
        {characters}
        {name}
        teamsOnly
      />
    {:else if result.featured.length}
      <div class="featured">
        <small>Featured runners</small>
        {#each result.featured as card}
          <span>
            <Artwork
              src={umaPortrait(card)}
              alt=""
              size="xs"
              shape="circle"
            />
            {name(card)}
          </span>
        {/each}
      </div>
    {/if}
  </section>
</Card>

<style>
  @import '../final-result.css';
  .featured,
  .featured span {
    display: flex;
    align-items: center;
    font-size: var(--font-sm);
    gap: var(--space-1);
  }
  .featured {
    flex-wrap: wrap;
    margin-top: var(--space-2);
    column-gap: var(--space-3);
  }
</style>
