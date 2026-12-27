<script lang="ts">
  import { MAX_COUNT } from './hp-plan';
  import HpStepper from './HpStepper.svelte';

  let {
    label,
    name,
    detail,
    value = $bindable(0),
    max = MAX_COUNT,
    tier,
    icon
  }: {
    /** Shown where the table's headings do not already say what is counted. */
    label?: string;
    /** Full accessible name, such as "Gold recovery skills". */
    name: string;
    /** What each one does, such as "+5.5% HP". The tooltip has it where the cell is too narrow. */
    detail?: string;
    value?: number;
    max?: number;
    tier?: 'gold' | 'white' | 'unique';
    icon?: string;
  } = $props();
</script>

<div class="cell">
  <div
    class="counter {tier ? 'tier-' + tier : ''}"
    class:active={value > 0}
    role="group"
    aria-label={name}
    title={(label ?? name) + (detail ? ': ' + detail + ' each' : '')}
  >
    {#if icon}
      <img
        class="icon"
        src={icon}
        alt=""
        width="20"
        height="20"
        loading="lazy"
      />
    {/if}
    {#if label}
      <span class="label">{label}</span>
    {/if}
    {#if detail}
      <small
        class="each"
        aria-hidden="true"
      >
        {detail}
      </small>
    {/if}
    <HpStepper
      {name}
      {max}
      bind:value
    />
  </div>
</div>

<style>
  .cell {
    min-width: 0;
    container: hp-counter / inline-size;
  }
  .counter {
    --tier: 148 163 184;
    --tier-text: var(--text-primary);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 0;
    height: var(--tile-height, 32px);
    padding: 2px 4px 2px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--surface-2, transparent);
  }
  .counter.active {
    border-color: var(--border-primary);
    background: rgb(var(--tier) / 0.14);
  }
  .tier-gold {
    --tier: 255 193 7;
    --tier-text: #ffe08a;
  }
  .tier-white {
    --tier: 203 213 225;
    --tier-text: var(--text-primary);
  }
  .tier-unique {
    --tier: 255 209 102;
    --tier-text: #ffe8a6;
  }
  :global(:root[data-theme='light']) .tier-gold {
    --tier: 217 119 6;
    --tier-text: #92400e;
  }
  :global(:root[data-theme='light']) .tier-white {
    --tier: 100 116 139;
  }
  :global(:root[data-theme='light']) .tier-unique {
    --tier: 217 119 6;
    --tier-text: #713f12;
  }
  .icon {
    flex: none;
    object-fit: contain;
  }
  .label,
  .each {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--tier-text);
  }
  .label {
    flex: 1;
    font-size: 12px;
    font-weight: 600;
  }
  .each {
    display: none;
    flex: 1;
    font-size: 11px;
    opacity: 0.85;
  }
  .label + .each {
    flex: none;
  }
  @container hp-counter (min-width: 166px) {
    .counter {
      justify-content: flex-start;
    }
    .each {
      display: block;
    }
  }
  @container hp-counter (max-width: 104px) {
    .icon {
      display: none;
    }
  }
  @container hp-counter (max-width: 230px) {
    .label + .each {
      display: none;
    }
  }
</style>
