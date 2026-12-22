<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { percent } from '../records/records-data';
  import type { Field, opponentResults } from './race-fields';

  let {
    opponents,
    races,
    characters,
    raceLabel,
    watch,
    inspect
  }: {
    opponents: ReturnType<typeof opponentResults>;
    races: Field[];
    characters: ReadonlyMap<number, CharacterData>;
    raceLabel: (race: Field) => string;
    watch?: Snippet<[Field]>;
    inspect: (index: number) => void;
  } = $props();
</script>

<div class="rivals">
  <div class="scope">
    <strong>{opponents.recorded} races</strong>
    <span>{opponents.losses} {opponents.losses === 1 ? 'loss' : 'losses'}</span>
    <span>All rounds</span>
  </div>
  <div class="grid labels table-heading">
    <span>Opponent</span>
    <span>Faced</span>
    <span>Won</span>
    <span>WR</span>
  </div>
  {#each opponents.rows as row (row.card)}
    {@const runner = characters.get(row.card)}
    {@const name = runner?.name ?? 'Uma #' + row.card}
    <div class="rival">
      <div class="grid">
        <div class="identity">
          <Artwork
            src={umaPortrait(row.card)}
            size="sm"
            shape="circle"
            alt=""
          />
          <div class="name">
            <strong title={name}>{name}</strong>
            {#if runner?.subtitle}<span title={runner.subtitle}>{runner.subtitle}</span>{/if}
          </div>
        </div>
        <span>{row.faced}</span>
        <strong class:gold={row.wins.length > 0}>{row.wins.length}</strong>
        <span>{percent(row.wins.length, row.faced)}</span>
      </div>
      {#if row.wins.length}
        <div class="won">
          {#each row.wins as index}
            {@const win = races[index]}
            {#if win}
              <div class="winning-race">
                <Button
                  size="sm"
                  variant="secondary"
                  ariaLabel={name + ' win / ' + raceLabel(win)}
                  title={raceLabel(win)}
                  onclick={() => inspect(index)}
                >
                  {win.round ? 'R' + win.round + ' / ' : 'Race '}{win.number}
                </Button>
                {#if win.replay && watch}{@render watch(win)}{/if}
              </div>
            {/if}
          {/each}
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  @import '@/components/data/table-heading.css';

  .rivals {
    min-width: 0;
    font-size: var(--font-sm);
  }
  .scope,
  .identity,
  .won {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }
  .scope {
    font-size: var(--font-sm);
    padding-bottom: var(--space-2);
  }
  .scope span:last-child {
    margin-left: auto;
  }
  .grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 44px 38px 52px;
    align-items: center;
    text-align: right;
  }
  .grid > :first-child {
    text-align: left;
  }
  .name span,
  .scope span:last-child {
    font-size: var(--font-xs);
    color: var(--text-secondary);
  }
  .labels {
    min-height: 35px;
    padding-inline: var(--space-2);
  }
  .name {
    display: grid;
    min-width: 0;
  }
  .name > * {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .gold {
    color: var(--accent-warning);
  }
  .rival {
    border-top: 1px solid var(--color-border);
    padding: 6px var(--space-2);
    font-variant-numeric: tabular-nums;
  }
  .rival:hover {
    background: color-mix(in srgb, var(--color-surface-2) 60%, transparent);
  }
  .won {
    padding-left: 48px;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 3px;
  }
  .winning-race {
    display: flex;
    gap: 2px;
  }
  .won :global(.ui-button) {
    min-height: 26px;
    height: 26px;
    font-size: var(--font-xs);
    padding-inline: 6px;
  }
  @container (max-width:365px) {
    .rivals,
    .scope {
      font-size: var(--font-xs);
    }
    .grid {
      grid-template-columns: minmax(0, 1fr) 34px 32px 43px;
    }
    .rival,
    .labels {
      padding-inline: var(--space-1);
    }
    .identity {
      gap: 4px;
    }
    .identity :global(.art) {
      width: 28px;
      height: 28px;
    }
    .won {
      padding-left: 32px;
    }
  }
</style>
