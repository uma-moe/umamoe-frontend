<script lang="ts">
  import type { TargetProjection } from '@/lib/carat-planner/carat-planner';
  import Icon from '@/components/Icon.svelte';

  let { projection, paidOnly }: { projection: TargetProjection; paidOnly: boolean } = $props();

  const isCompleted = $derived(Boolean(projection.completed));
  const inProgress = $derived(!isCompleted && projection.actualPulls !== undefined);
  const fundingLabel = $derived.by(() => {
    const short = projection.shortfallJewels.toLocaleString();
    const currency = projection.shortfallJewels === 1 ? 'Carat' : 'Carats';

    if (paidOnly) {
      return projection.shortfallJewels
        ? 'Requires ' + short + ' paid ' + currency
        : 'Paid cost covered';
    }

    if (projection.shortfallJewels) return short + ' ' + currency + ' short';

    if (projection.freePullsUsed) {
      const pulls = projection.freePullsUsed;
      return 'Includes ' + pulls + (pulls === 1 ? ' free pull' : ' free pulls');
    }

    const before = projection.balanceBefore;
    const spent =
      before.freeJewels +
      before.paidJewels -
      projection.freeJewelsAfter -
      projection.paidJewelsAfter;

    return spent.toLocaleString() + ' Carats spent';
  });

  const savedPulls = $derived(
    projection.plannedPulls - (projection.actualPulls ?? projection.plannedPulls)
  );

  const pullDifference = $derived.by(() => {
    if (savedPulls === 0) return 'As planned';

    const count = Math.abs(savedPulls);
    const unit = count === 1 ? ' pull' : ' pulls';
    return count + unit + (savedPulls > 0 ? ' saved' : ' over plan');
  });

  const alreadyAccountedInBalance = $derived(
    isCompleted &&
      projection.freeJewelPulls === 0 &&
      projection.paidJewelPulls === 0 &&
      projection.ticketPulls === 0 &&
      projection.freePullsUsed === 0 &&
      (projection.actualPulls === undefined || projection.actualPulls > 0)
  );
</script>

<span
  class="funding"
  class:short={projection.shortfallJewels > 0}
  class:large={projection.plannedPulls >= 1000}
>
  <Icon
    name={projection.shortfallJewels > 0 ? 'warning' : 'check'}
    size={16}
  />
  <span>
    <strong>
      {#if isCompleted && projection.actualPulls !== undefined}
        {projection.actualPulls} actual / {projection.plannedPulls}
        planned
      {:else if isCompleted}
        Completed
      {:else if inProgress}
        {projection.actualPulls} / {projection.plannedPulls} done
      {:else if paidOnly}
        {projection.plannedPulls} planned pulls
      {:else}
        {projection.fundedPulls} / {projection.plannedPulls} funded
      {/if}
    </strong>
    <small>
      {#if isCompleted && projection.actualPulls !== undefined}
        <span
          class="result-delta"
          class:saved={savedPulls > 0}
          class:over={savedPulls < 0}
        >
          {pullDifference}
        </span>
        ,
        {#if alreadyAccountedInBalance}
          no further pulls deducted
        {:else}
          {fundingLabel}
        {/if}
      {:else if isCompleted && alreadyAccountedInBalance}
        {projection.allGoalsMet
          ? 'All goals met, no further pulls deducted'
          : 'Marked done, no further pulls deducted'}
      {:else if inProgress}
        <span>
          {projection.remainingPulls ?? 0}
          {(projection.remainingPulls ?? 0) === 1 ? 'pull' : 'pulls'} left,
        </span>
        {fundingLabel}
      {:else}
        {fundingLabel}
      {/if}
    </small>
  </span>
</span>

<style>
  .funding {
    grid-area: funding;
    font-variant-numeric: tabular-nums;
    font-size: 13px;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .funding > span {
    display: grid;
  }
  .funding :global(svg) {
    padding: 2px;
    border-radius: 50%;
    background: var(--color-success);
    color: var(--color-canvas);
    flex: none;
  }
  .funding.short {
    color: var(--accent-error);
  }
  .funding.short :global(svg) {
    background: none;
    color: var(--accent-error);
    padding: 0;
  }
  .result-delta.saved {
    color: var(--color-success);
  }
  .result-delta.over {
    color: var(--accent-warning);
  }
  .funding small {
    color: var(--text-secondary);
    font-size: 11px;
  }
  .funding.short small {
    color: inherit;
  }
  @container planner-targets (width < 630px) {
    .funding {
      justify-content: flex-end;
      text-align: right;
      font-size: 12px;
      gap: 4px;
    }
    .funding small {
      font-size: 10px;
    }
  }
  @container planner-targets (630px <= width < 840px) or (1140px <= width < 1340px) {
    .funding {
      font-size: 12px;
    }
    .funding :global(svg) {
      display: none;
    }
  }
  @container planner-targets (width < 496px) {
    .funding :global(svg) {
      display: none;
    }
  }
  @container planner-targets (width >= 1340px) {
    .funding.large strong {
      font-size: 12px;
    }
  }
  @container planner-targets (336px <= width < 496px) or (1140px <= width < 1340px) {
    .funding.large strong {
      font-size: 11px;
    }
  }
</style>
