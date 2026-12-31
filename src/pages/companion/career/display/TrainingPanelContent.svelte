<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { blockLabel, isStatBlock, type BuiltInBlock } from './training-layout';
  import { getHudCanvas } from './hud-canvas.svelte';
  import { isHudPart, partDefinition } from './hud-parts';
  import { fitTrainingPanel, PANEL_SIZES } from './training-panel-fit';
  import type { CardPreferences } from './training-display';

  interface Props {
    block: BuiltInBlock;
    summary?: string;
    card?: CardPreferences;
    editing: boolean;
    headerWithoutStats?: boolean;
    /** The height in the layout. A panel that grows past it for its content keeps the same zoom. */
    savedHeight?: number;
    onedit: () => void;
    children: Snippet;
  }

  let {
    block,
    summary,
    card,
    editing,
    headerWithoutStats,
    savedHeight = Infinity,
    onedit,
    children
  }: Props = $props();

  const id = $props.id();
  const canvas = getHudCanvas();
  let viewport: HTMLDivElement;
  let width = $state(0);
  let height = $state(0);
  let expanded = $state(false);
  let expandedZoom = $state(1);
  let expandedWidth = $state(0);
  let expandedHeight = $state(0);

  const name = $derived(blockLabel(block));
  const content = $derived(headerWithoutStats ? 'status' : block);
  const fit = $derived(
    fitTrainingPanel(content, width, Math.min(height, savedHeight), card?.detail)
  );
  const fullSize = $derived.by(() => {
    if (card?.detail !== 'full') return undefined;
    if (content !== 'status' && isHudPart(content)) {
      return isStatBlock(content) ? { width: 110, height: 58 } : partDefinition(content);
    }

    return PANEL_SIZES[content];
  });

  function sizeOverlay() {
    const stageZoom = viewport.getBoundingClientRect().width / viewport.offsetWidth;
    expandedWidth = Math.min(920, window.innerWidth - 24);
    expandedHeight = Math.min(560, window.innerHeight - 48);
    expandedZoom = 1 / stageZoom;
  }
</script>

<svelte:window
  onresize={() => {
    if (expanded) sizeOverlay();
  }}
/>

<div
  bind:this={viewport}
  bind:clientWidth={width}
  bind:clientHeight={height}
  class="panel-viewport"
  data-card-text={card?.size}
  style:--hud-spacing={`${card?.spacing ?? 0}px`}
  style:--hud-group-gap={card?.groupGap === undefined ? undefined : `${card.groupGap}px`}
  style:--timeline-thickness={card?.trackHeight === undefined ? undefined : `${card.trackHeight}px`}
  style:--card-text-scale={card?.size === undefined ? undefined : card.size / 100}
  inert={editing}
>
  {#if fit.compact}
    <div class="compact-panel">
      <button
        type="button"
        class="summary"
        title={summary ? `${name}, ${summary}` : name}
        aria-label={`Expand ${name}`}
        aria-expanded={expanded}
        aria-haspopup="dialog"
        popovertarget={id}
      >
        {#if !summary || width >= 205}
          <span>{name}</span>
        {/if}
        {#if summary}
          <strong>{summary}</strong>
        {/if}
        <Icon
          name="expand"
          size={14}
        />
      </button>
      {#if block === 'header' && !expanded}
        <Button
          size="sm"
          icon="edit"
          ariaLabel="Edit layout"
          title="Edit layout"
          variant="ghost"
          onclick={onedit}
        />
        {@render canvas.pageMenu?.()}
      {/if}
    </div>
  {/if}
  <div
    {id}
    class="panel-surface"
    class:full={fullSize !== undefined}
    popover={fit.compact ? 'auto' : undefined}
    role={fit.compact ? 'dialog' : undefined}
    aria-label={fit.compact ? name : undefined}
    style:zoom={fit.compact ? expandedZoom : fit.zoom}
    style:--panel-heading-zoom={fit.compact ? 1 : 1 / fit.zoom}
    style:width={fit.compact ? `${expandedWidth}px` : undefined}
    style:height={fit.compact ? `${expandedHeight}px` : undefined}
    onbeforetoggle={(event) => {
      if (event.newState === 'open') sizeOverlay();
    }}
    ontoggle={(event) => (expanded = event.newState === 'open')}
  >
    {#if fit.compact}
      <div class="expanded-title">
        <strong>{name}</strong>
        <button
          type="button"
          aria-label={`Collapse ${name}`}
          title={`Collapse ${name}`}
          popovertarget={id}
          popovertargetaction="hide"
        >
          <Icon
            name="close"
            size={18}
          />
        </button>
      </div>
    {/if}
    <div
      class="panel-content"
      class:part={isHudPart(block) && !isStatBlock(block)}
      data-align={card?.align}
      style:min-width={fullSize ? `${fullSize.width}px` : undefined}
      style:min-height={fullSize ? `${fullSize.height}px` : undefined}
    >
      {@render children()}
    </div>
  </div>
</div>

<style>
  @import './training-panel-content.css';
</style>
