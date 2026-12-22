<script lang="ts">
  import { getParseTier } from '../training-analysis';

  let {
    value,
    highlight = true,
    compact = false
  }: { value: number | null; highlight?: boolean; compact?: boolean } = $props();
</script>

<span
  class="rank"
  class:compact
  style:color={highlight && value !== null ? getParseTier(value * 100).color : undefined}
>
  {#if value !== null}
    <span
      class="track"
      aria-hidden="true"
    >
      <i style:left={'calc(5px + (100% - 10px) * ' + value + ')'}></i>
    </span>
    <b title="Percentile, P50 is typical">P{Math.round(value * 100)}</b>
  {:else}-{/if}
</span>

<style>
  .rank {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
  }
  .rank b {
    min-width: 41px;
    font-weight: 600;
  }
  .track {
    position: relative;
    margin-left: 6px;
    flex: 1;
    background: var(--surface-4);
    height: 4px;
  }
  .track::before {
    content: '';
    position: absolute;
    left: 50%;
    top: -3px;
    width: 1px;
    height: 10px;
    background: var(--color-text-muted);
  }
  .track i {
    position: absolute;
    top: 50%;
    transform: translate(-50%, -50%);
    height: 8px;
    width: 8px;
    border-radius: 50%;
    background: currentColor;
  }

  .compact {
    gap: var(--space-2);
    text-align: right;
  }
  .compact .track {
    margin: 0;
  }
  @container (max-width:395px) {
    .rank:not(.compact) .track {
      display: none;
    }
  }
</style>
