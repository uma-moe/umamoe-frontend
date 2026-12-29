<script lang="ts">
  import type { CareerStatKey } from '@/components/game/career-types';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Slider from '@/components/controls/Slider.svelte';

  import {
    BOND_SIZE_LIMIT,
    MIN_READING_SIZE,
    READING_SIZE_LIMIT,
    READING_STEP,
    type HudNumbers,
    type NumberStyle
  } from './hud-numbers';

  interface Props {
    numbers: HudNumbers;
    target: 'bond' | 'stat' | 'rating' | { stat: CareerStatKey } | { slot: number };
  }

  let { numbers = $bindable(), target }: Props = $props();

  const horizontal = [
    { value: 'start', label: 'First' },
    { value: 'inline', label: 'By bar' },
    { value: 'end', label: 'Last' }
  ];
  const vertical = [
    { value: 'start', label: 'Above' },
    { value: 'inline', label: 'Inline' },
    { value: 'end', label: 'Below' }
  ];

  const bond = $derived(target === 'bond' || (typeof target === 'object' && 'slot' in target));
  const own = $derived.by(() => {
    if (typeof target !== 'object') return;

    return 'slot' in target ? numbers.slots[target.slot] : numbers.splitStats[target.stat];
  });
  const current = $derived.by(() => {
    if (typeof target !== 'object') return numbers[target];

    return own ?? ('slot' in target ? numbers.bond : numbers.stat);
  });

  function update(change: Partial<NumberStyle>) {
    const next = { ...current, ...change };
    if (typeof target !== 'object') numbers[target] = next;
    else if ('slot' in target) numbers.slots[target.slot] = next;
    else numbers.splitStats[target.stat] = next;
  }

  function reset() {
    if (typeof target !== 'object') return;

    if ('slot' in target) delete numbers.slots[target.slot];
    else delete numbers.splitStats[target.stat];
  }
</script>

<div class="setting">
  <strong>Position</strong>
  <SegmentedControl
    label="Position"
    compact
    value={current.position}
    options={bond ? horizontal : vertical}
    onchange={(position) => {
      if (position === 'start' || position === 'inline' || position === 'end') update({ position });
    }}
  />
</div>
<Slider
  inline
  id={`hud-${bond ? 'bond' : typeof target === 'string' ? target : 'stat'}-size`}
  label="Number size"
  unit="%"
  min={MIN_READING_SIZE}
  max={bond ? BOND_SIZE_LIMIT : READING_SIZE_LIMIT}
  step={READING_STEP}
  value={current.size}
  onchange={(size) => update({ size })}
/>
{#if own}
  <Button
    size="sm"
    variant="ghost"
    onclick={reset}
  >
    {typeof target === 'object' && 'slot' in target ? 'Use deck defaults' : 'Use stat defaults'}
  </Button>
{/if}

<style>
  @import './setting-row.css';
</style>
