<script
  module
  lang="ts"
>
  const ERA_MODE_STORAGE_KEY = 'carat-planner-era-mode-v1';
  const markerDateFormatter = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });

  function loadEraMode(): PlannerEraMode {
    try {
      const value = localStorage.getItem(ERA_MODE_STORAGE_KEY);
      if (value === 'anniversary' || value === 'scenario' || value === 'both') return value;
    } catch {
      // Ignore storage access errors in restricted contexts.
    }

    return 'both';
  }

  function saveEraMode(mode: PlannerEraMode): void {
    try {
      localStorage.setItem(ERA_MODE_STORAGE_KEY, mode);
    } catch {
      // View preferences are optional when browser storage is disabled or full.
    }
  }
</script>

<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import LazyContent from '@/components/LazyContent.svelte';
  import type { TimelineAnniversary } from '@/lib/timeline/board/timeline-layout';
  import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
  import {
    enabledPlannerTargets,
    findGacha,
    isPlannerTargetActive,
    isPlannerTargetCompleted,
    type CaratPlan,
    type PlannerDataBundle,
    type PlannerTarget,
    type TargetProjection
  } from '@/lib/carat-planner/carat-planner';
  import {
    plannerAnniversaryMilestones,
    plannerEraSummaries,
    plannerPullPlanItems,
    plannerScenarioMilestones,
    type PlannerEraMode,
    type PlannerPullPlanItem,
    type PlannerPullTargetItem
  } from '@/lib/carat-planner/presentation/planner-presentation';
  import { isPaidBanner, plannerCardKind } from '@/lib/carat-planner/gacha/planner-paid-banners';
  import type { TimelinePickupCatalog } from '@/lib/timeline/events/timeline-pickups';
  import type { TimelinePreliminarySummary } from '@/lib/timeline/prediction/timeline-prediction-types';
  import PlannerTargetRow from './row/PlannerTargetRow.svelte';
  import Icon from '@/components/Icon.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';

  type BannerType = 'character' | 'support' | 'combined';

  interface Props {
    plan: CaratPlan;
    activeTargets: PlannerTarget[];
    projectionByTarget: Map<string, TargetProjection>;
    resources: PlannerDataBundle;
    events: TimelineRecord[];
    anniversaries?: TimelineAnniversary[];
    catalog: TimelinePickupCatalog;
    preliminary?: TimelinePreliminarySummary | null;
    highlightedTargetId?: string;
    onopenpreliminary?: () => void;
    onswitchmerged?: (oldTargetId: string, destination: TimelineRecord) => void;
    oncommit: (mutator: (plan: CaratPlan) => void) => void;
    onremove: (id: string) => void;
  }

  let {
    plan,
    activeTargets,
    projectionByTarget,
    resources,
    events,
    anniversaries = [],
    catalog,
    preliminary = null,
    highlightedTargetId = '',
    onopenpreliminary,
    onswitchmerged,
    oncommit,
    onremove
  }: Props = $props();

  const pickupCopyMemory = new Map<string, number>();

  let bannerType = $state<BannerType>('combined');
  let eraMode = $state<PlannerEraMode>(loadEraMode());
  let settingsOpen = $state(false);
  let selectedEraId = $state('');
  let editingUpcomingIds = $state(new Set<string>());
  let editingArchivedIds = $state(new Set<string>());
  let completedOpen = $state(false);

  const anniversaryMilestones = $derived(plannerAnniversaryMilestones(events, anniversaries));
  const scenarioMilestones = $derived(plannerScenarioMilestones(events));
  const showEraMode = $derived(anniversaryMilestones.length > 0 && scenarioMilestones.length > 0);

  const completedTargetIds = $derived(
    new Set(
      activeTargets
        .filter((target) => {
          if (editingUpcomingIds.has(target.id)) return false;
          if (editingArchivedIds.has(target.id)) return true;
          const projected = projectionByTarget.get(target.id);
          if (projected) return Boolean(projected.completed);
          return isPlannerTargetCompleted(
            target,
            findGacha(target, resources),
            resources.supportCardRarities
          );
        })
        .map((target) => target.id)
    )
  );

  const pullItems = $derived(
    plannerPullPlanItems(plan, events, undefined, {
      mode: eraMode,
      anniversaries,
      includeTarget: bannerType === 'combined' ? undefined : matchesBannerType,
      completedTargetIds
    })
  );

  const upcomingItems = $derived(
    pullItems.filter((item) => item.kind !== 'target' || (!item.past && !item.completed))
  );

  const archivedTargets = $derived(
    pullItems.filter(
      (item): item is PlannerPullTargetItem =>
        item.kind === 'target' && (item.past || item.completed)
    )
  );

  const upcomingTargetCount = $derived(
    upcomingItems.filter((item) => item.kind === 'target').length
  );

  const completedCount = $derived(archivedTargets.filter((item) => item.completed).length);
  const pastOnlyCount = $derived(
    archivedTargets.filter((item) => !item.completed && item.past).length
  );

  const eraSummaries = $derived(plannerEraSummaries(pullItems, projectionByTarget));
  const eraSummaryById = $derived(new Map(eraSummaries.map((era) => [era.id, era])));
  const activeEraId = $derived(
    eraSummaries.some((era) => era.id === selectedEraId) ? selectedEraId : ''
  );

  const visibleUpcomingItems = $derived(
    !activeEraId
      ? upcomingItems
      : upcomingItems.filter((item) =>
          item.kind === 'target' ? item.eraId === activeEraId : item.id === activeEraId
        )
  );

  const upcomingExtras = $derived(extraHeading(visibleUpcomingItems));
  const archivedExtras = $derived(extraHeading(archivedTargets));

  const eraFilterOptions = $derived([
    {
      value: '',
      label: `All eras (${upcomingTargetCount})`
    },
    ...eraSummaries.map((era) => ({
      value: era.id,
      label: `${era.label} (${era.bannerCount})`
    }))
  ]);

  const targetCountLabel = $derived.by(() => {
    if (!archivedTargets.length) {
      return `${upcomingTargetCount} ${upcomingTargetCount === 1 ? 'banner' : 'banners'}`;
    }

    const parts = [`${upcomingTargetCount} upcoming`];
    if (completedCount) parts.push(`${completedCount} completed`);
    if (pastOnlyCount) parts.push(`${pastOnlyCount} past`);
    return parts.join(', ');
  });

  const archivedSummaryLabel = $derived.by(() => {
    const parts: string[] = [];
    if (completedCount) parts.push(`${completedCount} completed`);
    if (pastOnlyCount) parts.push(`${pastOnlyCount} past`);
    return parts.join(', ');
  });

  const globalPullTiming = $derived.by(() => {
    const timings = new Set(activeTargets.map((target) => target.pullTiming));
    const timing = activeTargets[0]?.pullTiming;
    return timings.size === 1 && (timing === 'start' || timing === 'end') ? timing : '';
  });

  const regularTargets = $derived(activeTargets.filter((target) => target.bannerKind !== 'paid'));
  const globalPaidCarats = $derived(
    regularTargets.length &&
      regularTargets.every(
        (target) => target.allowPaidJewels === regularTargets[0]!.allowPaidJewels
      )
      ? regularTargets[0]!.allowPaidJewels
        ? 'allow'
        : 'free-only'
      : ''
  );

  function extraHeading(items: readonly PlannerPullPlanItem[]): string | undefined {
    let sparks = false;
    let crystals = false;

    for (const item of items) {
      if (item.kind !== 'target') continue;

      const gacha = findGacha(item.target, resources);
      if (gacha?.step_up) continue;

      if (plannerCardKind(item.target, gacha) === 'support') {
        crystals = true;
      } else if (!item.past && !item.completed && !isPaidBanner(item.target, gacha)) {
        const projection = projectionByTarget.get(item.target.id);
        if (projection && projection.sparkPulls > 0) sparks = true;
      }

      if (sparks && crystals) return 'Spark / SSR & SR uncaps';
    }

    if (crystals) return 'SSR / SR uncaps';
    if (sparks) return 'Spark';

    return undefined;
  }

  function matchesBannerType(target: PlannerTarget): boolean {
    return (
      bannerType === 'combined' ||
      plannerCardKind(target, findGacha(target, resources)) === bannerType
    );
  }

  function setBannerType(value: string) {
    if (value !== 'character' && value !== 'support' && value !== 'combined') return;

    if (value === bannerType) return;

    bannerType = value;
    selectedEraId = '';
  }

  export function revealTarget(target: PlannerTarget) {
    const waitingForCardType =
      target.bannerKind === 'paid' && !findGacha(target, resources)?.banner_kind;
    if (waitingForCardType || !matchesBannerType(target)) bannerType = 'combined';

    if (archivedTargets.some((item) => item.target.id === target.id)) completedOpen = true;

    if (
      activeEraId &&
      !visibleUpcomingItems.some((item) => item.kind === 'target' && item.target.id === target.id)
    ) {
      selectedEraId = '';
    }
  }

  function setEraMode(value: string): void {
    if (value !== 'anniversary' && value !== 'scenario' && value !== 'both') return;
    eraMode = value;
    saveEraMode(value);
  }

  function setTargetEditing(targetId: string, open: boolean, archived: boolean): void {
    const current = archived ? editingArchivedIds : editingUpcomingIds;
    if (open === current.has(targetId)) return;
    const next = new Set(current);
    if (open) next.add(targetId);
    else next.delete(targetId);
    if (archived) editingArchivedIds = next;
    else editingUpcomingIds = next;
  }

  function formatMarkerDate(value: string): string {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) ? markerDateFormatter.format(date) : value;
  }

  function applyGlobalPullTiming(timing: string): void {
    if (timing !== 'start' && timing !== 'end') return;
    oncommit((value) => {
      for (const target of enabledPlannerTargets(value)) {
        target.pullTiming = timing;
        target.customPullDate = undefined;
      }
    });
  }

  function applyGlobalPaidCarats(selection: string): void {
    if (selection !== 'allow' && selection !== 'free-only') return;
    oncommit((value) => {
      for (const target of enabledPlannerTargets(value))
        if (target.bannerKind !== 'paid') target.allowPaidJewels = selection === 'allow';
    });
  }

  function updateTarget(id: string, mutator: (target: PlannerTarget) => void): void {
    oncommit((value) => {
      const target = value.targets.find((item) => item.id === id);
      if (target) mutator(target);
    });
  }
