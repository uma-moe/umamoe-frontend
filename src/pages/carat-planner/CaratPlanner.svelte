<script lang="ts">
  import {
    buildTimelineRewardSummaries,
    withTimelineRewardFallbacks
  } from '@/lib/timeline/events/timeline-reward-summary';
  import { onMount, tick, untrack } from 'svelte';
  import { searchParams } from 'sv-router';
  import type { TimelineAnniversary } from '@/lib/timeline/board/timeline-layout';
  import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
  import {
    activePlan,
    buildPlannerLedger,
    clonePlanCollection,
    enabledPlannerTargets,
    findGacha,
    findMergedPlannerTarget,
    findPlannerEvent,
    findPlannerTargetEvent,
    isPlannerTargetActive,
    isPlannerTargetCompleted,
    mergeTargetIntoBanner,
    plannerTargetEvents,
    resolvePlannerPullDate,
    synchronizePlannerTargets,
    projectPlan,
    setTimelineEvent,
    type CaratPlan,
    type CaratPlanCollection
  } from '@/lib/carat-planner/carat-planner';
  import { compactPlannerCollectionResourceState } from '@/lib/carat-planner/persistence/planner-resource-state';
  import { reconcileIncomePreset } from '@/lib/carat-planner/income/planner-income-presets';
  import { buildPlannerIncomeGroups, summarizePlannerIncome } from './income/planner-income-view';
  import {
    timelineDisplayTitle,
    type TimelinePickupCatalog
  } from '@/lib/timeline/events/timeline-pickups';
  import type { TimelinePreliminarySummary } from '@/lib/timeline/prediction/timeline-prediction-types';
  import { plannerUsingCache } from './planner-resource-repository';
  import { PlannerResources } from './planner-resources.svelte';
  import { withCurrentPlan } from './planner-collection';
  import { plannerCloudSync, startPlannerCloudSync } from './planner-state';
  import PlannerBannerPicker from './PlannerBannerPicker.svelte';
  import PlannerManager from './manager/PlannerManager.svelte';
  import PlannerSetup from './setup/PlannerSetup.svelte';
  import PlannerForecastChart, {
    loadForecastPrefs,
    type PlannerForecastPlacement
  } from './forecast/PlannerForecastChart.svelte';
  import PlannerPullPlan from './goals/PlannerPullPlan.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';

  interface Props {
    active?: boolean;
    events: TimelineRecord[];
    anniversaries?: TimelineAnniversary[];
    catalog: TimelinePickupCatalog;
    preliminary?: TimelinePreliminarySummary | null;
    preliminaryEvents?: TimelineRecord[];
    onopenpreliminary?: () => void;
    collection: CaratPlanCollection;
    onchange: (collection: CaratPlanCollection) => void;
    saveError: string;
  }

  let {
    active = true,
    events,
    anniversaries = [],
    catalog,
    preliminary = null,
    preliminaryEvents = [],
    onopenpreliminary,
    collection = $bindable(),
    onchange,
    saveError
  }: Props = $props();

  const loader: PlannerResources = new PlannerResources(
    () => targetEvents,
    () => targetResourceKey
  );

  let eventSearch = $state('');
  let handledBanner = '';
  let importError = $state('');
  let cloudStatus = $state(plannerCloudSync.currentStatus());
  let forecastPlacement = $state<PlannerForecastPlacement>(loadForecastPrefs().placement);
  let pullPlan: PlannerPullPlan;
  let highlightedTargetId = $state('');
  let highlightTimer: ReturnType<typeof setTimeout> | undefined;

  const resources = $derived(loader.bundle);
  const rewardResource = $derived(resources.rewards);
  const effectiveRewards = $derived(withTimelineRewardFallbacks(rewardResource, events));
  const incomeGroups = $derived(
    buildPlannerIncomeGroups(
      resources.income.rules,
      resources.rewards.competitive_variants ?? [],
      events,
      resources.rewards.global_reward_comparison
    )
  );

  const rewardSummaries = $derived(buildTimelineRewardSummaries(rewardResource, events));
  const plan = $derived(
    synchronizePlannerTargets(activePlan(collection), events, resources.gachas)
  );

  const completedActiveTargetIds = $derived(
    new Set(
      enabledPlannerTargets(plan)
        .filter(
          (target) =>
            isPlannerTargetActive(target, plan.projectionStartDate) &&
            isPlannerTargetCompleted(
              target,
              findGacha(target, resources),
              resources.supportCardRarities
            )
        )
        .map((target) => target.id)
    )
  );

  // Pull counts, goals and current balances spend income; they do not rebuild it.
  const ledgerKey = $derived(
    JSON.stringify([
      plan.projectionStartDate,
      plan.enabledIncomeRuleIds,
      plan.enabledRewardIds,
      plan.disabledRewardIds,
      plan.disabledEventIds,
      plan.scenarioSelections,
      plan.variableRewardSelections,
      plan.customIncome,
      enabledPlannerTargets(plan)
        .filter((target) => !completedActiveTargetIds.has(target.id))
        .map((target) => resolvePlannerPullDate(target))
        .filter((date) => date >= plan.projectionStartDate)
        .sort()
    ])
  );

  const incomeResource = $derived(resources.income);
  const coreResource = $derived(resources.core);
  const ledger = $derived.by(() => {
    const dates = JSON.parse(ledgerKey).at(-1) as string[];
    const bundle = {
      core: coreResource,
      income: incomeResource,
      rewards: effectiveRewards,
      timelineEvents: events
    };

    return untrack(() =>
      buildPlannerLedger(plan, bundle, dates.at(-1) ?? plan.projectionStartDate, dates)
    );
  });

  const effectiveBundle = $derived({
    ...resources,
    rewards: effectiveRewards,
    timelineEvents: events
  });

  const projection = $derived(projectPlan(plan, effectiveBundle, ledger));

  const projectionByTarget = $derived(
    new Map(projection.targets.map((item) => [item.targetId, item]))
  );

  const targetEvents = $derived(plannerTargetEvents(activePlan(collection), events));
  const targetResourceKey = $derived(
    JSON.stringify({
      planId: collection.activePlanId,
      version: loader.version,
      events: targetEvents
    })
  );

  const activeTargets = $derived(enabledPlannerTargets(plan));
  const preliminaryById = $derived(new Map(preliminaryEvents.map((event) => [event.id, event])));
  const plannedPreliminaryTargets = $derived(
    activeTargets.filter((target) =>
      preliminaryById.has(findPlannerTargetEvent(target, events)?.id ?? target.eventId)
    )
  );
  const mergedTargetsInPlan = $derived.by(() => {
    const matches: { targetId: string; oldTitle: string; mergedInto: TimelineRecord }[] = [];
    for (const target of activeTargets) {
      if (findPlannerTargetEvent(target, events)) continue;
      const merged = findMergedPlannerTarget(target, preliminaryEvents);
      if (merged) {
        matches.push({
          targetId: target.id,
          oldTitle: target.title,
          mergedInto: merged.destination
        });
      }
    }
    return matches;
  });

  function switchMergedTarget(oldTargetId: string, destination: TimelineRecord): void {
    const summary = rewardSummaries.get(destination.id);
    publish(
      mergeTargetIntoBanner(
        withCurrentPlan(collection, plan),
        oldTargetId,
        {
          ...destination,
          plannerRewardAvailable:
            destination.plannerRewardAvailable || Boolean(summary && summary.mode !== 'placement')
        },
        loader.ready ? effectiveRewards : undefined
      )
    );
  }
  const addedEventIds = $derived(
    new Set([
      ...activeTargets.flatMap((target) => {
        const matched = findPlannerTargetEvent(target, events);
        return matched && matched.id !== target.eventId
          ? [target.eventId, matched.id]
          : [target.eventId];
      }),
      ...plan.enabledRewardEventIds.filter((id) => !plan.disabledEventIds.includes(id))
    ])
  );

  const incomeProjection = $derived.by(() => {
    const dates = JSON.parse(ledgerKey).at(-1) as string[];
    const through =
      dates.at(-1) ??
      new Date(new Date(plan.projectionStartDate + 'T00:00:00Z').getTime() + 29 * 86_400_000)
        .toISOString()
        .slice(0, 10);

    const bundle = {
      core: coreResource,
      income: incomeResource,
      rewards: effectiveRewards,
      timelineEvents: events
    };

    const entries = dates.length
      ? ledger
      : untrack(() => buildPlannerLedger(plan, bundle, through, []));

    return { ...summarizePlannerIncome(entries), through, preview: !dates.length };
  });

  function publish(next: CaratPlanCollection): void {
    collection = loader.ready
      ? compactPlannerCollectionResourceState(
          next,
          { ...resources, rewards: effectiveRewards },
          events
        )
      : next;

    onchange(collection);
  }

  function commit(mutator: (value: CaratPlan) => void): void {
    const next = clonePlanCollection(withCurrentPlan(collection, plan));
    const value = activePlan(next);
    mutator(value);
    value.updatedAt = new Date().toISOString();
    publish(next);
  }

  function addEvent(event: TimelineRecord): void {
    if (event.plannerRewardAvailable && (loader.loading || !loader.ready)) return;
    const summary = rewardSummaries.get(event.id);
    publish(
      setTimelineEvent(
        withCurrentPlan(collection, plan),
        {
          ...event,
          plannerRewardAvailable:
            event.plannerRewardAvailable || Boolean(summary && summary.mode !== 'placement')
        },
        true,
        effectiveRewards
      )
    );

    const added = activeTargets.find((target) => target.eventId === event.id);
    if (added) pullPlan?.revealTarget(added);

    eventSearch = '';
  }

  function removeTarget(id: string): void {
    const target = plan.targets.find((item) => item.id === id);
    if (!target) return;
    const event = events.find((item) => item.id === target.eventId) ?? {
      id: target.eventId,
      title: target.title,
      eventType: `${target.bannerKind}_banner`,
      plannerRewardAvailable: plan.enabledRewardEventIds.includes(target.eventId)
    };

    publish(
      setTimelineEvent(
        withCurrentPlan(collection, plan),
        {
          ...event,
          plannerRewardAvailable:
            event.plannerRewardAvailable || plan.enabledRewardEventIds.includes(event.id)
        },
        false
      )
    );
  }

  $effect(() => {
    if (loader.ready) {
      const compacted = compactPlannerCollectionResourceState(
        collection,
        { ...resources, rewards: effectiveRewards },
        events
      );

      if (JSON.stringify(compacted) !== JSON.stringify(collection))
        untrack(() => publish(compacted));
    }
  });

  $effect(() => {
    if (!loader.ready || !plan.resourceDefaultsApplied) return;
    const next = clonePlanCollection(collection);
    const groups = Object.fromEntries(
      incomeGroups.map((group) => [group.id, group.options.map((option) => option.value)])
    );

    if (
      reconcileIncomePreset(
        activePlan(next),
        groups,
        effectiveRewards.rewards,
        resources.rewards.competitive_variants ?? []
      )
    )
      untrack(() => publish(next));
  });

  $effect(() => {
    if (loader.ready && !plan.resourceDefaultsApplied)
      untrack(() =>
        commit((value) => {
          value.enabledIncomeRuleIds = resources.income.rules
            .filter((rule) => rule.default_enabled && !rule.scenario_group)
            .map((rule) => rule.id);
          for (const rule of resources.income.rules.filter(
            (item) => item.default_enabled && item.scenario_group && item.scenario_option
          ))
            if (!value.scenarioSelections[rule.scenario_group!])
              value.scenarioSelections[rule.scenario_group!] = rule.scenario_option!;
          value.resourceDefaultsApplied = true;
        })
      );
    const key = targetResourceKey;
    if (loader.ready && loader.needsGachas(key)) untrack(() => void loader.loadTargetGachas(key));
  });

  $effect(() => {
    if (!active) {
      handledBanner = '';
      return;
    }

    const requested = searchParams.toURLSearchParams().get('banner')?.trim() ?? '';
    const event = findPlannerEvent(requested, events);
    if (event && (!event.plannerRewardAvailable || loader.ready))
      untrack(() => {
        if (requested !== handledBanner) {
          handledBanner = requested;
          addEvent(event);
        }
      });
  });

  $effect(() => {
    if (loader.ready) untrack(startPlannerCloudSync);
  });

  async function focusTargetRow(targetId: string) {
    const target = activeTargets.find((item) => item.id === targetId);
    if (!target) return;

    pullPlan.revealTarget(target);
    highlightedTargetId = targetId;
    clearTimeout(highlightTimer);
    highlightTimer = setTimeout(() => {
      if (highlightedTargetId === targetId) highlightedTargetId = '';
    }, 1600);

    await tick();
    if (highlightedTargetId !== targetId) return;

    const safeId =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(targetId)
        : targetId.replace(/["\\]/g, '\\$&');

    const row = document.querySelector<HTMLElement>(`[data-target-id="${safeId}"]`);
    if (!row) return;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  onMount(() => {
    const stopRewards = loader.watchRewards();
    const unsubscribe = plannerCloudSync.subscribe((status) => {
      cloudStatus = status;
    });

    void loader.load();
    return () => {
      clearTimeout(highlightTimer);
      loader.destroy();
      stopRewards();
      unsubscribe();
    };
  });
</script>

<section class="planner">
  {#if $plannerUsingCache}
    <p
      class="resource-status"
      role="status"
    >
      Using saved planner data while the resource service is unavailable. Updates will retry
      automatically.
    </p>
  {/if}
  <section
    class="workbench-panel"
    aria-label="Planner controls and projection"
  >
    <PlannerManager
      {active}
      {collection}
      {plan}
      {saveError}
      {cloudStatus}
      bind:importError
      onpublish={publish}
      oncommit={commit}
    >
      <PlannerBannerPicker
        {events}
        projectionStart={plan.projectionStartDate}
        {addedEventIds}
        rewardsUnavailable={loader.loading || !loader.ready}
        bind:query={eventSearch}
        onadd={addEvent}
      />
    </PlannerManager>
    <PlannerSetup
      {projection}
      {plan}
      {events}
      {resources}
      {effectiveRewards}
      {incomeGroups}
      income={incomeProjection}
      loading={loader.loading}
      oncommit={commit}
    />
  </section>
  {#if cloudStatus.kind === 'reverted'}
    <div
      class="resource-status error"
      role="alert"
    >
      <Icon name="refresh" />
      <span>{cloudStatus.label}</span>
    </div>
  {/if}
  {#if importError}
    <div
      class="resource-status error"
      role="alert"
    >
      <Icon name="warning" />
      <span>
        <strong>Plan could not be imported</strong>
        {importError}
      </span>
    </div>
  {/if}
  {#if loader.loading || loader.gachasLoading}
    <div
      class="resource-status"
      role="status"
    >
      <Spinner
        label="Loading planner data"
        size={20}
      />
      <span>Loading rates, rewards, and income data…</span>
    </div>
  {:else if loader.error}
    <div
      class="resource-status error"
      role="alert"
    >
      <Icon name="warning" />
      <span>
        <strong>Some planner data is unavailable</strong>
        {loader.error}
      </span>
      <Button
        size="sm"
        variant="secondary"
        onclick={() => loader.load(true)}
      >
        Retry
      </Button>
    </div>
  {/if}
  {#if preliminary && preliminaryEvents.length}
    <section class="planner-preliminary-alert">
      <div class="preliminary-alert-head">
        <span class="preliminary-alert-title">
          <Icon
            name="warning"
            size={14}
          />
          <strong>
            {plannedPreliminaryTargets.length || mergedTargetsInPlan.length
              ? 'Preliminary confirmed banners in your plan'
              : 'Preliminary confirmed banners'}
          </strong>
          <span class="preliminary-alert-sub">
            Dates, merged pickups, rates, and free pulls are still subject to change by Cygames.
          </span>
        </span>
        {#if onopenpreliminary}
          <Button
            size="sm"
            variant="secondary"
            onclick={onopenpreliminary}
          >
            View all ({preliminaryEvents.length})
          </Button>
        {/if}
      </div>
      {#if mergedTargetsInPlan.length}
        <div class="merged-target-alerts">
          {#each mergedTargetsInPlan as item (item.targetId)}
            <div class="merged-target-row">
              <span>
                {`Saved target ${item.oldTitle} was merged into ${timelineDisplayTitle(item.mergedInto)} in preliminary data.`}
              </span>
              <Button
                size="sm"
                variant="secondary"
                onclick={() => switchMergedTarget(item.targetId, item.mergedInto)}
              >
                Switch to merged banner
              </Button>
            </div>
          {/each}
        </div>
      {/if}
    </section>
  {/if}
  {#if activeTargets.length && forecastPlacement === 'above'}
    <PlannerForecastChart
      {plan}
      bundle={effectiveBundle}
      {projection}
      {events}
      {anniversaries}
      placement={forecastPlacement}
      onplacementchange={(next) => (forecastPlacement = next)}
      onselecttarget={focusTargetRow}
    />
  {/if}
  <PlannerPullPlan
    bind:this={pullPlan}
    {plan}
    {activeTargets}
    {projectionByTarget}
    {resources}
    {events}
    {anniversaries}
    {catalog}
    {preliminary}
    {highlightedTargetId}
    {onopenpreliminary}
    onswitchmerged={switchMergedTarget}
    oncommit={commit}
    onremove={removeTarget}
  />
  {#if activeTargets.length && forecastPlacement === 'below'}
    <PlannerForecastChart
      {plan}
      bundle={effectiveBundle}
      {projection}
      {events}
      {anniversaries}
      placement={forecastPlacement}
      onplacementchange={(next) => (forecastPlacement = next)}
      onselecttarget={focusTargetRow}
    />
  {/if}
</section>

<style>
  @import './carat-planner.css';
</style>
