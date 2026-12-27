<script lang="ts">
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import { isWidgetId } from '../widgets/widget';
  import { CARD_TEXT_SIZE, type CardPreferences, type TrainingCards } from './training-display';
  import {
    isStatBlock,
    TRAINING_BLOCK_LABELS,
    TRAINING_BLOCKS,
    type BuiltInBlock
  } from './training-layout';

  interface Props {
    cards: TrainingCards;
    card: BuiltInBlock;
  }

  const blocks = TRAINING_BLOCKS.filter((id): id is BuiltInBlock => !isWidgetId(id));
  const options = blocks.map((value) => ({ value, label: TRAINING_BLOCK_LABELS[value] }));
  const detailOptions = [
    { value: 'auto', label: 'Auto' },
    { value: 'full', label: 'Full' },
    { value: 'summary', label: 'Summary' }
  ];

  let { cards = $bindable(), card = $bindable() }: Props = $props();

  const preferences = $derived(cards[card]);

  function update(change: CardPreferences) {
    const next = { ...preferences, ...change };
    if (next.size === undefined && next.detail === undefined) {
      delete cards[card];
      return;
    }

    cards[card] = next;
  }

  function changeDetail(value: string) {
    if (value === 'auto') update({ detail: undefined });
    else if (value === 'full' || value === 'summary') update({ detail: value });
  }
</script>

<div class="card-options">
  <SelectField
    id="training-card"
    label="Card"
    {options}
    value={card}
    onchange={(value) => {
      const selected = blocks.find((id) => id === value);
      if (selected) card = selected;
    }}
  />
  {#if isStatBlock(card)}
    <p>These settings apply when the stat is separate from the turn header.</p>
  {/if}

  <Slider
    id="card-text-size"
    label="Text size"
    unit="%"
    min={CARD_TEXT_SIZE.min}
    max={CARD_TEXT_SIZE.max}
    step={CARD_TEXT_SIZE.step}
    value={preferences?.size ?? 100}
    onchange={(size) => update({ size })}
  />

  <div class="detail">
    <strong>Detail level</strong>
    <SegmentedControl
      label="Detail level"
      options={detailOptions}
      compact
      value={preferences?.detail ?? 'auto'}
      onchange={changeDetail}
    />
  </div>
  <p>
    {#if preferences?.detail === 'summary'}
      Select the summary to open the full card.
    {:else if preferences?.detail === 'full'}
      Scroll inside a small card to see all its readings.
    {:else}
      Small cards switch to a summary when space runs out.
    {/if}
  </p>
</div>

<style>
  .card-options {
    display: grid;
    gap: var(--space-3);
    grid-template-columns: minmax(0, 1fr);
    font-size: var(--font-sm);
  }

  .detail {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  p {
    margin: 0;
    color: var(--text-secondary);
  }
</style>
