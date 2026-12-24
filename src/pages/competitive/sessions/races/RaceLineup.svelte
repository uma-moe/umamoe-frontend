<script
  module
  lang="ts"
>
  interface Margin {
    title: string;
    text: string;
    passed: boolean;
  }

  interface LineupRunner {
    index?: number;
    cardId?: number;
    name: string;
    place?: number;
    inspect?: () => void;
    spurt?: Margin;
    survival?: Margin;
  }

  export interface RaceLineupTeam {
    own: boolean;
    label: string;
    color?: string;
    runners: LineupRunner[];
  }
</script>

<script lang="ts">
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import Artwork from '@/components/game/Artwork.svelte';
  import { portrait } from '@/pages/competitive/analysis-view';

  interface Props {
    teams: RaceLineupTeam[];
    grouped?: boolean;
    compact?: boolean;
    largeField?: boolean;
    detailed?: boolean;
    fit?: boolean;
  }

  let {
    teams,
    grouped = true,
    compact = false,
    largeField = false,
    detailed = false,
    fit = false
  }: Props = $props();

  const largestGroup = $derived(Math.max(1, ...teams.map((team) => team.runners.length)));
</script>

{#snippet face(runner: LineupRunner, podium: boolean)}
  <Artwork
    src={portrait(runner.cardId)}
    shape={fit ? 'circle' : 'square'}
    alt=""
    size="xs"
  />
  {#if !fit && podium && runner.place !== undefined}
    <b class="race-place race-place-{runner.place}">{ordinalPlace(runner.place)}</b>
  {/if}
{/snippet}

{#snippet margin(label: string, value: Margin)}
  <span
    class="hp-margin"
    class:passed={value.passed}
    title={value.title}
  >
    <span class="hp-label">{label}</span>
    <b>{value.text}</b>
  </span>
{/snippet}

<span
  class="race-groups"
  class:teams={grouped}
  class:large-field={largeField}
  class:compact
  class:detailed
  class:fit
  style:--group-count={teams.length}
  style:--group-size={largestGroup}
>
  {#each teams as team, teamIndex (teamIndex)}
    <span
      class="race-group"
      class:won={team.runners.some((runner) => runner.place === 1)}
      class:own={team.own}
      style:--team={team.color}
      title={team.label}
    >
      {#if team.own && !fit}
        <span
          class="own-tag"
          aria-hidden="true"
        >
          {team.label}
        </span>
      {/if}
      {#each team.runners as runner, runnerIndex (runner.index ?? runnerIndex)}
        {@const place = runner.place}
        {@const podium = place !== undefined && place >= 1 && place <= 3}
        {@const title = runner.name + (place === undefined ? '' : ', ' + ordinalPlace(place))}
        <span class="race-entry">
          {#if runner.inspect}
            <button
              type="button"
              class="race-runner"
              data-place={place}
              class:podium
              aria-label={'Inspect ' + runner.name + ' build'}
              {title}
              onclick={runner.inspect}
            >
              {@render face(runner, podium)}
            </button>
          {:else}
            <span
              class="race-runner"
              data-place={place}
              class:podium
              role="img"
              aria-label="{team.label}, {title}"
              {title}
            >
              {@render face(runner, podium)}
            </span>
          {/if}
          {#if detailed && (runner.spurt || runner.survival)}
            <span class="hp-margins">
              {#if runner.spurt}
                {@render margin('Spurt', runner.spurt)}
              {/if}
              {#if runner.survival}
                {@render margin('Survival', runner.survival)}
              {/if}
            </span>
          {/if}
        </span>
      {/each}
    </span>
  {/each}
</span>

<style>
  @import './race-lineup.css';
</style>
