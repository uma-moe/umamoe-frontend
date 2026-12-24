<script lang="ts">
  import { isPaidBanner, plannerCardKind } from '@/lib/carat-planner/gacha/planner-paid-banners';
  import { selectBannerPickLimit } from '@/lib/carat-planner/gacha/planner-select-banners';
  import {
    findGacha,
    type PlannerDataBundle,
    type PlannerTarget,
    type TargetProjection
  } from '@/lib/carat-planner/carat-planner';
  import type { TimelinePickupCatalog } from '@/lib/timeline/events/timeline-pickups';
  import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
  import {
    oddsLabel,
    percent,
    plannerGoalOptions,
    plannerGoalViews,
    requirement,
    resultLabel
  } from './planner-goal-view';
  import PlannerGoalEditor from './PlannerGoalEditor.svelte';
  import PlannerGoalOdds from './PlannerGoalOdds.svelte';
  import PlannerPickupArt from './PlannerPickupArt.svelte';
  import PlannerTargetFunding from './row/PlannerTargetFunding.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';

  interface Props {
    target: PlannerTarget;
    projection: TargetProjection;
    resources: PlannerDataBundle;
    events: TimelineRecord[];
    catalog: TimelinePickupCatalog;
    pickupCopyMemory: Map<string, number>;
    onupdate: (mutator: (target: PlannerTarget) => void) => void;
  }

  let { target, projection, resources, events, catalog, pickupCopyMemory, onupdate }: Props =
    $props();

  let expanded = $state(false);
  let pickupSearch = $state('');
  let viewportWidth = $state<number>();

  const gacha = $derived(findGacha(target, resources));
  const paidOnly = $derived(isPaidBanner(target, gacha));
  const cardKind = $derived(plannerCardKind(target, gacha));
  const stepUp = $derived(gacha?.step_up);
  const pickLimit = $derived(selectBannerPickLimit(gacha));
  const options = $derived(plannerGoalOptions(target, gacha, cardKind, events, catalog));
  const goals = $derived(plannerGoalViews(target, stepUp, options, projection));
  const isCompleted = $derived(Boolean(projection.completed));
  const recordedGoals = $derived(goals.filter((goal) => goal.actualCopies !== undefined).length);
  const hasResults = $derived(isCompleted || recordedGoals > 0);
  const metGoals = $derived(goals.filter((goal) => goal.met).length);
  const ratesAvailable = $derived(
    goals.length > 0 && goals.every((goal) => goal.odds?.pickupRate !== undefined)
  );

  const inferred = $derived(gacha?.rates_confidence === 'inferred_standard');
  const preliminary = $derived(
    gacha?.provenance === 'global_early_master' || gacha?.confidence === 'preliminary'
  );
  const totalLabel = $derived.by(() => {
    if (!goals.length) return 'Pickups';

    if (hasResults) {
      if (!recordedGoals) return 'Copies not recorded';
      if (recordedGoals < goals.length) return recordedGoals + '/' + goals.length + ' recorded';
      if (metGoals === goals.length) return 'All goals met';

      return metGoals + '/' + goals.length + ' goals met';
    }

    return ratesAvailable ? percent(projection.pickupProbability) : 'Rates unavailable';
  });

  const oddsLabelDetail = $derived.by(() => {
    if (hasResults || !ratesAvailable) return '';
    if (inferred) return 'Estimated';
    if (preliminary) return 'Preliminary';
    if (projection.sparkCopies) {
      return projection.sparkCopies + (projection.sparkCopies === 1 ? ' spark' : ' sparks');
    }

    return 'All goals';
  });
</script>

<svelte:window bind:innerWidth={viewportWidth} />

<div class="pickup-details">
  <PlannerTargetFunding
    {projection}
    {paidOnly}
  />
  <div class="pickup-summary">
    <Button
      variant="secondary"
      size="sm"
      ariaLabel={'Pickup goals for ' + target.title}
      ariaExpanded={expanded}
      onclick={() => (expanded = !expanded)}
    >
      <span
        class="goal-chance"
        class:strong={hasResults
          ? goals.length > 0 && metGoals === goals.length
          : (projection.pickupProbability ?? 0) >= 0.5}
      >
        {#if oddsLabelDetail}
          <small>{oddsLabelDetail}</small>
        {/if}
        <strong>{totalLabel}</strong>
      </span>
      <Icon
        name="chevron"
        size={16}
      />
    </Button>
  </div>
  {#if goals.length}
    <div class="goal-previews">
      <small>Pickups</small>
      {#each goals.slice(0, 3) as goal (goal.pickupId)}
        <span class="goal-preview">
          <PlannerPickupArt
            option={goal.option}
            size={30}
            fallbackImage={target.imagePath}
          />
          <span>
            <span>{goal.option.name}</span>
            <small>
              {#if goal.actualCopies !== undefined}
                {goal.desiredCopies} planned,
                <strong class="actual-copies">
                  {goal.actualCopies} actual
                </strong>
              {:else}
                {requirement(goal)}
              {/if}
            </small>
          </span>
          <b
            class:met={hasResults && goal.met}
            aria-label={hasResults
              ? `${goal.option.name}: ${resultLabel(goal)}`
              : oddsLabel(goal.option.name, goal.odds)}
          >
            {hasResults
              ? goal.actualCopies === undefined
                ? '-'
                : resultLabel(goal)
              : percent(goal.odds?.probability)}
          </b>
        </span>
      {/each}
      {#if goals.length > 3}
        <small class="more-desktop">+{goals.length - 3} more</small>
      {/if}
      {#if goals.length > 1}
        <small class="more-mobile">+{goals.length - 1} more</small>
      {/if}
    </div>
  {/if}

  {#if expanded}
    <div class="goal-workspace">
      <PlannerGoalEditor
        {target}
        {options}
        {goals}
        {stepUp}
        {pickLimit}
        {cardKind}
        {inferred}
        {preliminary}
        {hasResults}
        {pickupCopyMemory}
        bind:pickupSearch
        {onupdate}
      />
      {#if goals.length}
        <PlannerGoalOdds
          {projection}
          {gacha}
          {resources}
          {goals}
          {cardKind}
          {paidOnly}
          {hasResults}
          {ratesAvailable}
          {viewportWidth}
        />
      {/if}
    </div>
  {/if}
</div>

<style>
  @import './planner-target-goals.css';
</style>
