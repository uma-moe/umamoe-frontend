<script lang="ts">
  interface Props {
    current: number;
    max: number;
    projectedDelta?: number | null;
    compact?: boolean;
    inline?: boolean;
    thick?: boolean;
  }

  let {
    current,
    max,
    projectedDelta = null,
    compact = false,
    inline = false,
    thick = false
  }: Props = $props();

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
  const fillTone = $derived(currentPct >= 60 ? 'high' : currentPct >= 30 ? 'mid' : 'low');
</script>

<div
  class="energy-bar"
  class:compact
  class:inline
  class:thick
  aria-label={`Energy ${clampedCurrent} of ${safeMax}`}
>
  <div class="energy-head">
    <span class="energy-label">{inline ? 'EN' : 'Energy'}</span>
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
    {#if thick}
      <span
        class="energy-tick"
        style:left="25%"
        aria-hidden="true"
      ></span>
      <span
        class="energy-tick"
        style:left="50%"
        aria-hidden="true"
      ></span>
      <span
        class="energy-tick"
        style:left="75%"
        aria-hidden="true"
      ></span>
    {/if}
  </div>
</div>

<style>
  .energy-bar {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 120px;
  }

  .energy-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
    font-size: var(--font-xs);
    line-height: 1.1;
    white-space: nowrap;
  }

  .thick .energy-head {
    min-height: calc(var(--font-xs) * 1.3);
    align-items: center;
  }

  .energy-label {
    color: var(--color-text-muted);
    font-weight: 700;
  }

  .compact .energy-label {
    font-size: var(--font-xs);
    font-weight: 650;
  }

  .thick .energy-label {
    font-size: var(--font-sm);
    font-weight: 750;
    color: var(--color-text-muted);
  }

  .energy-numbers {
    display: inline-flex;
    align-items: baseline;
    gap: 2px;
    font-variant-numeric: tabular-nums;
  }

  .thick .energy-numbers {
    align-items: center;
  }

  .energy-numbers strong {
    color: var(--color-text);
    font-weight: 800;
  }

  .thick .energy-numbers strong {
    font-size: var(--font-sm);
  }

  .energy-max {
    color: var(--color-text-subtle);
    font-size: var(--font-xs);
  }

  .energy-delta {
    margin-left: 4px;
    padding: 0 4px;
    border-radius: var(--radius-xs);
    font-size: var(--font-xs);
    font-weight: 800;
    line-height: 1.3;
  }

  .energy-delta.positive {
    background: rgb(34 197 94 / 0.18);
    color: #4ade80;
  }

  .energy-delta.negative {
    background: rgb(239 68 68 / 0.18);
    color: #f87171;
  }

  :global(:root[data-theme='light']) .energy-delta.positive {
    color: #15803d;
  }

  :global(:root[data-theme='light']) .energy-delta.negative {
    color: #dc2626;
  }

  .energy-track {
    position: relative;
    height: 10px;
    overflow: hidden;
    border: 1px solid var(--border-primary);
    border-radius: 0;
    background: var(--surface-3);
  }

  .energy-bar.compact .energy-track {
    height: 8px;
  }

  .energy-bar.inline {
    gap: 3px;
    min-width: 100px;
  }

  .energy-bar.inline .energy-head {
    font-size: var(--font-xs);
    gap: 4px;
  }

  .energy-bar.inline .energy-label {
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-subtle);
  }

  .energy-bar.inline .energy-numbers strong {
    font-size: var(--font-sm);
    font-weight: 750;
  }

  .energy-bar.inline .energy-track {
    height: 8px;
    border: 1px solid var(--border-subtle);
  }

  .energy-bar.thick {
    gap: 3px;
    min-width: 150px;
  }

  .energy-bar.thick .energy-track {
    height: 14px;
    border-radius: 0;
    border: 1px solid var(--border-primary);
    background: var(--surface-3);
  }

  .energy-tick {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: rgb(0 0 0 / 0.3);
    z-index: 3;
    pointer-events: none;
  }

  :global([data-theme='light']) .energy-tick {
    background: rgb(255 255 255 / 0.55);
  }

  .energy-fill {
    position: absolute;
    inset: 0 auto 0 0;
    transition: width var(--duration-fast);
  }

  .energy-fill--high {
    background: #22c55e;
  }

  .energy-fill--mid {
    background: #f59e0b;
  }

  .energy-fill--low {
    background: #ef4444;
  }

  .energy-preview {
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: 2;
  }

  .energy-preview--gain {
    background: #4ade80;
    border-left: 1px solid rgb(0 0 0 / 0.45);
  }

  .energy-preview--drain {
    background: #ef4444;
    border-left: 1px solid #ffffff;
  }

  .energy-preview--drain-on-low {
    background: #ff2e55;
    border-left: 1px solid #ffffff;
  }
</style>
