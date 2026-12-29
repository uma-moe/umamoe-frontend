<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import { CAREER_STAT_KEYS } from '@/components/game/career-types';
  import { isWidgetId } from '../widgets/widget';
  import BlockContentEditor from './BlockContentEditor.svelte';
  import BlockPositionEditor from './BlockPositionEditor.svelte';
  import BlockStyleEditor from './BlockStyleEditor.svelte';
  import { getHudCanvas } from './hud-canvas.svelte';
  import { copyToFamily, resetPanel } from './hud-options';
  import { familyOf, isHudPart, partDefinition } from './hud-parts';
  import InspectorSection from './InspectorSection.svelte';
  import {
    CARD_TEXT_SIZE,
    DEFAULT_SKILL_IMAGES,
    ROW_SPACING,
    SKILL_IMAGES,
    SKILL_IMAGE_SIZE,
    TRACK_HEIGHT,
    type CardPreferences,
    type TrainingDisplay
  } from './training-display';
  import { blockLabel, isSection, type TrainingBlock } from './training-layout';

  interface Props {
    draft: TrainingDisplay;
    block: TrainingBlock;
    names: Partial<Record<TrainingBlock, string>>;
    onstats: (apart: boolean) => void;
    oneditcode: () => void;
    onclose: () => void;
  }

  let { draft = $bindable(), block, names, onstats, oneditcode, onclose }: Props = $props();

  const canvas = getHudCanvas();
  const surface = $derived(canvas.surface);

  const panelSizing = [
    { value: 'auto', label: 'Fit' },
    { value: 'full', label: 'Fixed' },
    { value: 'summary', label: 'Collapsed' }
  ];
  const partSizing = panelSizing.slice(0, 2);
  const headings = [
    { value: 'full', label: 'Full' },
    { value: 'controls', label: 'No title' },
    { value: 'hidden', label: 'Hidden' }
  ];
  const alignment = [
    { value: 'left', label: 'Left' },
    { value: 'center', label: 'Center' },
    { value: 'right', label: 'Right' }
  ];

  const preferences = $derived(draft.cards[block]);
  const placed = $derived(surface?.placed.includes(block) ?? false);
  const family = $derived(familyOf(block));
  const list = $derived(['training', 'skills', 'deck', 'details'].includes(block));
  const headed = $derived(list || block === 'scenario');
  const name = $derived.by(() => {
    if (isWidgetId(block)) {
      return draft.widgets.find((widget) => widget.id === block)?.name ?? 'Widget';
    }

    return names[block] ?? blockLabel(block);
  });

  const content = $derived(JSON.stringify([draft.cards, draft.hud, draft.rows, draft.numbers]));
  $effect(() => {
    content;
    untrack(() => surface?.refit());
  });

  function update(change: CardPreferences) {
    const next = { ...preferences, ...change };
    if (Object.values(next).every((value) => value === undefined)) {
      delete draft.cards[block];
      return;
    }

    draft.cards[block] = next;
  }
</script>

