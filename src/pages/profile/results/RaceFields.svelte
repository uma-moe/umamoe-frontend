<script lang="ts">
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import PlacementBadge from '@/components/game/PlacementBadge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { fieldRounds, readArchive, type Field } from './race-fields';
  let {
    fields,
    finalRound,
    accountId,
    meeting,
    characters,
    canImport
  }: {
    fields: Field[];
    finalRound?: number;
    accountId: string;
    meeting: number;
    characters: ReadonlyMap<number, CharacterData>;
    canImport: boolean;
  } = $props();
  let file = $state<HTMLInputElement>();
  let local = $state.raw<Field[]>();
  let error = $state('');
  let selected = $state<number>();
  let grouping = $state('teams');
  let busy = $state(false);
  const races = $derived(local ?? fields);
  const rounds = $derived(fieldRounds(races, finalRound));
  const finalIndex = $derived(races.findIndex((r) => r.round === finalRound));
  const active = $derived(selected ?? Math.max(0, finalIndex));
  const race = $derived(races[active]);
  const teams = $derived(Array.from(new Set(race?.entrants.map((e) => e.team))));
  const ordered = $derived(
    race?.entrants.toSorted((a, b) => (a.rank ?? 99) - (b.rank ?? 99)) ?? []
  );
  const best = $derived(ordered.find((r) => r.own && r.rank != null));
  const winner = $derived(ordered.find((r) => r.rank === 1));

  function name(card: number) {
    return characters.get(card)?.name ?? 'Uma #' + card;
  }

  async function open() {
    const source = file?.files?.[0];
    if (!source || busy) return;
    error = '';
    busy = true;
    try {
      if (source.size > 5000000) throw new Error('Choose a file smaller than 5 MB.');
      local = readArchive(JSON.parse(await source.text()), meeting, accountId);
      selected = undefined;
    } catch (e) {
      error =
        e instanceof Error && !(e instanceof SyntaxError)
          ? e.message
          : 'Could not read the race archive.';
    } finally {
      busy = false;
      if (file) file.value = '';
    }
  }
</script>

<div class="field-view">
  <div class="field-tools">
    <strong>
      Race results
      {#if race}<small>
          {#if race.round}{race.round === finalRound ? 'Final' : 'Round ' + race.round} /
          {/if}Race {race.number}
        </small>{/if}
    </strong>
    {#if canImport}
      <input
        type="file"
        hidden
        accept=".json,application/json"
        bind:this={file}
        onchange={open}
      />
      {#if local}<Button
          size="sm"
          variant="secondary"
          onclick={() => {
            local = undefined;
            selected = undefined;
          }}
        >
          Close file
        </Button>
      {:else}<Button
          size="sm"
          variant="secondary"
          icon="upload"
          disabled={busy}
          title="Open Companion's cm folder and choose race-history.json for this meeting. The file stays in your browser."
          onclick={() => file?.click()}
        >
          Open history
        </Button>{/if}
    {/if}
  </div>
  {#if error}<span role="alert">{error}</span>{/if}
  {#if race}
    {#if races.length > 1}
      <div class="rounds">
        <small>Best team finish in each race</small>
        {#each rounds as round}
          <div class="round">
            <strong>{round.label}</strong>
            <div class="finishes">
              {#each round.entries as entry}
                {@const label =
                  round.label +
                  ' / Race ' +
                  entry.number +
                  (entry.best ? ' / Best finish #' + entry.best : ' / Result unknown')}
                <button
                  aria-pressed={active === entry.index}
                  title={label}
                  aria-label={label}
                  class:won={entry.best === 1}
                  onclick={() => (selected = entry.index)}
                >
                  {entry.best ?? '-'}
                </button>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    {/if}

    <div class="standings">
      <div class="winner">
        {#if winner}
          <img
            src={umaPortrait(winner.card)}
            alt=""
            width="42"
            height="42"
          />
          <div>
            <small>{winner.own ? 'Winning runner' : 'Winner / Team ' + winner.team}</small>
            <strong>{name(winner.card)}</strong>
          </div>
        {/if}
        {#if best?.rank}
          <div class="best">
            <small>Trainer best</small>
            <PlacementBadge
              compact
              placement={best.rank}
            />
          </div>
        {/if}
      </div>
      <SegmentedControl
        compact
        label="Group race results"
        options={[
          { value: 'teams', label: 'Teams' },
          { value: 'order', label: 'Finish order' }
        ]}
        bind:value={grouping}
      />
    </div>
    {#if grouping === 'order'}
      <ol class="finish-order">
        {#each ordered as entry}
          <li
            class:own={entry.own}
            class:won={entry.rank === 1}
          >
            <b>{entry.rank ? '#' + entry.rank : '-'}</b>
            <img
              src={umaPortrait(entry.card)}
              alt=""
              width="30"
              height="30"
            />
            <strong>{name(entry.card)}</strong>
            <span>{entry.own ? 'Trainer team' : 'Team ' + entry.team}</span>
          </li>
        {/each}
      </ol>
    {:else}
      <div class="teams">
        {#each teams as team}
          {@const entries = race.entrants.filter((e) => e.team === team)}
          <div
            class="lineup"
            class:own={entries[0]?.own}
          >
            <strong>{entries[0]?.own ? 'Trainer team' : 'Team ' + team}</strong>
            {#each entries as entry}
              <div class:won={entry.rank === 1}>
                <b>{entry.rank ? '#' + entry.rank : '-'}</b>
                <img
                  src={umaPortrait(entry.card)}
                  alt=""
                  width="28"
                  height="28"
                />
                <span title={name(entry.card)}>{name(entry.card)}</span>
              </div>
            {/each}
          </div>
        {/each}
      </div>
    {/if}
  {:else}<small>
      Opponent lineups weren’t recorded.{#if canImport}
        Open race-history.json from Companion to inspect this meeting locally.{/if}
    </small>{/if}
</div>

<style>
  @import './race-fields.css';
</style>