</script>

{#snippet bannerHeadings(extras: string | undefined)}
  <div
    class="banner-headings"
    aria-hidden="true"
  >
    <span>Banner</span>
    <span class="pickup-heading">
      <span>Pickup goal</span>
      <span>Draw chance</span>
    </span>
    <span class="timing-heading">Pull date</span>
    <span title="Carats before and after the pull, tickets used / available">Balance at pull</span>
    <span class="pulls-heading">Planned pulls</span>
    {#if extras}
      <span class="extra-heading">{extras}</span>
    {/if}
    <span>Budget</span>
    <span class="actions-heading">Actions</span>
  </div>
{/snippet}

<section class="targets">
  <header>
    <div class="plan-heading">
      <h2>Pull plan</h2>
      {#if activeTargets.length}
        <SegmentedControl
          label="Banner type"
          compact
          options={[
            { value: 'character', label: 'Uma' },
            { value: 'support', label: 'Support' },
            { value: 'combined', label: 'Combined' }
          ]}
          value={bannerType}
          onchange={setBannerType}
        />
      {/if}
      <span
        class="target-count"
        title={targetCountLabel}
      >
        <span class="full-count">{targetCountLabel}</span>
        <span class="compact-count">{upcomingTargetCount} upcoming</span>
      </span>
      {#if activeEraId && !settingsOpen}
        <Button
          variant="secondary"
          size="sm"
          icon="close"
          ariaLabel="Show all eras"
          onclick={() => (selectedEraId = '')}
        >
          All eras
        </Button>
      {/if}
    </div>
    {#if activeTargets.length}
      <div
        id="planner-banner-settings"
        hidden={!settingsOpen}
      >
        <div
          class="target-bulk"
          role="group"
          aria-label="Apply settings to every planned banner"
        >
          <strong class="bulk-title">All banners</strong>
          <SelectField
            id="planner-all-timing"
            label="Pull on"
            options={[
              { value: '', label: 'Individual' },
              { value: 'start', label: 'Banner start' },
              { value: 'end', label: 'Banner end' }
            ]}
            value={globalPullTiming}
            onchange={applyGlobalPullTiming}
          />
          <SelectField
            id="planner-all-paid"
            label={regularTargets.length < activeTargets.length
              ? 'Paid Carats (regular banners)'
              : 'Paid Carats'}
            disabled={!regularTargets.length}
            options={[
              { value: '', label: 'Mixed' },
              { value: 'free-only', label: 'Do not use' },
              { value: 'allow', label: 'Allowed' }
            ]}
            value={globalPaidCarats}
            onchange={applyGlobalPaidCarats}
          />
        </div>
        {#if upcomingTargetCount > 0 && (showEraMode || eraSummaries.length > 1)}
          <div
            class="era-toolbar"
            role="group"
            aria-label="Plan milestones and era filter"
          >
            {#if showEraMode}
              <div class="era-mode-control">
                <span class="era-control-label">Plan by</span>
                <SegmentedControl
                  label="Plan milestones"
                  compact
                  options={[
                    { value: 'anniversary', label: 'Anniversaries', short: 'Anni' },
                    { value: 'scenario', label: 'Scenarios', short: 'Scenario' },
                    { value: 'both', label: 'Both', short: 'Both' }
                  ]}
                  value={eraMode}
                  onchange={setEraMode}
                />
              </div>
            {/if}
            {#if eraSummaries.length > 1}
              <div class="era-filter-control">
                <SelectField
                  id="planner-era-filter"
                  label="Era"
                  options={eraFilterOptions}
                  value={activeEraId}
                  onchange={(value) => (selectedEraId = value)}
                />
              </div>
            {/if}
          </div>
        {/if}
      </div>
      <Button
        variant="secondary"
        size="sm"
        icon="tune"
        ariaExpanded={settingsOpen}
        ariaLabel="Banner settings"
        title="Banner settings"
        ariaControls="planner-banner-settings"
        onclick={() => (settingsOpen = !settingsOpen)}
      >
        Banner settings
      </Button>
    {/if}
  </header>
  {#if !activeTargets.length}
    <div class="empty-targets">
      <span>
        <Icon
          name="calendar"
          size={24}
        />
      </span>
      <div>
        <strong>Add your first banner</strong>
        <p>
          Search above or pick a banner on the timeline. Regular banners start at 200 pulls, paid
          banners at one draw and Step-Ups at one round.
        </p>
      </div>
    </div>
  {:else}
    {#if visibleUpcomingItems.length}
      <div
        class="target-list"
        class:with-extras={upcomingExtras}
      >
        {@render bannerHeadings(upcomingExtras)}
        {#each visibleUpcomingItems as item, index (item.id)}
          {#if item.kind !== 'target'}
            {@const summary = eraSummaryById.get(item.id)}
            <div
              class="anniversary-marker"
              role="separator"
              aria-label={`${item.label} on ${item.date}`}
            >
              <strong class="era-title">
                <Icon
                  name={item.kind === 'scenario'
                    ? 'flag'
                    : item.kind === 'anniversary'
                      ? 'cake'
                      : 'calendar'}
                  size={14}
                />
                <span>{item.label}</span>
                <time>{formatMarkerDate(item.date)}</time>
              </strong>
              <span
                class="era-rule"
                aria-hidden="true"
              ></span>
              {#if summary}
                <span class="era-stats">
                  <span>
                    {summary.bannerCount}
                    {summary.bannerCount === 1 ? 'banner' : 'banners'}
                  </span>
                  <span>{summary.pulls.toLocaleString()} pulls</span>
                  {#if summary.shortfallJewels > 0}
                    <b class="short">{summary.shortfallJewels.toLocaleString()} short</b>
                  {:else}
                    <b>{summary.endingFreeCarats.toLocaleString()} left</b>
                  {/if}
                </span>
              {/if}
            </div>
          {:else}
            {@const target = item.target}<LazyContent
              height={86}
              eager={index < 2 || target.id === highlightedTargetId}
            >
              <PlannerTargetRow
                {target}
                past={item.past}
                completed={item.completed}
                highlighted={highlightedTargetId === target.id}
                isActiveNow={isPlannerTargetActive(target, plan.projectionStartDate)}
                projection={projectionByTarget.get(target.id)}
                {resources}
                {events}
                {catalog}
                {preliminary}
                {onopenpreliminary}
                {onswitchmerged}
                oneditoropenchange={(open) => setTargetEditing(target.id, open, false)}
                {pickupCopyMemory}
                onupdate={(mutator) => updateTarget(target.id, mutator)}
                onremove={() => onremove(target.id)}
              />
            </LazyContent>
          {/if}
        {/each}
      </div>
    {:else if archivedTargets.length}
      <div class="all-completed-note">
        <Icon
          name="check"
          size={16}
        />
        <span>All banners in this view are completed or before the plan start date.</span>
      </div>
    {:else}
      <div
        class="all-completed-note"
        role="status"
      >
        No {bannerType === 'support' ? 'Support' : 'Uma'} banners in this plan.
      </div>
    {/if}
    {#if archivedTargets.length}
      <details
        class="completed-section"
        bind:open={completedOpen}
      >
        <summary class="completed-summary">
          <span class="completed-heading">
            <Icon
              name={completedCount ? 'check' : 'timeline'}
              size={15}
            />
            <strong>Completed and past</strong>
            <small>{archivedSummaryLabel}</small>
          </span>
          <Icon
            name="chevron"
            size={16}
          />
        </summary>
        <div
          class="completed-list"
          class:with-extras={archivedExtras}
        >
          {@render bannerHeadings(archivedExtras)}
          {#each archivedTargets as item (item.id)}
            {@const target = item.target}
            <PlannerTargetRow
              {target}
              past={item.past}
              completed={item.completed}
              highlighted={highlightedTargetId === target.id}
              isActiveNow={isPlannerTargetActive(target, plan.projectionStartDate)}
              projection={projectionByTarget.get(target.id)}
              {resources}
              {events}
              {catalog}
              {preliminary}
              {onopenpreliminary}
              {onswitchmerged}
              oneditoropenchange={item.completed
                ? (open) => setTargetEditing(target.id, open, true)
                : undefined}
              {pickupCopyMemory}
              onupdate={(mutator) => updateTarget(target.id, mutator)}
              onremove={() => onremove(target.id)}
            />
          {/each}
        </div>
      </details>
    {/if}
    <p class="disclaimer">
      <Icon name="info" />
      <span>
        Odds use published or preliminary rates. Banners can change before release. Uncap Crystals
        replace extra copies. Selected goals share exchange copies.
      </span>
    </p>
  {/if}
</section>

<style>
  @import './planner-pull-plan.css';
</style>