<div class="head">
  <IconButton
    icon="arrow-left"
    size="sm"
    label="Back to widgets"
    onclick={onclose}
  />
  <h3>{name}</h3>
  {#if !isWidgetId(block)}
    <IconButton
      icon="refresh"
      size="sm"
      label={`Reset ${name}`}
      title="Reset these settings"
      onclick={() => !isWidgetId(block) && resetPanel(draft, block)}
    />
  {/if}
</div>

{#if isHudPart(block) && !placed}
  <div class="take-out">
    <Button
      size="sm"
      variant="primary"
      onclick={() => surface?.add(block)}
    >
      Take out of {blockLabel(partDefinition(block).panel)}
    </Button>
  </div>
{/if}

<div class="controls">
  {#if isWidgetId(block)}
    <div class="take-out">
      <Button
        size="sm"
        variant="secondary"
        icon="edit"
        onclick={oneditcode}
      >
        Edit code
      </Button>
    </div>
  {:else}
    {#key block}
      <BlockContentEditor
        bind:draft
        {block}
        {names}
        statsApart={CAREER_STAT_KEYS.every(
          (key) => surface?.placed.includes(key) || !draft.stats[key]
        )}
        {onstats}
        onprefer={update}
      />
    {/key}
    {#if placed}
      <InspectorSection title="Size">
        <Slider
          inline
          id="card-text-size"
          label="Text size"
          unit="%"
          min={CARD_TEXT_SIZE.min}
          max={CARD_TEXT_SIZE.max}
          step={CARD_TEXT_SIZE.step}
          value={preferences?.size ?? 100}
          onchange={(size) => update({ size })}
        />
        {#if list}
          <Slider
            inline
            id="card-row-spacing"
            label="Row spacing"
            min={ROW_SPACING.min}
            max={ROW_SPACING.max}
            step={1}
            unit="px"
            value={preferences?.spacing ?? 0}
            onchange={(spacing) => update({ spacing })}
          />
        {/if}
        {#if block === 'skills' || block === 'details'}
          <Slider
            inline
            id="card-group-spacing"
            label="Group spacing"
            min={0}
            max={16}
            step={1}
            unit="px"
            value={preferences?.groupGap ?? 0}
            onchange={(groupGap) => update({ groupGap })}
          />
        {/if}
        {#if block === 'skills'}
          {#each SKILL_IMAGES as image (image.key)}
            <Slider
              inline
              id={`card-${image.key}`}
              label={image.label}
              min={SKILL_IMAGE_SIZE.min}
              max={SKILL_IMAGE_SIZE.max}
              step={1}
              unit="px"
              value={preferences?.[image.key] ?? DEFAULT_SKILL_IMAGES[image.key]}
              onchange={(size) => update({ [image.key]: size })}
            />
          {/each}
        {:else if block === 'timeline'}
          <Slider
            inline
            id="timeline-thickness"
            label="Bar height"
            min={TRACK_HEIGHT.min}
            max={TRACK_HEIGHT.max}
            step={1}
            unit="px"
            value={preferences?.trackHeight ?? 11}
            onchange={(trackHeight) => update({ trackHeight })}
          />
        {/if}
        <div class="setting">
          <strong title="Fit grows the content with the block. Fixed keeps its size and scrolls.">
            Content
          </strong>
          <SegmentedControl
            label="Panel size mode"
            compact
            options={isSection(block) ? panelSizing : partSizing}
            value={preferences?.detail ?? 'auto'}
            onchange={(mode) => {
              if (mode === 'auto') update({ detail: undefined });
              else if (mode === 'full' || mode === 'summary') update({ detail: mode });
            }}
          />
        </div>
        {#if !isSection(block)}
          <div class="setting">
            <strong>Align</strong>
            <SegmentedControl
              label="Alignment"
              compact
              options={alignment}
              value={preferences?.align ?? 'left'}
              onchange={(align) => {
                if (align === 'left' || align === 'center' || align === 'right') update({ align });
              }}
            />
          </div>
        {/if}
        {#if headed}
          <div class="setting">
            <strong>Heading</strong>
            <SegmentedControl
              label="Panel heading"
              compact
              options={headings}
              value={preferences?.heading ?? 'full'}
              onchange={(heading) => {
                if (heading === 'full') update({ heading: undefined });
                else if (heading === 'controls' || heading === 'hidden') update({ heading });
              }}
            />
          </div>
        {/if}
      </InspectorSection>
    {/if}
  {/if}
  {#if placed}
    <InspectorSection title="Style">
      <BlockStyleEditor
        style={preferences ?? {}}
        onchange={update}
      />
      {#if family && !isWidgetId(block)}
        <Button
          size="sm"
          variant="secondary"
          title="Copies the details, size and style of this block"
          onclick={() => !isWidgetId(block) && copyToFamily(draft, block)}
        >
          Use for all {family.label}
        </Button>
      {/if}
    </InspectorSection>
    <InspectorSection title="Position">
      <BlockPositionEditor {block} />
    </InspectorSection>
  {/if}
</div>

<style>
  @import './setting-row.css';
  @import './inspector-controls.css';

  .head {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0 6px 6px;
    background: var(--card-surface-bg);
  }

  .head :global(.icon-button) {
    width: var(--control-height);
    height: var(--control-height);
  }

  h3 {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    font-size: var(--font-lg);
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .take-out {
    padding: 0 10px 10px;
  }

  .take-out :global(.ui-button) {
    width: 100%;
    min-height: var(--control-height);
    height: var(--control-height);
  }
</style>
