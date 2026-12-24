<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { moodIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import { averageFinish } from './finish-position';
  import RunningStyle from './RunningStyle.svelte';
  import TrainerIdentity from './TrainerIdentity.svelte';
  import { opponentName, raceWinner, type Field, type Entrant } from './race-fields';
  import { raceBuilds } from './race-runner-build';
  import RaceRunnerBuild from './RaceRunnerBuild.svelte';

  interface Props {
    race: Field;
    teamName: string;
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    name: (card: number) => string;
    finishOrder?: boolean;
    teamsOnly?: boolean;
  }

  let {
    race,
    teamName,
    accountId,
    characters,
    name,
    finishOrder = false,
    teamsOnly = false
  }: Props = $props();

  let selected = $state.raw<Entrant>();
  const load = $derived(raceBuilds({ race, accountId, characters }));
  const ordered = $derived(race.entrants.toSorted((a, b) => (a.rank ?? 99) - (b.rank ?? 99)));
  const winner = $derived(raceWinner(race));
  const hasMoods = $derived(ordered.some((entry) => entry.mood));
  const hasFinishes = $derived(ordered.some((entry) => entry.rank != null));
  const teams = $derived.by(() => {
    const ids = new Set(race.entrants.map((entry) => entry.team));

    return Array.from(ids, (team) => {
      const members = ordered.filter((entry) => entry.team === team);
      const own = members.some((entry) => entry.own);
      const trainer = own ? undefined : race.trainers?.find((row) => row.team === team);

      return {
        id: team,
        own,
        trainer,
        label: own ? teamName : opponentName(trainer, team),
        members,
        finish: averageFinish(members.map((entry) => entry.rank))
      };
    });
  });
  const hasStyles = $derived(ordered.some((entry) => entry.style != null));
  const hasGates = $derived(ordered.some((entry) => entry.gate != null));
</script>

{#snippet runner(entry: Entrant)}
  {#if !hasFinishes && entry.mood}
    <img
      class="mood"
      src={moodIcon(entry.mood)}
      alt={entry.mood + ' mood'}
      title={entry.mood + ' mood'}
      width="24"
      height="24"
    />
  {:else}
    <b
      class="place"
      class:gold={entry === winner}
      class:podium={entry.rank === 2 || entry.rank === 3}
    >
      {entry.rank ? '#' + entry.rank : '-'}
    </b>
  {/if}
  <Artwork
    src={umaPortrait(entry.card)}
    alt=""
    size="xs"
    shape="circle"
  />
  <span
    class="name"
    class:gold={entry === winner}
    title={name(entry.card)}
  >
    {name(entry.card)}
  </span>
  {#if hasStyles}
    <span class="style">
      {#if entry.style != null}
        <RunningStyle
          style={entry.style}
          icon
        />
      {:else}
        -
      {/if}
    </span>
  {/if}
  {#if hasGates}
    <span
      class="gate"
      title={entry.gate ? 'Gate ' + entry.gate : undefined}
    >
      {entry.gate ?? '-'}
    </span>
  {/if}
  {#if load}
    {@const context = entry.gate == null ? 'team ' + entry.team : 'gate ' + entry.gate}
    <Button
      size="sm"
      variant="row-accent"
      icon="enter"
      title={'Details for ' + name(entry.card) + ', ' + context}
      ariaLabel={'Details for ' + name(entry.card) + ', ' + context}
      onclick={() => (selected = entry)}
    />
  {/if}
{/snippet}

{#snippet headings()}
  <div class="column-labels table-heading">
    <span>{!hasFinishes && hasMoods ? 'Mood' : 'Place'}</span>
    <span class="runner-label">Runner</span>
    {#if hasStyles}<span class="style">Style</span>{/if}
    {#if hasGates}<span class="gate">Gate</span>{/if}
    {#if finishOrder}<span class="team">Team</span>{/if}
  </div>
{/snippet}

{#if ordered.length}
  <div
    class="positions"
    class:teams-only={teamsOnly}
    class:four-teams={teams.length === 4}
    class:ordered={finishOrder}
    class:styles={hasStyles}
    class:runaway={ordered.some((entry) => entry.style === 5)}
    class:gates={hasGates}
    class:inspectable={Boolean(load)}
  >
    {#if !teamsOnly}
      {@render headings()}
    {/if}
    {#if finishOrder}
      <ol class="finish-order">
        {#each ordered as entry}
          {@const trainer = race.trainers?.find((row) => row.team === entry.team)}
          {@const teamLabel = entry.own ? teamName : opponentName(trainer, entry.team)}
          <li class:own={entry.own}>
            {@render runner(entry)}
            <small
              class="team"
              title={teamLabel}
            >
              {teamLabel}
            </small>
          </li>
        {/each}
      </ol>
    {:else}
      {#each teams as team (team.id)}
        {@const { label, trainer, own, members, finish } = team}
        <div
          class="lineup"
          role="group"
          aria-label={label}
          class:own
        >
          <div class="team-head">
            {#if trainer}
              <TrainerIdentity
                {trainer}
                name={label}
              />
            {:else}
              <strong
                class="trainer"
                title={label}
              >
                {label}
              </strong>
            {/if}
            {#if winner?.team === team.id}
              <span class="winner gold">
                <Icon
                  name="trophy"
                  size={14}
                /> Winner
              </span>
            {/if}
            {#if hasFinishes}
              <span class="average">
                Avg. finish
                <strong>{finish ? finish.average.toFixed(1) : '-'}</strong>
                {#if finish && finish.count < members.length}
                  <small>({finish.count}/{members.length})</small>
                {/if}
              </span>
            {/if}
          </div>
          {#if teamsOnly}{@render headings()}{/if}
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
