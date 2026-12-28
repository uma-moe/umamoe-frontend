<script lang="ts">
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import { CAREER_STAT_KEYS, CAREER_STAT_LABELS } from '@/components/game/career-types';
  import TrainingReadingsEditor from './TrainingReadingsEditor.svelte';
  import HudNumberEditor from './HudNumberEditor.svelte';
  import {
    HUD_SECTIONS,
    header,
    footer,
    nameModes,
    trainingModes,
    gainModes,
    panelOptions
  } from './hud-options';
  import Slider from '@/components/controls/Slider.svelte';
  import {
    CARD_TEXT_SIZE,
    ROW_SPACING,
    SKILL_IMAGE_SIZE,
    DEFAULT_SKILL_IMAGES,
    SKILL_IMAGES,
    TRACK_HEIGHT,
    type CardPreferences,
    type TrainingDisplay
  } from './training-display';
  import { isStatBlock, type BuiltInBlock } from './training-layout';

  interface Props {
    draft: TrainingDisplay;
    card: BuiltInBlock;
    slot?: number;
    slotNames?: string[];
  }

  const columnModes = ['Auto', '1', '2', '3', '4', '5', '6'].map((label, index) => ({
    label,
    value: String(index)
  }));
  const sizing = [
    { value: 'auto', label: 'Fit' },
    { value: 'full', label: 'Fixed' },
    { value: 'summary', label: 'Collapsed' }
  ];
  const labels = [
    { value: 'full', label: 'Full' },
    { value: 'short', label: 'Short' },
    { value: 'hidden', label: 'Hidden' }
  ];
  const alignment = [
    { value: 'left', label: 'Left' },
    { value: 'center', label: 'Center' },
    { value: 'right', label: 'Right' }
  ];

  let { draft = $bindable(), card, slot = $bindable(0), slotNames }: Props = $props();

  let bonds = $state<HTMLFieldSetElement>();

  const preferences = $derived(draft.cards[card]);
  const list = $derived(['training', 'skills', 'deck', 'details'].includes(card));
  const visibility = $derived(panelOptions(card));

  function update(change: CardPreferences) {
    const next = { ...preferences, ...change };
    if (Object.values(next).every((value) => value === undefined)) {
      delete draft.cards[card];
      return;
    }

    draft.cards[card] = next;
  }

  $effect(() => {
    if (!slot || !bonds) return;

    bonds.scrollIntoView({ block: 'nearest' });
  });
</script>

