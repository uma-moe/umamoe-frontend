<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { CAREER_STAT_KEYS } from '@/components/game/career-types';
  import TrainingLayoutEditor from './TrainingLayoutEditor.svelte';
  import FloatingEditor from './FloatingEditor.svelte';
  import SavedLayouts from './SavedLayouts.svelte';
  import TrainingCardEditor from './TrainingCardEditor.svelte';
  import {
    DEFAULT_TRAINING_ORDER,
    TRAINING_BLOCK_LABELS,
    type BuiltInBlock
  } from './training-layout';
  import { panels, footer, resetPanel } from './hud-options';
  import { readTrainingDisplay, type TrainingDisplay } from './training-display';

  interface Props {
    draft: TrainingDisplay;
    target: BuiltInBlock | 'panels';
    slot: number;
    slotNames: string[];
    editingLayout: boolean;
    splitStats: boolean;
    onselect: (target: BuiltInBlock | 'panels') => void;
    onapply: (next: TrainingDisplay) => void;
    onclose: () => void;
  }

  let {
    draft = $bindable(),
    target,
    slot = $bindable(),
    slotNames,
    editingLayout,
    splitStats,
    onselect,
    onapply,
    onclose
  }: Props = $props();

  const blocks = $derived<BuiltInBlock[]>(
    splitStats ? [...DEFAULT_TRAINING_ORDER, ...CAREER_STAT_KEYS] : [...DEFAULT_TRAINING_ORDER]
  );
  const options = $derived([
    { value: 'panels', label: 'All panels' },
    ...blocks.map((value) => ({ value, label: TRAINING_BLOCK_LABELS[value] }))
  ]);

  function selectPanel(value: string) {
    if (value === 'panels') {
      onselect(value);
      return;
    }

    const next = blocks.find((id) => id === value);
    if (next) onselect(next);
  }
</script>

{#snippet controls()}
  <div class="settings-bar">
    <SelectField
      id="training-card"
      label="Panel"
      hideLabel
      {options}
      value={target}
      onchange={selectPanel}
    />
    {#if target === 'panels' && editingLayout}
      <Button
        variant="ghost"
        size="sm"
        ariaLabel="Reset defaults"
        onclick={() =>
          (draft = readTrainingDisplay({ widgets: draft.widgets, presets: draft.presets }))}
      >
        Reset
        <span class="reset-target">{' defaults'}</span>
      </Button>
    {:else if target !== 'panels'}
      <Button
        variant="ghost"
        size="sm"
        ariaLabel="Reset panel"
        onclick={() => resetPanel(draft, target)}
      >
        Reset
        <span class="reset-target">{' panel'}</span>
      </Button>
    {/if}
  </div>
  {#key target}
    <div class="panel-settings-scroll">
      <div class="display-options">
        {#if target === 'panels'}
          {#if editingLayout}
            <SavedLayouts bind:draft />
          {/if}
          <fieldset class="settings-group">
            <legend>Career Helper</legend>
            <div class="checks">
              {#each panels as item (item.key)}
                <Checkbox
                  id={`training-panel-${item.key}`}
                  label={item.label}
                  bind:checked={draft.panels[item.key]}
                />
              {/each}
            </div>
          </fieldset>
          <div class="settings-group">
            <fieldset>
              <legend>Footer</legend>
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
            <fieldset disabled={!draft.header.stats}>
              <legend>Individual stats</legend>
              <div class="checks">
                {#each CAREER_STAT_KEYS as key (key)}
                  <Checkbox
                    id={`training-stat-${key}`}
                    label={TRAINING_BLOCK_LABELS[key]}
                    bind:checked={draft.stats[key]}
                  />
                {/each}
              </div>
            </fieldset>
          </div>
          {#if !editingLayout}
            <fieldset class="settings-group">
              <legend>Panel order</legend>
              {#if draft.grids.wide || draft.grids.tall}
                <p>Use Edit layout beside Tools in Career Helper to move or resize panels.</p>
                <Button
                  variant="secondary"
                  size="sm"
                  onclick={() => {
                    draft.grids = { wide: undefined, tall: undefined };
                    draft.fitHeights = {};
                  }}
                >
                  Restore automatic layout for both window sizes
                </Button>
              {:else}
                <TrainingLayoutEditor
                  order={draft.order}
                  labels={TRAINING_BLOCK_LABELS}
                  onchange={(order) => (draft.order = order)}
                />
              {/if}
            </fieldset>
          {/if}
        {:else}
          <TrainingCardEditor
            bind:draft
            card={target}
            bind:slot
            {slotNames}
          />
        {/if}
      </div>
    </div>
  {/key}
{/snippet}

{#if editingLayout}
  <FloatingEditor
    title="Panel settings"
    {target}
    {onclose}
  >
    {@render controls()}
  </FloatingEditor>
{:else}
  <Dialog
    open
    compact
    title="Customize training"
    maxWidth="740px"
    maxHeight="92dvh"
    {onclose}
  >
    {@render controls()}
    {#snippet actions()}
      {#if target === 'panels'}
        <Button
          variant="ghost"
          size="sm"
          onclick={() =>
            (draft = readTrainingDisplay({ widgets: draft.widgets, presets: draft.presets }))}
        >
          Reset defaults
        </Button>
      {/if}
      <Button
        variant="secondary"
        size="sm"
        onclick={onclose}
      >
        Cancel
      </Button>
      <Button
        variant="primary"
        size="sm"
        onclick={() => onapply($state.snapshot(draft))}
      >
        Apply
      </Button>
    {/snippet}
  </Dialog>
{/if}

<style>
  @import './training-display.css';
  @import './panel-settings.css';
</style>
