<script lang="ts">
  interface Props {
    current: number;
    max: number;
    projectedDelta?: number | null;
    compact?: boolean;
  }

  let { current, max, projectedDelta = null, compact = false }: Props = $props();

  const safeMax = $derived(Math.max(1, max || 100));
  const clampedCurrent = $derived(Math.max(0, Math.min(safeMax, current)));
  const currentPct = $derived(Math.round((clampedCurrent / safeMax) * 100));
  const projectedValue = $derived(
    projectedDelta === null ? null : Math.max(0, Math.min(safeMax, clampedCurrent + projectedDelta))
  );
  const projectedPct = $derived(
    projectedValue === null ? null : Math.round((projectedValue / safeMax) * 100)
  );
  const isDraining = $derived(projectedPct !== null && projectedPct < currentPct);
  const isGaining = $derived(projectedPct !== null && projectedPct > currentPct);
  const baseFillPct = $derived(isDraining && projectedPct !== null ? projectedPct : currentPct);
  const fillTone = $derived(currentPct >= 65 ? 'high' : currentPct >= 35 ? 'mid' : 'low');
</script>

<div
  class="energy-bar"
  class:compact
  aria-label={`Energy ${clampedCurrent} of ${safeMax}`}
>
  <div class="energy-head">
    <span class="energy-label">Energy</span>
    <span class="energy-numbers">
      <strong>{clampedCurrent}</strong>
      <span class="energy-max">/{safeMax}</span>
      {#if projectedDelta !== null && projectedDelta !== 0}
        <span
          class="energy-delta"
          class:positive={projectedDelta > 0}
          class:negative={projectedDelta < 0}
        >
          {projectedDelta > 0 ? `+${projectedDelta}` : projectedDelta}
        </span>
      {/if}
    </span>
  </div>
  <div
    class="energy-track"
    role="progressbar"
    aria-valuenow={clampedCurrent}
    aria-valuemin={0}
    aria-valuemax={safeMax}
  >
    <div
      class="energy-fill energy-fill--{fillTone}"
      style:width={`${baseFillPct}%`}
    ></div>
    {#if isGaining && projectedPct !== null}
      <div
        class="energy-preview energy-preview--gain"
        style:left={`${currentPct}%`}
        style:width={`${projectedPct - currentPct}%`}
      ></div>
    {/if}
    {#if isDraining && projectedPct !== null}
      <div
        class="energy-preview energy-preview--drain"
        class:energy-preview--drain-on-low={fillTone === 'low'}
        style:left={`${projectedPct}%`}
        style:width={`${currentPct - projectedPct}%`}
      ></div>
    {/if}
  </div>
</div>

<style>
  .energy-bar {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 120px;
  }

  .energy-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
    font-size: var(--font-xs);
    white-space: nowrap;
  }

  .energy-label {
    color: var(--color-text-muted);
    font-weight: 600;
  }

  .compact .energy-label {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .energy-numbers {
    display: inline-flex;
    align-items: baseline;
    gap: 2px;
    font-variant-numeric: tabular-nums;
  }

  .energy-numbers strong {
    color: var(--color-text);
    font-weight: 750;
  }

  .energy-max {
    color: var(--color-text-subtle);
  }

  .energy-delta {
    margin-left: 3px;
    font-weight: 700;
  }

  .energy-delta.positive {
    color: #22c55e;
  }

  .energy-delta.negative {
    color: #ef4444;
  }

  .energy-track {
    position: relative;
    height: 8px;
    overflow: hidden;
    border: 1px solid var(--color-border);
    border-radius: 0;
    background: var(--surface-2);
  }

  .compact .energy-track {
    height: 7px;
  }

  .energy-fill {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 0;
    transition: width var(--duration-fast);
  }

  .energy-fill--high {
    background: #22c55e;
  }

  .energy-fill--mid {
    background: #f59e0b;
  }

  .energy-fill--low {
    background: #d97706;
  }

  .energy-preview {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: 0;
  }

  .energy-preview--gain {
    background: #4ade80;
    border-left: 1px solid rgba(15, 23, 42, 0.7);
  }

  .energy-preview--drain {
    background: #ef4444;
    border-left: 1px solid rgba(255, 255, 255, 0.85);
  }

  .energy-preview--drain-on-low {
    background: #ff2e55;
    border-left: 1px solid rgba(255, 255, 255, 0.9);
  }
</style>
