<script lang="ts">
  import { itemIcon } from '@/lib/game-assets/art-links';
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

  interface Props {
    expanded?: boolean;
    detailsOnly?: boolean;
    target: PlannerTarget;
    projection: TargetProjection;
    resources: PlannerDataBundle;
    events: TimelineRecord[];
    catalog: TimelinePickupCatalog;
    pickupCopyMemory: Map<string, number>;
    onupdate: (mutator: (target: PlannerTarget) => void) => void;
  }

  let {
    expanded = $bindable(false),
    detailsOnly = false,
    target,
    projection,
    resources,
    events,
    catalog,
    pickupCopyMemory,
    onupdate
  }: Props = $props();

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
  const multiple = $derived(goals.length > 1);
  const extraGoals = $derived(Math.max(0, goals.length - 2));
  const exchangeable = $derived(goals.some((goal) => goal.option.exchangeable));
  const usesSpark = $derived(projection.sparkCopies > 0 && exchangeable);
  const showSparkProgress = $derived(
    cardKind === 'character' && !paidOnly && !isCompleted && projection.sparkPulls > 0
  );
  const sparkLabel = $derived(
    projection.sparkCopies === 1 ? '1 spark' : projection.sparkCopies + ' sparks'
  );
  const oddsBasis = $derived.by(() => {
    if (paidOnly && projection.shortfallJewels) return 'If paid';

    const unit = projection.fundedPulls === 1 ? 'pull' : 'pulls';
    const funded = projection.shortfallJewels ? 'funded ' : '';
    return projection.fundedPulls + ' ' + funded + unit;
  });

  const rateNote = $derived.by(() => {
    if (inferred) return 'Estimated from standard rates';
    if (preliminary) return 'Preliminary rates';

    return '';
  });

  const resultSummary = $derived.by(() => {
    if (!recordedGoals) return 'Copies not recorded';
    if (recordedGoals < goals.length) return recordedGoals + '/' + goals.length + ' recorded';
    if (metGoals === goals.length) return 'All goals met';

    return metGoals + '/' + goals.length + ' goals met';
  });
</script>

<svelte:window bind:innerWidth={viewportWidth} />

<div class="pickup-details">
  {#if !detailsOnly}
    <PlannerTargetFunding
      {projection}
      {paidOnly}
    />
    {#if showSparkProgress}
      <div class="spark-progress">
        {#if goals.length && !exchangeable}
          <small>No exchange</small>
        {:else}
          {#if projection.sparkCopies > 0}
            <strong class="spark">{sparkLabel} funded</strong>
          {:else}
            {@const needed = projection.sparkPulls - projection.fundedPulls}
            <strong>{needed} {needed === 1 ? 'pull' : 'pulls'} to spark</strong>
          {/if}
          <progress
            aria-label="Funded pulls toward the first spark"
            value={Math.min(projection.fundedPulls, projection.sparkPulls)}
            max={projection.sparkPulls}
          ></progress>
        {/if}
      </div>
    {/if}
    <div class="pickup-cell">
      {#if goals.length}
        <div
          class="goal-previews"
          class:multiple
          class:recorded={hasResults}
        >
          {#each goals.slice(0, 2) as goal (goal.pickupId)}
            {@const drawChance = goal.odds?.drawProbability}
            {@const copies = goal.odds?.copiesNeededFromPulls ?? goal.desiredCopies}
            {@const copyLabel =
              goal.actualCopies === undefined
                ? requirement(goal)
                : goal.desiredCopies + ' planned, ' + goal.actualCopies + ' actual'}
            <div
              class="goal-preview"
              data-pickup-id={goal.pickupId}
            >
              <PlannerPickupArt
                option={goal.option}
                size={multiple ? 20 : 32}
              />
              <span class="goal-identity">
                <strong title={goal.option.name}>{goal.option.name}</strong>
                {#if multiple}
                  <small
                    class="goal-copies"
                    title={copyLabel}
                  >
                    <span class="sr-only">{copyLabel}</span>
                    <span aria-hidden="true">
                      {#if goal.actualCopies !== undefined}
                        {goal.actualCopies}/{copies}
                      {:else}
                        ×{copies}
                        {#if goal.odds?.crystalCopiesApplied}
                          <span class="applied-crystals">
                            + {goal.odds.crystalCopiesApplied}
                            <img
                              src={itemIcon(goal.odds.crystalKind === 'gold' ? 145 : 144)}
                              width="12"
                              height="12"
                              alt=""
                            />
                          </span>
                        {/if}
                      {/if}
                    </span>
                  </small>
                {:else}
                  <small title={copyLabel}>{copyLabel}</small>
                {/if}
              </span>
              {#if hasResults}
                {#if multiple}
                  <strong
                    class="outcome"
                    class:met={goal.met}
                  >
                    {goal.actualCopies === undefined ? '-' : resultLabel(goal)}
                  </strong>
                {/if}
              {:else}
                <span
                  class="draw-odds"
                  class:goal-chance={!multiple}
                >
                  {#if drawChance === undefined}
                    <small title="Rates unavailable">{multiple ? '-' : 'Rates unavailable'}</small>
                  {:else}
                    <strong title={rateNote || undefined}>
                      <span class="sr-only">{rateNote} Draw chance</span>
                      {rateNote ? '≈' : ''}{percent(drawChance)}
                    </strong>
                    {#if !multiple && usesSpark}
                      <small class="spark">
                        {percent(goal.odds?.probability)} with {sparkLabel}
                      </small>
                    {:else if !multiple}
                      <small>{oddsBasis}</small>
                    {/if}
                  {/if}
                </span>
              {/if}
            </div>
          {/each}
          {#if hasResults || multiple}
            <span
              class="goal-chance joint"
              title={oddsBasis}
            >
              {#if hasResults}
                <strong class:met={metGoals === goals.length}>{resultSummary}</strong>
              {:else if !ratesAvailable}
                <strong>Rates unavailable</strong>
              {:else if projection.pickupProbability === undefined}
                <strong>Odds unavailable</strong>
              {:else}
                <small>
                  {goals.length === 2 ? 'Both' : 'All ' + goals.length}
                  {#if usesSpark}
                    <span>
                      <span class="spark-prefix">with</span>
                      {sparkLabel}
                    </span>
                  {:else}
                    <span class="sr-only">in {oddsBasis}</span>
                  {/if}
                </small>
                <strong>{rateNote ? '≈' : ''}{percent(projection.pickupProbability)}</strong>
              {/if}
            </span>
          {/if}
        </div>
      {/if}
      {#if options.length > 0 || goals.length}
        <div
          class="pickup-summary"
          class:compact={goals.length > 0}
        >
          <Button
            variant="secondary"
            size="sm"
            icon={extraGoals ? undefined : 'chevron'}
            ariaLabel={'Pickup goals for ' + target.title}
            title={expanded ? 'Close pickup details' : 'Choose pickups and view detailed odds'}
            ariaExpanded={expanded}
            onclick={() => (expanded = !expanded)}
          >
            {#if extraGoals}
              <span title={extraGoals + ' more pickups'}>+{extraGoals}</span>
            {:else if !goals.length}
              <span class="goal-chance">Choose pickups</span>
            {:else}
              <span class="pickup-label">{expanded ? 'Close' : 'Edit goals'}</span>
            {/if}
          </Button>
          {#if extraGoals}
            <small
              class="more-pickups"
              title={extraGoals + ' more pickups'}
            >
              +{extraGoals}
            </small>
          {/if}
        </div>
      {:else}
        <small>No pickup data</small>
      {/if}
    </div>
  {/if}
  {#if expanded && (options.length > 0 || goals.length)}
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
