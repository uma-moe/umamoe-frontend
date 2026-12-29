<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import { getHudCanvas } from './hud-canvas.svelte';
  import { isWidgetId } from '../widgets/widget';
  import type { GridRect } from './training-grid';
  import type { TrainingBlock } from './training-layout';

  let { block }: { block: TrainingBlock } = $props();

  const canvas = getHudCanvas();
  const surface = $derived(canvas.surface);
  const rect = $derived(surface?.rect(block));
  const fields = [
    { key: 'x', label: 'Left', offset: 1 },
    { key: 'y', label: 'Top', offset: 1 },
    { key: 'w', label: 'Width', offset: 0 },
    { key: 'h', label: 'Height', offset: 0 }
  ] as const;

  function change(key: keyof GridRect, offset: number, event: Event) {
    if (!(event.target instanceof HTMLInputElement) || !rect) return;

    const value = event.target.valueAsNumber;
    if (Number.isInteger(value)) surface?.move(block, { ...rect, [key]: value - offset });
  }
</script>

{#if surface && rect}
  <div class="pair">
    {#each fields as { key, label, offset } (key)}
      <TextField
        id={`block-${key}`}
        type="number"
        {label}
        min={offset || 5}
        value={String(rect[key] + offset)}
        oninput={(event) => change(key, offset, event)}
      />
    {/each}
  </div>
  <div class="pair">
    <Button
      size="sm"
      variant="secondary"
      onclick={() => surface.move(block, { ...rect, x: 0, w: surface.columns })}
    >
      Full width
    </Button>
    {#if !isWidgetId(block)}
      <Button
        size="sm"
        variant="secondary"
        onclick={() => surface.fitHeight(block)}
      >
        Fit height
      </Button>
    {/if}
    <Button
      size="sm"
      variant="secondary"
      onclick={() => surface.toFront(block)}
    >
      To front
    </Button>
    <Button
      size="sm"
      variant="secondary"
      onclick={() => surface.toBack(block)}
    >
      To back
    </Button>
  </div>
{/if}

<style>
  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  .pair :global(.ui-button) {
    min-height: var(--control-height);
    height: var(--control-height);
    padding: 0 6px;
  }
</style>
