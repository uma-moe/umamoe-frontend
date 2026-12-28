<script
  lang="ts"
  generics="Key extends string"
>
  import { onDestroy, tick, type Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import { moveTrainingBlock } from './training-layout';

  interface Props {
    order: Key[];
    labels: Record<Key, string>;
    reading?: Snippet<[Key]>;
    options?: Snippet<[Key]>;
    onchange: (next: Key[]) => void;
  }

  interface Drag {
    source: Key;
    pointerId: number;
    startY: number;
    rowEnds: number[];
    viewport: HTMLElement | null;
  }

  const instructionsId = $props.id();
  let { order, labels, reading, options, onchange }: Props = $props();

  let list: HTMLOListElement;
  let drag = $state.raw<Drag | null>(null);
  let target = $state<Key | null>(null);
  let announcement = $state('');
  let pointerY = 0;
  let frame: number | undefined;

  const preview = $derived(drag && target ? moveTrainingBlock(order, drag.source, target) : order);

  async function move(source: Key, destination: Key | undefined) {
    if (!destination || destination === source) return;

    const next = moveTrainingBlock(order, source, destination);
    const index = next.indexOf(source);
    onchange(next);
    announcement = `${labels[source]} moved to position ${index + 1} of ${next.length}.`;

    await tick();
    const row = list?.children.item(index);
    row?.querySelector<HTMLButtonElement>('.handle')?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
  }

  function moveWithKey(event: KeyboardEvent, source: Key, index: number) {
    if (drag || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;

    event.preventDefault();
    const step = event.key === 'ArrowUp' ? -1 : 1;
    void move(source, order[index + step]);
  }

  function beginDrag(event: PointerEvent, source: Key) {
    if (drag || event.button !== 0 || !event.isPrimary) return;

    event.preventDefault();
    list.setPointerCapture(event.pointerId);

    // Reordering rows of different heights would move the drop zones under a stationary pointer.
    const top = list.getBoundingClientRect().top;
    const rowEnds = Array.from(list.children, (row) => row.getBoundingClientRect().bottom - top);

    drag = {
      source,
      rowEnds,
      pointerId: event.pointerId,
      startY: event.clientY,
      viewport: list.closest<HTMLElement>('.panel-settings-scroll, .dialog-panel .content')
    };
  }

  function blockAt(y: number) {
    if (!drag) return;

    const offset = y - list.getBoundingClientRect().top;
    const index = drag.rowEnds.findIndex((end) => offset < end);
    return index === -1 ? order.at(-1) : order[index];
  }

  function trackPosition() {
    if (!drag) return;

    const viewport = drag.viewport;
    if (viewport && viewport.scrollHeight > viewport.clientHeight) {
      const { top, bottom } = viewport.getBoundingClientRect();
      if (pointerY < top + 28) viewport.scrollTop -= 7;
      else if (pointerY > bottom - 28) viewport.scrollTop += 7;
    }

    target = blockAt(pointerY) ?? null;
    frame = requestAnimationFrame(trackPosition);
  }

  function dragOver(event: PointerEvent) {
    if (!drag || drag.pointerId !== event.pointerId) return;

    pointerY = event.clientY;
    if (frame === undefined && Math.abs(pointerY - drag.startY) >= 3) trackPosition();
  }

  function cancelDrag() {
    if (!drag) return;

    if (frame !== undefined) cancelAnimationFrame(frame);
    if (list?.hasPointerCapture(drag.pointerId)) list.releasePointerCapture(drag.pointerId);

    frame = undefined;
    drag = null;
    target = null;
  }

  function drop(event: PointerEvent) {
    if (!drag || drag.pointerId !== event.pointerId) return;

    const { source } = drag;
    const destination = blockAt(event.clientY);
    cancelDrag();
    void move(source, destination);
  }

  function cancelWithEscape(event: KeyboardEvent) {
    if (!drag || event.key !== 'Escape') return;

    event.preventDefault();
    cancelDrag();
  }

  onDestroy(cancelDrag);
</script>

<svelte:window
  onblur={cancelDrag}
  onkeydown={cancelWithEscape}
/>

<span
  class="sr-only"
  id={instructionsId}
>
  Drag or press the up and down arrow keys to reorder.
</span>
{#if reading}
  <div
    class="row-columns"
    aria-hidden="true"
  >
    <span>Show</span>
    <span>Number size</span>
    <span>Order</span>
  </div>
{/if}
<ol
  bind:this={list}
  aria-label={reading ? 'Matrix row order' : 'Training panel order'}
  class:dragging={drag !== null}
  onpointermove={dragOver}
  onpointerup={drop}
  onpointercancel={cancelDrag}
  onlostpointercapture={cancelDrag}
>
  {#each preview as block, index (block)}
    {@const label = labels[block]}
    <li
      class:with-options={reading !== undefined}
      class:moving={drag?.source === block}
    >
      <button
        type="button"
        class="handle"
        aria-label={`Move ${label}`}
        aria-describedby={instructionsId}
        aria-keyshortcuts="ArrowUp ArrowDown"
        title={`Drag ${label} or use the up and down arrows`}
        onpointerdown={(event) => beginDrag(event, block)}
        onkeydown={(event) => moveWithKey(event, block, index)}
      >
        <Icon
          name="menu"
          size={16}
        />
      </button>
      {#if reading}
        <div class="reading">
          {@render reading(block)}
        </div>
      {:else}
        <span
          class="position"
          aria-hidden="true"
        >
          {index + 1}
        </span>
        <span class="panel-name">{label}</span>
      {/if}
      <div class="moves">
        <IconButton
          size="sm"
          icon="chevron"
          label={`Move ${label} up`}
          disabled={index === 0 || drag !== null}
          onclick={() => move(block, order[index - 1])}
        />
        <IconButton
          size="sm"
          icon="chevron"
          label={`Move ${label} down`}
          disabled={index === order.length - 1 || drag !== null}
          onclick={() => move(block, order[index + 1])}
        />
      </div>
      {#if options}
        <div class="row-options">{@render options(block)}</div>
      {/if}
    </li>
  {/each}
</ol>
<span
  class="sr-only"
  role="status"
>
  {announcement}
</span>

<style>
  @import './training-layout-editor.css';
</style>
