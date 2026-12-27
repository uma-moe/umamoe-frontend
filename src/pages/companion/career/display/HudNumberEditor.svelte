<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import TrainingLayoutEditor from './TrainingLayoutEditor.svelte';
  import {
    BOND_SIZE_LIMIT,
    MATRIX_LABELS,
    MIN_READING_SIZE,
    READING_SIZE_LIMIT,
    READING_STEP,
    type HudNumbers,
    type NumberStyle
  } from './hud-numbers';

  interface Props {
    numbers: HudNumbers;
    showBonds: boolean;
  }

  const targets = [
    { value: 'bond', label: 'Support bonds' },
    { value: 'stat', label: 'Stat values' },
    { value: 'rating', label: 'Rating score' },
    { value: 'matrix', label: 'Training matrix' }
  ];
  const slots = [
    { value: '0', label: 'All support cards' },
    ...Array.from({ length: 6 }, (_, index) => ({
      value: String(index + 1),
      label: `Deck slot ${index + 1}`
    }))
  ];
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
  const metrics = ['evScore', 'totalGain', 'skillPoints', 'energy', 'failRate'] as const;

  let { numbers = $bindable(), showBonds = $bindable() }: Props = $props();
  let target = $state<'bond' | 'stat' | 'rating' | 'matrix'>('bond');
  let slot = $state(0);
  const individual = $derived(target === 'bond' && slot !== 0);
  const current = $derived.by(() => {
    if (target === 'matrix') return null;
    if (individual) return numbers.slots[slot] ?? numbers.bond;
    return numbers[target];
  });

  function update(change: Partial<NumberStyle>) {
    if (!current || target === 'matrix') return;

    const next = { ...current, ...change };
    if (individual) numbers.slots[slot] = next;
    else numbers[target] = next;
  }
</script>

<div class="readings">
  <div class="reading-fields">
    <SelectField
      id="hud-reading"
      label="Reading"
      options={targets}
      value={target}
      onchange={(value) => {
        if (value === 'stat' || value === 'rating' || value === 'matrix' || value === 'bond')
          target = value;
      }}
    />
    {#if target === 'bond'}
      <SelectField
        id="hud-bond-slot"
        label="Apply to"
        options={slots}
        value={String(slot)}
        onchange={(value) => (slot = Number(value))}
      />
    {/if}
  </div>
  {#if target === 'matrix'}
    {#each metrics as metric (metric)}
      <Slider
        id={`hud-size-${metric}`}
        label={`${MATRIX_LABELS[metric]} size`}
        unit="%"
        min={MIN_READING_SIZE}
        max={READING_SIZE_LIMIT}
        step={READING_STEP}
        value={numbers.matrix[metric]}
        onchange={(size) => (numbers.matrix[metric] = size)}
      />
    {/each}
    <strong>Row order</strong>
    <TrainingLayoutEditor
      matrix
      order={numbers.matrix.order}
      labels={MATRIX_LABELS}
      onchange={(order) => (numbers.matrix.order = order)}
    />
  {:else if current}
    {#if target === 'bond' && !showBonds}
      <Button
        size="sm"
        variant="secondary"
        onclick={() => (showBonds = true)}
      >
        Show bond values
      </Button>
    {/if}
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
      id="hud-number-size"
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
    {/if}
  {/if}
</div>

<style>
  .readings {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    font-size: var(--font-sm);
  }

  .reading-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
    gap: var(--space-3);
  }

  .placement {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
