<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import FloatingEditor from '../display/FloatingEditor.svelte';
  import type { TrainingGrid } from '../display/training-grid';
  import { getWidgetDrop } from './widget-drop';
  import { WIDGET_IDS, type HudWidget, type WidgetId } from './widget';
  import { energyWidget, newWidget, widgetExamples } from './widget-example';
  import WidgetEditor from './WidgetEditor.svelte';

  interface Props {
    widgets: HudWidget[];
    initial?: WidgetId;
    getData: () => string;
    onapply: (next: HudWidget[], grid?: TrainingGrid) => void;
    onclose: () => void;
  }

  let { widgets, initial, getData, onapply, onclose }: Props = $props();

  const drop = getWidgetDrop();
  let editing = $state<HudWidget | undefined>(
    untrack(() => widgets.find((widget) => widget.id === initial))
  );
  let dragging = $state(false);
  let pointer: { id: number; x: number; y: number } | undefined;
  let suppressClick = false;
  const slot = $derived(WIDGET_IDS.find((id) => !widgets.some((widget) => widget.id === id)));
  const templates = $derived(
    slot ? widgetExamples.map((example) => newWidget(widgets, slot, example)) : []
  );

  function place(widget: HudWidget, grid?: TrainingGrid) {
    const saved = widgets.some((item) => item.id === widget.id);
    const next = saved
      ? widgets.map((item) => (item.id === widget.id ? { ...item, visible: true } : item))
      : [...widgets, widget];
    onapply(next, grid);
  }

  function start(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    suppressClick = false;
  }

  function track(event: PointerEvent, widget: HudWidget) {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!dragging && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 5) return;

    dragging = true;
    suppressClick = true;
    drop.preview?.(widget.id, { x: event.clientX, y: event.clientY });
  }

  function cancel() {
    drop.clear?.();
    dragging = false;
    pointer = undefined;
  }

  function finish(event: PointerEvent, widget: HudWidget) {
    if (!dragging || pointer?.id !== event.pointerId) return;

    const grid = drop.preview?.(widget.id, { x: event.clientX, y: event.clientY });
    cancel();
    if (grid) place(widget, grid);
  }

  onDestroy(cancel);
</script>

<svelte:window onblur={cancel} />

{#snippet item(widget: HudWidget, active: boolean)}
  <div class="widget-row">
    {#if active}
      <strong>{widget.name}</strong>
      <Button
        size="sm"
        variant="ghost"
        ariaLabel={`Return ${widget.name} to library`}
        onclick={() =>
          onapply(
            widgets.map((item) => (item.id === widget.id ? { ...item, visible: false } : item))
          )}
      >
        Remove
      </Button>
    {:else}
      <button
        type="button"
        aria-label={`Add ${widget.name}`}
        title="Drag onto the HUD or click to add"
        onpointerdown={start}
        onpointermove={(event) => track(event, widget)}
        onpointerup={(event) => finish(event, widget)}
        onlostpointercapture={cancel}
        onclick={(event) => {
          if (!suppressClick || event.detail === 0) place(widget);
        }}
      >
        {widget.name}
        <span>Add</span>
      </button>
    {/if}
    <Button
      size="sm"
      variant="secondary"
      ariaLabel={`Edit ${widget.name}`}
      onclick={() => (editing = widget)}
    >
      Edit
    </Button>
  </div>
{/snippet}

<FloatingEditor
  title="Widget library"
  {onclose}
>
  <div
    class="library"
    class:dragging
  >
    <p>Drag a widget onto the HUD or select Add.</p>
    {#if widgets.length}
      <h3>My widgets</h3>
      {#each widgets as widget (widget.id)}
        {@render item(widget, widget.visible)}
      {/each}
    {/if}
    {#if slot}
      <h3>Examples</h3>
      {#each templates as widget (widget.name)}
        {@render item(widget, false)}
      {/each}
      <Button
        size="sm"
        variant="secondary"
        onclick={() => {
          if (slot)
            editing = newWidget(widgets, slot, {
              ...energyWidget(slot),
              name: 'Widget ' + (widgets.length + 1)
            });
        }}
      >
        New widget
      </Button>
    {:else}
      <p>All six slots are in use. Delete a saved widget in Edit to free a slot.</p>
    {/if}
  </div>
</FloatingEditor>

{#if editing}
  <WidgetEditor
    {widgets}
    initial={editing}
    dataJson={getData()}
    onapply={(next) => {
      editing = undefined;
      onapply(next);
    }}
    onclose={() => (editing = undefined)}
  />
{/if}

<style>
  @import './widget-library.css';
</style>
