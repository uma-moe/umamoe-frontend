<script
  lang="ts"
  generics="Key extends string"
>
  import { onDestroy, tick } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { moveTrainingBlock } from './training-layout';

  interface Props {
    order: Key[];
    labels: Record<Key, string>;
    matrix?: boolean;
    onchange: (next: Key[]) => void;
  }

  interface Drag {
    source: Key;
    pointerId: number;
    startY: number;
    viewport: HTMLElement | null;
  }

  const instructionsId = $props.id();
  let { order, labels, matrix = false, onchange }: Props = $props();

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
    // The list keeps capture while the keyed handle moves between rows.
    list.setPointerCapture(event.pointerId);
    drag = {
      source,
      pointerId: event.pointerId,
      startY: event.clientY,
      viewport: list.closest<HTMLElement>('.dialog-panel .content')
    };
  }

  function blockAt(y: number) {
    for (let index = 0; index < order.length; index += 1) {
      const row = list.children.item(index);
      if (row && y < row.getBoundingClientRect().bottom) return order[index];
    }

    return order.at(-1);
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

<p class="instructions">
  <span id={instructionsId}>Drag a handle or use the up and down arrows.</span>
  {#if matrix}
    Hidden rows keep their position.
  {:else}
    Panels sit side by side where space allows. Hidden panels keep their position.
  {/if}
</p>
<ol
  bind:this={list}
  aria-label={matrix ? 'Matrix row order' : 'Training panel order'}
  class:dragging={drag !== null}
  onpointermove={dragOver}
  onpointerup={drop}
  onpointercancel={cancelDrag}
  onlostpointercapture={cancelDrag}
>
  {#each preview as block, index (block)}
    {@const label = labels[block]}
    <li class:moving={drag?.source === block}>
      <button
        type="button"
        class="handle"
        aria-label={`Move ${label}`}
        aria-describedby={instructionsId}
        aria-keyshortcuts="ArrowUp ArrowDown"
        title={`Move ${label}`}
        onpointerdown={(event) => beginDrag(event, block)}
        onkeydown={(event) => moveWithKey(event, block, index)}
      >
        <Icon
          name="menu"
          size={18}
        />
      </button>
      <span
        class="position"
        aria-hidden="true"
      >
        {index + 1}
      </span>
      <span class="panel-name">{label}</span>
      <div class="moves">
        <Button
          variant="ghost"
          size="sm"
          icon="chevron"
          ariaLabel={`Move ${label} up`}
          title={`Move ${label} up`}
          disabled={index === 0 || drag !== null}
          onclick={() => move(block, order[index - 1])}
        />
        <Button
          variant="ghost"
          size="sm"
          icon="chevron"
          ariaLabel={`Move ${label} down`}
          title={`Move ${label} down`}
          disabled={index === order.length - 1 || drag !== null}
          onclick={() => move(block, order[index + 1])}
        />
      </div>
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
