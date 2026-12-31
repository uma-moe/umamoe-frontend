<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import { CAREER_STAT_KEYS } from '@/components/game/career-types';
  import WidgetEditor from '../widgets/WidgetEditor.svelte';
  import WidgetPanel from '../widgets/WidgetPanel.svelte';
  import { WIDGET_IDS, isWidgetId, type HudWidget, type WidgetId } from '../widgets/widget';
  import { energyWidget, newWidget, widgetExamples } from '../widgets/widget-example';
  import type { LayoutEditSource } from './editor-tabs';
  import { getHudCanvas } from './hud-canvas.svelte';
  import { HUD_PARTS, partDefinition, partsOf, type HudPart } from './hud-parts';
  import PaletteCard from './PaletteCard.svelte';
  import { PANEL_SIZES } from './training-panel-fit';
  import InspectorSection from './InspectorSection.svelte';
  import {
    DEFAULT_TRAINING_ORDER,
    blockLabel,
    type BuiltInBlock,
    type TrainingBlock
  } from './training-layout';

  interface Props {
    widgets: HudWidget[];
    source: LayoutEditSource;
    /** A saved widget to open in the code editor when the palette appears. */
    editing?: WidgetId;
    /** Clears `editing`, because the palette appears again after every block selection. */
    oneditclose: () => void;
    onwidgets: (next: HudWidget[]) => void;
    onselect: (block: TrainingBlock) => void;
  }

  let { widgets, source, editing, oneditclose, onwidgets, onselect }: Props = $props();

  const canvas = getHudCanvas();
  const surface = $derived(canvas.surface);

  let draft = $state<HudWidget | undefined>(
    untrack(() => widgets.find((widget) => widget.id === editing))
  );

  const groups: { label: string; blocks: BuiltInBlock[] }[] = [
    { label: 'Panels', blocks: [...DEFAULT_TRAINING_ORDER] },
    { label: 'Stats', blocks: [...CAREER_STAT_KEYS] },
    { label: 'Status', blocks: withoutStats(partsOf('header')) },
    { label: 'Training', blocks: partsOf('training') },
    { label: 'Support deck', blocks: partsOf('deck') },
    { label: 'Career', blocks: [...partsOf('skills'), ...partsOf('details'), ...partsOf('footer')] }
  ];
  const available = $derived(
    groups
      .map(({ label, blocks }) => ({ label, blocks: blocks.filter(isOffered) }))
      .filter((group) => group.blocks.length > 0)
  );
  const slot = $derived(WIDGET_IDS.find((id) => !widgets.some((widget) => widget.id === id)));
  const stored = $derived(widgets.filter((widget) => !widget.visible));
  const examples = $derived(
    slot ? widgetExamples.map((example) => newWidget(widgets, slot, example)) : []
  );

  function closeEditor() {
    draft = undefined;
    oneditclose();
  }

  function withoutStats(parts: HudPart[]) {
    return parts.filter((part) => !CAREER_STAT_KEYS.some((key) => key === part));
  }

  function isOffered(block: BuiltInBlock) {
    return block !== 'header' && !surface?.placed.includes(block) && source.isAvailable(block);
  }

  function placedName(block: TrainingBlock) {
    if (isWidgetId(block)) return widgets.find((widget) => widget.id === block)?.name ?? 'Widget';

    return source.names[block] ?? blockLabel(block);
  }

  function sizeOf(block: BuiltInBlock) {
    const part = HUD_PARTS.find((id) => id === block);
    if (part) return partDefinition(part);

    const section = DEFAULT_TRAINING_ORDER.find((id) => id === block);
    return PANEL_SIZES[section ?? 'details'];
  }
</script>

<div class="palette">
  {#each available as group (group.label)}
    <section aria-label={group.label}>
      <h3>{group.label}</h3>
      <div class="cards">
        {#each group.blocks as block (block)}
          {@const size = sizeOf(block)}
          <PaletteCard
            {block}
            name={source.names[block] ?? blockLabel(block)}
            width={size.width}
            height={size.height}
          >
            {#if surface}
              {@render surface.draw(block)}
            {/if}
          </PaletteCard>
        {/each}
      </div>
    </section>
  {/each}

  <section aria-label="Custom widgets">
    <h3>Custom widgets</h3>
    <div class="cards">
      {#each stored as widget (widget.id)}
        <PaletteCard
          block={widget.id}
          name={widget.name}
          width={240}
          height={90}
          onedit={() => (draft = widget)}
        >
          <WidgetPanel
            {widget}
            dataJson={source.getWidgetData()}
          />
        </PaletteCard>
      {/each}
      {#each examples as widget (widget.name)}
        <PaletteCard
          block={widget.id}
          name={widget.name}
          width={240}
          height={90}
          onplace={() => onwidgets([...widgets, widget])}
          onedit={() => (draft = widget)}
        >
          <WidgetPanel
            {widget}
            dataJson={source.getWidgetData()}
          />
        </PaletteCard>
      {/each}
    </div>
    {#if slot}
      <Button
        size="sm"
        variant="secondary"
        icon="add"
        onclick={() => {
          if (!slot) return;

          const name = `Widget ${widgets.length + 1}`;
          draft = newWidget(widgets, slot, { ...energyWidget(slot), name });
        }}
      >
        New widget
      </Button>
    {:else}
      <p>All {WIDGET_IDS.length} slots are in use. Delete a widget to make room.</p>
    {/if}
  </section>
</div>

<InspectorSection title="On the HUD">
  <div class="placed">
    {#each surface?.placed ?? [] as block (block)}
      <button
        type="button"
        onclick={() => onselect(block)}
      >
        {placedName(block)}
      </button>
    {/each}
  </div>
</InspectorSection>

{#if draft}
  <WidgetEditor
    {widgets}
    initial={draft}
    dataJson={source.getWidgetData()}
    onapply={(next) => {
      closeEditor();
      onwidgets(next);
    }}
    onclose={closeEditor}
  />
{/if}

<style>
  .palette {
    display: grid;
    gap: 14px;
    padding: 10px;
  }

  section {
    display: grid;
    gap: 6px;
    min-width: 0;
  }

  .placed {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 8.6em), 1fr));
    gap: 1px 6px;
  }

  .placed button {
    min-width: 0;
    min-height: 28px;
    padding: 0 7px;
    overflow: hidden;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }

  .placed button:hover {
    background: rgb(var(--on-surface-rgb) / 0.07);
  }

  .placed button:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: -2px;
  }

  h3 {
    margin: 0;
    font-size: var(--font-sm);
    font-weight: 700;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 8.6em), 1fr));
    align-items: end;
    gap: 6px;
  }

  section :global(.ui-button) {
    justify-self: start;
    min-height: var(--control-height);
    height: var(--control-height);
    padding: 0 10px;
  }

  p {
    margin: 0;
    color: var(--text-secondary);
  }
</style>
