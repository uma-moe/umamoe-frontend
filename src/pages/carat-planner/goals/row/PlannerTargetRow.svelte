<script
  module
  lang="ts"
>
  const dateFormatter = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });
</script>

<script lang="ts">
  import {
    isPaidBanner,
    paidBannerSteps,
    plannerCardKind
  } from '@/lib/carat-planner/gacha/planner-paid-banners';
  import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
  import {
    arePlannerTargetGoalsMet,
    findGacha,
    findMergedPlannerTarget,
    findPlannerTargetEvent,
    plannerPickupGoals,
    type PlannerDataBundle,
    type PlannerTarget,
    type TargetProjection
  } from '@/lib/carat-planner/carat-planner';
  import type { PlannerPullTargetItem } from '@/lib/carat-planner/presentation/planner-presentation';
  import { plannerGoalOptions } from '../planner-goal-view';
  import PlannerHistorySummary from './PlannerHistorySummary.svelte';
  import { buildPreliminaryEventSummary } from '@/lib/timeline/events/timeline-preliminary';
  import {
    timelineDisplayTitle,
    type TimelinePickupCatalog
  } from '@/lib/timeline/events/timeline-pickups';
  import type { TimelinePreliminarySummary } from '@/lib/timeline/prediction/timeline-prediction-types';
  import { plannerStepOptions } from './planner-target-steps';
  import PlannerTargetGoals from '../PlannerTargetGoals.svelte';
  import PlannerUncapCrystals from './PlannerUncapCrystals.svelte';
  import PlannerTargetActions from './PlannerTargetActions.svelte';
  import PlannerTargetAtPull from './PlannerTargetAtPull.svelte';
  import PlannerTargetRecords from './PlannerTargetRecords.svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';

  interface Props {
    item: PlannerPullTargetItem;
    highlighted?: boolean;
    isActiveNow?: boolean;
    projection?: TargetProjection;
    resources: PlannerDataBundle;
    events: TimelineRecord[];
    catalog: TimelinePickupCatalog;
    preliminary?: TimelinePreliminarySummary | null;
    onopenpreliminary?: () => void;
    onswitchmerged?: (oldTargetId: string, destination: TimelineRecord) => void;
    oneditoropenchange?: (open: boolean) => void;
    pickupCopyMemory: Map<string, number>;
    onupdate: (mutator: (target: PlannerTarget) => void) => void;
    onremove: () => void;
  }

  let {
    item,
    highlighted = false,
    isActiveNow = false,
    projection,
    resources,
    events,
    catalog,
    preliminary = null,
    onopenpreliminary,
    onswitchmerged,
    oneditoropenchange,
    pickupCopyMemory,
    onupdate,
    onremove
  }: Props = $props();

  let expanded = $state(false);
  let unavailableImage = $state<string>();

  const target = $derived(item.target);
  const history = $derived(item.past || item.completed);
  const event = $derived(findPlannerTargetEvent(target, events));
  const imageSource = $derived(event?.image ?? target.imagePath);
  const bannerImage = $derived(imageSource === unavailableImage ? undefined : imageSource);
  const mergedInto = $derived(
    event ? undefined : findMergedPlannerTarget(target, events)?.destination
  );
  const gacha = $derived(findGacha(target, resources));
  const isPreliminary = $derived(
    Boolean(
      event?.preliminary ||
      gacha?.provenance === 'global_early_master' ||
      gacha?.confidence === 'preliminary'
    )
  );
  const displayTitle = $derived(event ? timelineDisplayTitle(event) : target.title);
  const preliminarySummary = $derived(
    event?.preliminary ? buildPreliminaryEventSummary(event, catalog) : null
  );
  const paidOnly = $derived(isPaidBanner(target, gacha));
  const cardKind = $derived(plannerCardKind(target, gacha));
  const maxPulls = $derived(
    paidOnly ? paidBannerSteps(gacha).reduce((sum, step) => sum + step.pulls, 0) : 5000
  );

  const stepUp = $derived(gacha?.step_up);
  const showCrystals = $derived(cardKind === 'support' && !stepUp);
  const pickupOptions = $derived(plannerGoalOptions(target, gacha, cardKind, events, catalog));
  const repeatsPickupNames = $derived.by(() => {
    if (!bannerImage || history || !projection || paidOnly || isPreliminary || mergedInto)
      return false;

    const selected = plannerPickupGoals(target);
    if (!selected.length || selected.length > 2) return false;

    const names = pickupOptions
      .filter((option) => selected.some((goal) => goal.pickupId === option.pickupId))
      .map((option) => option.name);

    return names.length === selected.length && displayTitle === names.join(' & ');
  });

  const stepOptions = $derived(plannerStepOptions(stepUp));
  const allGoalsMet = $derived(
    projection?.allGoalsMet ??
      arePlannerTargetGoalsMet(target, gacha, resources.supportCardRarities)
  );

  const bannerDates = $derived.by(() => {
    const start = new Date(target.bannerStart + 'T00:00:00Z');
    const end = new Date(target.bannerEnd + 'T00:00:00Z');
    if (!Number.isFinite(start.getTime())) return 'Dates unknown';
    if (!Number.isFinite(end.getTime()) || end < start) return dateFormatter.format(start);

    return dateFormatter.formatRange(start, end);
  });

  function setPulls(pulls: number): void {
    onupdate(
      (value) =>
        (value.plannedPulls = Math.max(
          0,
          Math.min(maxPulls, paidOnly ? Math.floor(pulls / 10) * 10 || 0 : Math.trunc(pulls) || 0)
        ))
    );
  }
