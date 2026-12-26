<script lang="ts">
  import { itemIcon } from '@/lib/game-assets/art-links';
  import Icon from '@/components/Icon.svelte';
  import {
    plannerPickupGoals,
    plannerTargetGoalRequirements,
    type PlannerDataBundle,
    type PlannerGachaEntry
  } from '@/lib/carat-planner/carat-planner';
  import type { PlannerPullTargetItem } from '@/lib/carat-planner/presentation/planner-presentation';
  import PlannerPickupArt from '../PlannerPickupArt.svelte';
  import type { PlannerGoalOption } from '../planner-goal-view';

  interface Props {
    history: PlannerPullTargetItem;
    displayTitle: string;
    bannerDates: string;
    gacha?: PlannerGachaEntry;
    pickupOptions: PlannerGoalOption[];
    allGoalsMet: boolean;
    supportCardRarities: PlannerDataBundle['supportCardRarities'];
  }

  let {
    history,
    displayTitle,
    bannerDates,
    gacha,
    pickupOptions,
    allGoalsMet,
    supportCardRarities
  }: Props = $props();

  const target = $derived(history.target);
  const goals = $derived.by(() => {
    if (!gacha?.step_up && !plannerPickupGoals(target).length) return [];

    return plannerTargetGoalRequirements(target, gacha, supportCardRarities).map((goal) => ({
      ...goal,
      option: pickupOptions.find((option) => option.pickupId === goal.pickupId),
      actual: target.actualCopies?.[goal.key]
    }));
  });

  const completed = $derived(allGoalsMet || Boolean(target.pullCompleted));
  const recorded = $derived(goals.filter((goal) => goal.actual !== undefined).length);
  const result = $derived.by(() => {
    if (allGoalsMet) return 'All goals met';

    if (completed && recorded === goals.length && recorded > 0) {
      const met = goals.filter(
        (goal) => goal.actual !== undefined && goal.actual >= goal.requiredCopies
      ).length;
      return met + '/' + goals.length + ' goals met';
    }

    if (completed) return 'Completed';
    if (history.past) return 'Before plan start';
    if (recorded) return recorded + '/' + goals.length + ' recorded';

    return 'In progress';
  });

  const difference = $derived(
    target.actualPulls === undefined ? undefined : target.plannedPulls - target.actualPulls
  );
  const pullDate = $derived.by(() => {
    const date = new Date(history.date + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime())) return '-';

    return date.toLocaleDateString('en', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC'
    });
  });
</script>

<div class="history-goals">
  {#each goals.slice(0, 2) as goal (goal.key)}
    {@const name = goal.option?.name ?? displayTitle}
    {@const crystals = goal.desiredCopies - goal.requiredCopies}
    <div
      class="history-pickup"
      title={name +
        ', ' +
        (goal.actual ?? 'unrecorded') +
        ' actual / ' +
        goal.requiredCopies +
        ' required copies'}
    >
      {#if goal.option}
        <PlannerPickupArt
          option={goal.option}
          size={goals.length > 1 ? 20 : 32}
        />
      {/if}
      <strong>{name}</strong>
      <small class:met={goal.actual !== undefined && goal.actual >= goal.requiredCopies}>
        <span class="sr-only">
          {goal.desiredCopies} planned, {goal.actual ?? 'unrecorded'} actual copies{crystals
            ? ', ' + crystals + ' planned uncaps'
            : ''}
        </span>
        <span aria-hidden="true">
          {#if goal.actual !== undefined}
            {goal.actual}/{goal.requiredCopies}
          {:else}
            ×{goal.requiredCopies}
          {/if}
          {#if crystals}
            +{crystals}
            <img
              src={itemIcon(supportCardRarities?.[goal.key] === 2 ? 145 : 144)}
              width="14"
              height="14"
              alt=""
            />
          {/if}
        </span>
      </small>
    </div>
  {:else}
    <strong
      class="fallback-title"
      title={displayTitle}
    >
      {displayTitle}
    </strong>
  {/each}
  {#if goals.length > 2}
    <small class="more">+{goals.length - 2}</small>
  {/if}
</div>
<time
  datetime={history.date}
  title={bannerDates}
>
  {pullDate}
</time>
<div
  class="history-status"
  class:met={allGoalsMet}
>
  <Icon
    name={completed ? 'check' : 'timeline'}
    size={15}
  />
  <strong>{result}</strong>
</div>
<div class="history-pulls">
  {#if difference === undefined}
    <strong>{target.plannedPulls.toLocaleString()} planned</strong>
    <small>Not recorded</small>
  {:else}
    <strong title={target.actualPulls + ' actual / ' + target.plannedPulls + ' planned pulls'}>
      <span class="sr-only">Actual / planned pulls</span>
      {target.actualPulls?.toLocaleString()} / {target.plannedPulls.toLocaleString()}
      <span class="unit">pulls</span>
    </strong>
    <small
      class="result-delta"
      class:met={completed && difference > 0}
      class:over={difference < 0}
    >
      {#if difference === 0}
        As planned
      {:else}
        {Math.abs(difference).toLocaleString()}
        {Math.abs(difference) === 1 ? 'pull' : 'pulls'}
        {#if difference < 0}
          over plan
        {:else if completed}
          saved
        {:else}
          under plan
        {/if}
      {/if}
    </small>
  {/if}
</div>

<style>
  @import './planner-history-summary.css';
</style>