{#snippet readings(section: keyof typeof HUD_SECTIONS)}
  <div class="checks">
    {#each HUD_SECTIONS[section].readings as item (item.key)}
      <Checkbox
        id={`hud-${item.key}`}
        label={item.label}
        bind:checked={draft.hud.show[item.key]}
      />
    {/each}
  </div>
{/snippet}

<div class="settings-group">
  {#if card === 'deck'}
    <div class="setting">
      <strong>Layout</strong>
      <SegmentedControl
        label="Deck layout"
        compact
        options={HUD_SECTIONS.deck.modes}
        bind:value={draft.hud.deck}
      />
    </div>
    {#if draft.hud.deck === 'grid'}
      <div class="setting">
        <strong>Columns</strong>
        <SegmentedControl
          label="Columns"
          compact
          options={columnModes}
          value={String(draft.hud.deckColumns)}
          onchange={(value) => (draft.hud.deckColumns = Number(value))}
        />
      </div>
    {/if}
    <div class="setting">
      <strong>Names</strong>
      <SegmentedControl
        label="Names"
        compact
        options={nameModes}
        bind:value={draft.hud.deckNames}
      />
    </div>
  {:else if card === 'training'}
    <div class="setting">
      <strong>Layout</strong>
      <SegmentedControl
        label="Offer layout"
        compact
        options={trainingModes}
        bind:value={draft.hud.training}
      />
    </div>
    <div class="setting">
      <strong>Stat gains</strong>
      <SegmentedControl
        label="Stat gains"
        compact
        options={gainModes}
        bind:value={draft.hud.gains}
      />
    </div>
    <div class="setting">
      <strong>Partners</strong>
      <SegmentedControl
        label="Partners"
        compact
        options={HUD_SECTIONS.partners.modes}
        bind:value={draft.hud.partners}
      />
    </div>
  {:else if card === 'header'}
    <div class="setting">
      <strong>Stats</strong>
      <SegmentedControl
        label="Stats"
        compact
        options={HUD_SECTIONS.stats.modes}
        bind:value={draft.hud.stats}
      />
    </div>
  {:else if card === 'skills'}
    <div class="setting">
      <strong>Hints</strong>
      <SegmentedControl
        label="Skill hints"
        compact
        options={HUD_SECTIONS.skills.modes}
        bind:value={draft.hud.skills}
      />
    </div>
  {/if}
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
    {#if card === 'skills'}
      {#each SKILL_IMAGES as image (image.key)}
        {#if image.key !== 'learnedIconSize' || draft.hud.show.learned}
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
        {/if}
      {/each}
    {/if}
    {#if card === 'skills' || card === 'details'}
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
  {:else if card === 'timeline'}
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
</div>

{#if card === 'deck'}
  <fieldset
    bind:this={bonds}
    class="settings-group"
  >
    <legend>Bond values</legend>
    {#if draft.hud.show.bondValues}
      <HudNumberEditor
        target="bond"
        bind:numbers={draft.numbers}
        bind:slot
        {slotNames}
      />
    {:else}
      <Checkbox
        id="show-bond-values"
        label="Show bond values"
        bind:checked={draft.hud.show.bondValues}
      />
    {/if}
  </fieldset>
  <fieldset class="settings-group">
    <legend>Support cards</legend>
    <Checkbox
      id="hud-hideMaxed"
      label="Hide cards at 100 bond"
      bind:checked={draft.hud.hideMaxed}
    />
    {@render readings('deck')}
  </fieldset>
{:else if card === 'training'}
  <TrainingReadingsEditor bind:draft />
{:else if card === 'header'}
  <fieldset class="settings-group">
    <legend>Turn readings</legend>
    <div class="checks">
      {#each header as item (item.key)}
        <Checkbox
          id={`training-header-${item.key}`}
          label={item.label}
          bind:checked={draft.header[item.key]}
        />
      {/each}
    </div>
    {#if draft.header.stats}
      <strong>Individual stats</strong>
      <div class="checks">
        {#each CAREER_STAT_KEYS as key (key)}
          <Checkbox
            id={`training-stat-${key}`}
            label={CAREER_STAT_LABELS[key].full}
            bind:checked={draft.stats[key]}
          />
        {/each}
      </div>
      {@render readings('stats')}
    {/if}
  </fieldset>
  <div class="settings-group">
    {#if draft.header.stats}
      <fieldset>
        <legend>Stat values</legend>
        <HudNumberEditor
          target="stat"
          bind:numbers={draft.numbers}
        />
      </fieldset>
    {/if}
    {#if draft.header.rating}
      <fieldset>
        <legend>Rating score</legend>
        <HudNumberEditor
          target="rating"
          bind:numbers={draft.numbers}
        />
      </fieldset>
    {/if}
  </div>
{:else if isStatBlock(card)}
  <fieldset class="settings-group">
    <legend>{CAREER_STAT_LABELS[card].full} value</legend>
    <HudNumberEditor
      target={{ stat: card }}
      bind:numbers={draft.numbers}
    />
  </fieldset>
  <fieldset class="settings-group">
    <legend>Appearance</legend>
    <div class="setting">
      <strong>Label</strong>
      <SegmentedControl
        label="Stat label"
        compact
        options={labels}
        value={preferences?.label ?? 'full'}
        onchange={(label) => {
          if (label === 'full' || label === 'short' || label === 'hidden') update({ label });
        }}
      />
    </div>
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
    <div class="checks">
      <Checkbox
        id="stat-bar"
        label="Progress bar"
        checked={preferences?.statBar ?? draft.hud.stats === 'bars'}
        onchange={(statBar) => update({ statBar })}
      />
      {#each HUD_SECTIONS.stats.readings as item (item.key)}
        <Checkbox
          id={`hud-${item.key}`}
          label={item.label}
          checked={preferences?.[item.key] ?? draft.hud.show[item.key]}
          onchange={(checked) => update({ [item.key]: checked })}
        />
      {/each}
    </div>
  </fieldset>
{:else if card === 'timeline' || card === 'skills' || card === 'details'}
  <fieldset class="settings-group">
    <legend>{HUD_SECTIONS[card].label}</legend>
    {@render readings(card)}
  </fieldset>
{:else if card === 'footer'}
  <fieldset class="settings-group">
    <legend>Run details</legend>
    <div class="checks">
      {#each footer as item (item.key)}
        <Checkbox
          id={`training-footer-${item.key}`}
          label={item.label}
          bind:checked={draft.footer[item.key]}
        />
      {/each}
    </div>
  </fieldset>
{/if}

<fieldset class="settings-group">
  <legend>Panel behavior</legend>
  {#if !isStatBlock(card)}
    <div class="setting">
      <strong>Size mode</strong>
      <SegmentedControl
        label="Panel size mode"
        compact
        options={sizing}
        value={preferences?.detail ?? 'auto'}
        onchange={(mode) => {
          if (mode === 'auto' || mode === 'full' || mode === 'summary') {
            update({ detail: mode === 'auto' ? undefined : mode });
          }
        }}
      />
    </div>
  {/if}
  {#if visibility.length}
    <div class="checks">
      {#each visibility as item (item.key)}
        <Checkbox
          id={`training-panel-${item.key}`}
          label={visibility.length === 1 ? `Show ${item.label.toLowerCase()}` : item.label}
          bind:checked={draft.panels[item.key]}
        />
      {/each}
    </div>
  {:else if isStatBlock(card)}
    <Checkbox
      id={`training-stat-${card}`}
      label={`Show ${CAREER_STAT_LABELS[card].full}`}
      bind:checked={draft.stats[card]}
    />
  {/if}
</fieldset>

<style>
  @import './panel-settings.css';

  .setting {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
</style>
