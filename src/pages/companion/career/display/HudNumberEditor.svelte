<script lang="ts">
  import type { CareerStatKey } from '@/components/game/career-types';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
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
    target: 'bond' | 'stat' | 'rating' | { stat: CareerStatKey };
    slot?: number;
    slotNames?: string[];
  }

  let { numbers = $bindable(), target, slot = $bindable(0), slotNames = [] }: Props = $props();

  const slots = $derived([
    { value: '0', label: 'All support cards' },
    ...Array.from({ length: 6 }, (_, index) => ({
      value: String(index + 1),
      label: slotNames[index] ? `${index + 1}. ${slotNames[index]}` : `Deck slot ${index + 1}`
    }))
  ]);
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

  const individual = $derived(target === 'bond' && slot !== 0);
  const reading = $derived(typeof target === 'object' ? target.stat : target);
  const current = $derived.by(() => {
    if (typeof target === 'object') return numbers.splitStats[target.stat] ?? numbers.stat;
    if (individual) return numbers.slots[slot] ?? numbers.bond;
    return numbers[target];
  });

  function update(change: Partial<NumberStyle>) {
    if (!current) return;

    const next = { ...current, ...change };
    if (typeof target === 'object') numbers.splitStats[target.stat] = next;
    else if (individual) numbers.slots[slot] = next;
    else numbers[target] = next;
  }
</script>

<div class="readings">
  {#if target === 'bond'}
    <SelectField
      id="hud-bond-slot"
      label="Apply to"
      options={slots}
      value={String(slot)}
      onchange={(value) => (slot = Number(value))}
    />
  {/if}
  {#if current}
    <div class="placement">
      <strong>Position</strong>
      <SegmentedControl
        label="Position"
        compact
        value={current.position}
        options={target === 'bond' ? horizontal : vertical}
        onchange={(position) => {
          if (position === 'start' || position === 'inline' || position === 'end')
            update({ position });
        }}
      />
    </div>
    <Slider
      inline
      id={`hud-${reading}-size`}
      label="Number size"
      unit="%"
      min={MIN_READING_SIZE}
      max={target === 'bond' ? BOND_SIZE_LIMIT : READING_SIZE_LIMIT}
      step={READING_STEP}
      value={current.size}
      onchange={(size) => update({ size })}
    />
    {#if individual && numbers.slots[slot]}
      <Button
        size="sm"
        variant="ghost"
        onclick={() => delete numbers.slots[slot]}
      >
        Use deck defaults
      </Button>
    {:else if typeof target === 'object' && numbers.splitStats[target.stat]}
      <Button
        size="sm"
        variant="ghost"
        onclick={() => delete numbers.splitStats[target.stat]}
      >
        Use stat defaults
      </Button>
    {/if}
  {/if}
</div>

<style>
  .readings {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
    font-size: var(--font-sm);
  }

  .placement {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
