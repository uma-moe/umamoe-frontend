<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { moodIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import { runningStyleName } from '@/lib/profile/profile-display';
  import type { Field, Entrant } from './race-fields';
  import { raceBuilds } from './race-runner-build';
  import RaceRunnerBuild from './RaceRunnerBuild.svelte';

  interface Props {
    race: Field;
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    name: (card: number) => string;
    grouping?: string;
    teamsOnly?: boolean;
  }

  let {
    race,
    accountId,
    characters,
    name,
    grouping = $bindable('teams'),
    teamsOnly = false
  }: Props = $props();

  let selected = $state.raw<Entrant>();
  const load = $derived(raceBuilds({ race, accountId, characters }));
  const teams = $derived(Array.from(new Set(race.entrants.map((entry) => entry.team))));
  const ordered = $derived(race.entrants.toSorted((a, b) => (a.rank ?? 99) - (b.rank ?? 99)));
  const hasStyles = $derived(ordered.some((entry) => entry.style != null));
  const hasGates = $derived(ordered.some((entry) => entry.gate != null));
</script>

{#snippet runner(entry: Entrant)}
  {#if entry.rank == null && entry.mood}
    <img
      class="mood"
      src={moodIcon(entry.mood)}
      alt={entry.mood + ' mood'}
      title={entry.mood + ' mood'}
      width="24"
      height="24"
    />
  {:else}
    <b class:gold={entry.rank === 1}>{entry.rank ? '#' + entry.rank : '-'}</b>
  {/if}
  <Artwork
    src={umaPortrait(entry.card)}
    alt=""
    size="xs"
    shape="circle"
  />
  <span
    class="name"
    class:gold={entry.rank === 1}
    title={name(entry.card)}
  >
    {name(entry.card)}
  </span>
  {#if hasStyles}<small class="style">{runningStyleName(entry.style ?? null)}</small>{/if}
  {#if hasGates}<small class="gate">{entry.gate ?? '-'}</small>{/if}
  {#if load}
    {@const context = entry.gate == null ? 'team ' + entry.team : 'gate ' + entry.gate}
    <Button
      size="sm"
      variant="secondary"
      ariaLabel={'Details for ' + name(entry.card) + ', ' + context}
      onclick={() => (selected = entry)}
    >
      Details
    </Button>
  {/if}
{/snippet}

{#snippet headings(label: string, showTeam = false)}
  <div class="column-labels table-heading">
    <strong>{label}</strong>
    {#if hasStyles}<span class="style">Style</span>{/if}
    {#if hasGates}<span class="gate">Gate</span>{/if}
    {#if showTeam}<span class="team">Team</span>{/if}
  </div>
{/snippet}

{#if ordered.length}
  {#if !teamsOnly}
    <SegmentedControl
      compact
      label="Group race results"
      options={[
        { value: 'teams', label: 'Teams' },
        { value: 'order', label: 'Finish order' }
      ]}
      bind:value={grouping}
    />
  {/if}
  <div
    class="positions"
    class:teams-only={teamsOnly}
    class:styles={hasStyles}
    class:gates={hasGates}
    class:inspectable={Boolean(load)}
  >
    {#if !teamsOnly && grouping === 'order'}
      {@render headings('Runner', true)}
      <ol class="finish-order">
        {#each ordered as entry}
          <li class:own={entry.own}>
            {@render runner(entry)}
            <small class="team">{entry.own ? 'Trainer team' : 'Team ' + entry.team}</small>
          </li>
        {/each}
      </ol>
    {:else}
      {#each teams as team}
        {@const members = race.entrants.filter((entry) => entry.team === team)}
        <div
          class="lineup"
          role="group"
          aria-label={members[0]?.own ? 'Trainer team' : 'Team ' + team}
          class:own={members[0]?.own}
        >
          {@render headings(members[0]?.own ? 'Trainer team' : 'Team ' + team)}
          {#each members as entry}
            <div class="member">{@render runner(entry)}</div>
          {/each}
        </div>
      {/each}
    {/if}
  </div>
{/if}

{#if selected && load && race.entrants.includes(selected)}
  <RaceRunnerBuild
    {race}
    {load}
    entry={selected}
    onclose={() => (selected = undefined)}
  />
{/if}

<style>
  @import './race-standings.css';
  @import '@/components/data/table-heading.css';
</style>
