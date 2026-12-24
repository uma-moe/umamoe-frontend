<script lang="ts">
  import { trainerDisplayName } from '@/lib/profile/trainer-name';
  import type { Snippet } from 'svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import TrainerIdentity from './TrainerIdentity.svelte';
  import type { opposingTrainers } from './meetings/meeting-performance';
  import Button from '@/components/controls/Button.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { percent } from '../records/records-data';
  import type { Field, opponentResults } from './race-fields';

  let {
    opponents,
    trainers,
    races,
    characters,
    raceLabel,
    watch,
    inspect
  }: {
    trainers: ReturnType<typeof opposingTrainers>;
    opponents: ReturnType<typeof opponentResults>;
    races: Field[];
    characters: ReadonlyMap<number, CharacterData>;
    raceLabel: (race: Field) => string;
    watch?: Snippet<[Field]>;
    inspect: (index: number) => void;
  } = $props();
  let view = $state('trainers');
  let query = $state('');
  let expanded = $state<string>();
  const searchId = $props.id();
  const opponentsByName = $derived(
    trainers.map((trainer, index) => ({
      ...trainer,
      name: trainerDisplayName(trainer.name, trainer.id, 'Opponent ' + (index + 1))
    }))
  );
  const matches = $derived.by(() => {
    const term = query.trim().toLowerCase();
    if (!term) return opponentsByName;

    const id = term.replaceAll(' ', '');
    return opponentsByName.filter(
      (trainer) => trainer.name.toLowerCase().includes(term) || trainer.id.includes(id)
    );
  });
</script>

<div class="rivals">
  {#if trainers.length && opponents.rows.length}
    <SegmentedControl
      compact
      label="Group opponents"
      options={[
        { value: 'trainers', label: 'Trainers ' + trainers.length },
        { value: 'runners', label: 'Runners ' + opponents.rows.length }
      ]}
      bind:value={view}
    />
  {/if}
  {#if trainers.length && (view === 'trainers' || !opponents.rows.length)}
    <div class="search">
      <TextField
        id={searchId}
        label="Find opponent"
        type="search"
        hideLabel
        prefixIcon="search"
        placeholder="Find opponent"
        bind:value={query}
      />
    </div>
    <div class="trainer-grid labels table-heading">
      <span>Opponent</span>
      <span>Faced</span>
      <span>Won</span>
      <span>Race</span>
    </div>
    <div class="trainer-list">
      {#each matches as trainer (trainer.id)}
        <div class="trainer-grid rival">
          <TrainerIdentity
            {trainer}
            name={trainer.name}
          />
          <span>{trainer.matches.length}</span>
          <strong class:gold={trainer.wins > 0}>{trainer.wins}</strong>
          {#if trainer.matches.length > 1}
            <Button
              size="sm"
              variant="secondary"
              ariaExpanded={expanded === trainer.id}
              ariaLabel={'Races against ' + trainer.name}
              onclick={() => (expanded = expanded === trainer.id ? undefined : trainer.id)}
            >
              {expanded === trainer.id ? 'Hide' : 'Show races'}
            </Button>
          {/if}
          {#if trainer.matches.length === 1 || trainer.id === expanded}
            <div
              class="matches"
              class:expanded={trainer.matches.length > 1}
            >
              {#each trainer.matches as index}
                {@const race = races[index]}
                {#if race}
                  <div class="winning-race">
                    <Button
                      size="sm"
                      variant="secondary"
                      ariaLabel={'View lineup for ' + trainer.name + ' / ' + raceLabel(race)}
                      title={raceLabel(race)}
                      onclick={() => inspect(index)}
                    >
                      {race.round === 3
                        ? 'Final'
                        : (race.round ? 'R' + race.round + ' / ' : '#') + race.number}
                    </Button>
                    {#if race.replay && watch}{@render watch(race)}{/if}
                  </div>
                {/if}
              {/each}
            </div>
          {/if}
        </div>
      {:else}
        <p>No matching trainers.</p>
      {/each}
    </div>
  {:else}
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
  {/if}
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
  .search,
  .scope {
    margin-top: var(--space-2);
  }
  .trainer-list {
    max-height: 50dvh;
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .trainer-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 46px 38px 110px;
    align-items: center;
    text-align: right;
  }
  .trainer-grid > :first-child {
    text-align: left;
  }
  .matches {
    display: grid;
    justify-items: end;
    gap: 4px;
  }
  .matches.expanded {
    display: flex;
    flex-wrap: wrap;
    grid-column: 1 / -1;
    gap: var(--space-2);
    padding-block: var(--space-2);
  }
  .trainer-grid > :global(.ui-button) {
    justify-self: end;
  }
  .trainer-grid > :global(.ui-button),
  .winning-race :global(.ui-button) {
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
    .trainer-grid {
      grid-template-columns: minmax(0, 1fr) 38px 28px 98px;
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
