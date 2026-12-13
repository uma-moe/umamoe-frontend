<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import RaceBadge from '@/components/game/RaceBadge.svelte';
  import type { CareerRace, GoalDay } from '../trainee-goals';

  type Props =
    { kind: 'goal'; day: GoalDay } | { kind: 'added'; race: CareerRace; action: Snippet };

  let props: Props = $props();
</script>

{#snippet raceLine(race: CareerRace, action: Snippet)}
  <div class="race-goal">
    <div class="race-name">
      {#if race.image}
        <img
          src={race.image}
          width="52"
          height="26"
          alt=""
          loading="lazy"
          onerror={(event) => event.currentTarget.setAttribute('hidden', '')}
        />
      {/if}
      {#if race.grade && race.grade !== 'Debut'}
        <RaceBadge
          presentation="inline"
          compact
          race={{ id: race.name, name: race.name, grade: race.grade }}
        />
      {:else}
        <strong>{race.name}</strong>
      {/if}
    </div>
    <span class="course">{race.course ?? ''}</span>
    <span class="fans">
      {#if race.needFans && race.needFans > 0}
        <Icon
          name="users"
          size={13}
        />
        {race.needFans.toLocaleString('en-US')}
        <span class="sr-only">fans required</span>
      {/if}
    </span>
    {@render action()}
  </div>
{/snippet}

{#if props.kind === 'goal'}
  <div class="objectives">
    {#each props.day.choices as goal, i}
      {#if i}
        <span class="alternative">or</span>
      {/if}
      {#if goal.kind === 'race'}
        {#snippet placement()}
          <strong class="placement">{goal.placement}</strong>
        {/snippet}
        {@render raceLine(goal, placement)}
      {:else}
        <div class="milestone">
          <Icon
            name={goal.kind === 'fans' ? 'users' : 'trophy'}
            size={16}
          />
          <strong>{goal.name}</strong>
        </div>
      {/if}
    {/each}
  </div>
{:else}
  {@render raceLine(props.race, props.action)}
{/if}

<style>
  @import './career-race-row.css';
</style>