</script>

<article
  class="target"
  class:archived={history}
  class:projected={Boolean(projection) && !history}
  class:step-up={Boolean(stepUp)}
  class:highlighted
  class:is-preliminary={isPreliminary || Boolean(mergedInto)}
  data-target-id={target.id}
>
  <div
    class="target-title"
    class:has-image={Boolean(bannerImage)}
    class:repeated-title={repeatsPickupNames}
    title={displayTitle + ', ' + bannerDates}
  >
    <div class="banner-media">
      {#if bannerImage}
        <img
          src={bannerImage}
          width="512"
          height="138"
          loading="lazy"
          alt={displayTitle}
          onerror={() => (unavailableImage = bannerImage)}
        />
      {/if}
      {#if isPreliminary}
        <span class="preliminary-media-pill">PRELIMINARY</span>
      {/if}
    </div>
    {#if paidOnly}
      <span
        class="paid-icon"
        aria-label="Paid banner"
        title="Paid banner"
      >
        <Icon
          name="paid"
          size={17}
        />
      </span>
    {/if}
    <div class="banner-identity">
      <div class="banner-heading">
        <strong class:paid={paidOnly}>
          {displayTitle}
        </strong>
        {#if isPreliminary}
          <Badge tone="warning">Preliminary confirmed</Badge>
        {:else if mergedInto}
          <Badge tone="warning">Merged in preliminary data</Badge>
        {/if}
      </div>
      <small class="date">
        <Icon
          name="calendar"
          size={13}
        />{bannerDates}
      </small>
    </div>
    {#if target.notes && (!history || expanded)}
      <span
        class="note-preview"
        title={target.notes}
      >
        {target.notes}
      </span>
    {/if}
  </div>
  {#if history}
    <PlannerHistorySummary
      history={item}
      {displayTitle}
      {bannerDates}
      {pickupOptions}
      {gacha}
      {allGoalsMet}
      supportCardRarities={resources.supportCardRarities}
    />
  {:else}
    {@render planningControls()}
  {/if}
  <PlannerTargetActions
    bind:expanded
    {target}
    {paidOnly}
    {onupdate}
    {onremove}
  >
    <PlannerTargetRecords
      {target}
      {stepUp}
      {stepOptions}
      {maxPulls}
      {paidOnly}
      {cardKind}
      {pickupOptions}
      {allGoalsMet}
      {isActiveNow}
      {oneditoropenchange}
      {onupdate}
    />
  </PlannerTargetActions>
  {#if history && expanded}
    <div
      class="history-editor"
      class:with-crystals={showCrystals}
      class:with-balance={projection !== undefined}
    >
      {@render planningControls()}
    </div>
  {/if}
  {#if preliminarySummary}
    <div class="preliminary-row-note">
      <Icon
        name="warning"
        size={13}
      />
      <span>Dates, pickups and free pulls may change before release.</span>
      {#if onopenpreliminary}
        <button
          type="button"
          class="preliminary-row-link"
          onclick={onopenpreliminary}
        >
          View changes
        </button>
      {/if}
    </div>
  {:else if mergedInto}
    <div class="preliminary-row-note">
      <Icon
        name="warning"
        size={13}
      />
      <span>
        {`Absorbed into ${timelineDisplayTitle(mergedInto)} in preliminary data. Subject to change by Cygames.`}
      </span>
      {#if onswitchmerged}
        <button
          type="button"
          class="preliminary-row-link"
          onclick={() => onswitchmerged(target.id, mergedInto)}
        >
          Switch to merged banner
        </button>
      {/if}
    </div>
  {/if}
  {#if paidOnly && !item.past && !maxPulls}
    <div
      class="past-note"
      role="status"
    >
      <Icon
        name="warning"
        size={16}
      />
      <span>
        Paid banner costs are unavailable. Funding and odds will appear when its data loads.
      </span>
    </div>
  {:else if projection && (!history || expanded)}
    <PlannerTargetGoals
      detailsOnly={history}
      bind:expanded
      {target}
      {projection}
      {resources}
      {events}
      {catalog}
      {pickupCopyMemory}
      {onupdate}
    />
  {/if}
</article>

{#snippet planningControls()}
  {#if projection}
    <PlannerTargetAtPull
      {target}
      {projection}
      {bannerDates}
      {gacha}
      {paidOnly}
      {cardKind}
      {onupdate}
    />
  {/if}
  <div class="target-controls">
    <div class="pull-count">
      <div class="pull-heading">
        <span>{history ? 'Planned pulls' : 'Pulls'}</span>
      </div>
      {#if stepUp}
        <SelectField
          id={`step-${target.id}`}
          label="Step-up progress"
          hideLabel
          options={stepOptions}
          value={String(target.plannedPulls)}
          onchange={(value) => setPulls(Number(value))}
        />
      {:else}
        <div
          class="stepper"
          role="group"
          aria-label="Planned pulls"
        >
          <Button
            variant="secondary"
            size="sm"
            ariaLabel="Remove 100 pulls"
            disabled={target.plannedPulls <= 0}
            onclick={() => setPulls(target.plannedPulls - 100)}
          >
            −100
          </Button>
          <Button
            variant="secondary"
            size="sm"
            ariaLabel="Remove 10 pulls"
            disabled={target.plannedPulls <= 0}
            onclick={() => setPulls(target.plannedPulls - 10)}
          >
            −10
          </Button>
          <TextField
            id={`pulls-${target.id}`}
            label="Planned pulls"
            inputmode="numeric"
            hideLabel
            type="number"
            min={0}
            max={maxPulls}
            step={10}
            value={String(target.plannedPulls)}
            oninput={(event) => setPulls(Number((event.currentTarget as HTMLInputElement).value))}
          />
          <Button
            variant="secondary"
            size="sm"
            ariaLabel="Add 10 pulls"
            disabled={target.plannedPulls >= maxPulls}
            onclick={() => setPulls(target.plannedPulls + 10)}
          >
            +10
          </Button>
          <Button
            variant="secondary"
            size="sm"
            ariaLabel="Add 100 pulls"
            disabled={target.plannedPulls >= maxPulls}
            onclick={() => setPulls(target.plannedPulls + 100)}
          >
            +100
          </Button>
        </div>
      {/if}
    </div>
  </div>
  {#if showCrystals}
    <PlannerUncapCrystals
      {target}
      projection={history ? undefined : projection}
      {onupdate}
    />
  {/if}
{/snippet}

<style>
  @import './planner-target-row.css';
  @import './planner-history-row.css';
</style>
