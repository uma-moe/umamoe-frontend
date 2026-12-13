<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import type { CompanionStageLayout } from '../../companion-scale';
  import {
    TRAINING_BLOCK_LABELS,
    moveTrainingBlock,
    trainingRows,
    type TrainingBlock
  } from './training-layout';

  interface Props {
    layout: CompanionStageLayout;
    order: TrainingBlock[];
    blocks: Record<TrainingBlock, Snippet | undefined>;
    editing: boolean;
    onreorder: (order: TrainingBlock[]) => void;
    onhide: (block: TrainingBlock) => void;
    oncancel: () => void;
  }

  interface Drag {
    block: TrainingBlock;
    pointer: number;
    handle: HTMLButtonElement;
  }

  let { layout, order, blocks, editing, onreorder, onhide, oncancel }: Props = $props();
  let root: HTMLDivElement;
  let drag = $state.raw<Drag | null>(null);
  let target = $state<TrainingBlock | undefined>();
  let announcement = $state('');

  const rows = $derived(
    trainingRows({ layout, order, editing, visible: (block) => Boolean(blocks[block]) })
  );
  const visible = $derived(rows.flat());

  function focusHandle(block: TrainingBlock) {
    root
      ?.querySelector<HTMLButtonElement>(`[data-training-block="${block}"] .panel-handle`)
      ?.focus({ preventScroll: true });
  }

  async function hide(block: TrainingBlock) {
    const index = visible.indexOf(block);
    onhide(block);
    await tick();

    announcement = `${TRAINING_BLOCK_LABELS[block]} hidden. Use Visibility to restore it.`;
    focusHandle(visible[index] ?? 'header');
  }

  async function move(source: TrainingBlock, destination: TrainingBlock | undefined) {
    if (!editing || !destination || destination === source) return;

    onreorder(moveTrainingBlock(order, source, destination));
    await tick();

    const position = visible.indexOf(source) + 1;
    announcement = `${TRAINING_BLOCK_LABELS[source]} moved to position ${position} of ${visible.length}.`;
    focusHandle(source);
  }

  function moveWithKey(event: KeyboardEvent, block: TrainingBlock) {
    if (drag) return;

    const previous = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
    const next = event.key === 'ArrowDown' || event.key === 'ArrowRight';
    if (!previous && !next) return;

    event.preventDefault();
    void move(block, visible[visible.indexOf(block) + (previous ? -1 : 1)]);
  }

  function startDrag(
    event: PointerEvent & { currentTarget: HTMLButtonElement },
    block: TrainingBlock
  ) {
    if (drag || !event.isPrimary || event.button !== 0) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    drag = { block, pointer: event.pointerId, handle: event.currentTarget };
  }

  function panelAt(event: PointerEvent) {
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const panel = hit?.closest<HTMLElement>('[data-training-block]');
    if (!panel || !root.contains(panel)) return;

    return visible.find((block) => block === panel.dataset.trainingBlock);
  }

  function trackDrag(event: PointerEvent) {
    if (drag?.pointer !== event.pointerId) return;

    target = panelAt(event);
  }

  function cancelDrag() {
    if (!drag) return;

    const { handle, pointer } = drag;
    drag = null;
    target = undefined;
    if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
  }

  function drop(event: PointerEvent) {
    if (drag?.pointer !== event.pointerId) return;

    const { block } = drag;
    const destination = panelAt(event);
    cancelDrag();
    void move(block, destination);
  }

  function handleEscape(event: KeyboardEvent) {
    if (!editing || event.key !== 'Escape' || event.defaultPrevented) return;
    if (document.querySelector('dialog[open]')) return;
    if (event.target instanceof Element && event.target.closest('[popover]')) return;

    event.preventDefault();
    if (drag) cancelDrag();
    else oncancel();
  }

  $effect(() => {
    if (drag && (!editing || !visible.includes(drag.block))) cancelDrag();
  });
</script>

<svelte:window
  onblur={cancelDrag}
  onkeydown={handleEscape}
/>

<div
  bind:this={root}
  class:dragging={drag !== null}
>
  {#each rows as row (row[0])}
    <div
      class="training-row"
      class:docked={layout === 'tall'}
      class:stacked={layout === 'tall' && row.length === 3}
    >
      {#each row as block (block)}
        {@const name = TRAINING_BLOCK_LABELS[block]}
        {@const index = visible.indexOf(block)}
        {@const isTarget = target === block && drag && drag.block !== block}
        <div
          data-training-block={block}
          class:moving={drag?.block === block}
          class:destination={isTarget}
        >
          {#if editing}
            <div class="panel-tools">
              <button
                type="button"
                class="panel-handle"
                aria-label={`Move ${name}`}
                aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
                title={`Drag to move ${name} or use the arrow keys`}
                onpointerdown={(event) => startDrag(event, block)}
                onpointermove={trackDrag}
                onpointerup={drop}
                onpointercancel={cancelDrag}
                onlostpointercapture={cancelDrag}
                onkeydown={(event) => moveWithKey(event, block)}
              >
                <Icon
                  name="menu"
                  size={16}
                />
                <span>{name}</span>
              </button>
              {#if isTarget && drag}
                <span class="placement">
                  {index < visible.indexOf(drag.block) ? 'Move before' : 'Move after'}
                </span>
              {/if}
              <Button
                icon="arrow-left"
                variant="ghost"
                size="sm"
                ariaLabel={`Move ${name} earlier`}
                title="Move earlier"
                disabled={index === 0}
                onclick={() => move(block, visible[index - 1])}
              />
              <Button
                icon="arrow-right"
                variant="ghost"
                size="sm"
                ariaLabel={`Move ${name} later`}
                title="Move later"
                disabled={index === visible.length - 1}
                onclick={() => move(block, visible[index + 1])}
              />
              {#if block !== 'header'}
                <Button
                  icon="eye-off"
                  variant="ghost"
                  size="sm"
                  ariaLabel={`Hide ${name}`}
                  title={`Hide ${name}`}
                  onclick={() => hide(block)}
                />
              {/if}
            </div>
          {/if}
          <div class="panel-body">
            {@render blocks[block]?.()}
          </div>
        </div>
      {/each}
    </div>
  {/each}
  <span
    class="sr-only"
    role="status"
  >
    {announcement}
  </span>
</div>

<style>
  @import './training-layout.css';
</style>
