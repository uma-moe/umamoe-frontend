<script lang="ts">
  let { value, highlight = true }: { value: number | null; highlight?: boolean } = $props();
  function ordinal(n: number) {
    const value = Math.round(n * 100);
    if (value < 1) return '<1st';
    if (value >= 100) return '>99th';
    if (value >= 11 && value <= 13) return value + 'th';
    const suffix: Partial<Record<number, string>> = { 1: 'st', 2: 'nd', 3: 'rd' };
    return value + (suffix[value % 10] ?? 'th');
  }
</script>

<span
  class="rank"
  class:rare={highlight && value !== null && value >= 0.9}
  class:low={highlight && value !== null && value <= 0.1}
>
  {#if value !== null}
    <span
      class="track"
      aria-hidden="true"
    >
      <i style:left={'calc(5px + (100% - 10px) * ' + value + ')'}></i>
    </span>
    <b>{ordinal(value)}</b>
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
    background: var(--color-accent);
  }
  .rare {
    color: var(--accent-success);
  }
  .low {
    color: var(--accent-warning);
  }
  .rare i,
  .low i {
    background: currentColor;
  }

  @container (max-width:395px) {
    .track {
      display: none;
    }
  }
</style>
