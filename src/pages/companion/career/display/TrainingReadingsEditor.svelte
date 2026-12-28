<script lang="ts">
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import {
    MATRIX_LABELS,
    MIN_READING_SIZE,
    READING_SIZE_LIMIT,
    READING_STEP,
    type MatrixRow
  } from './hud-numbers';
  import { rows, HUD_SECTIONS } from './hud-options';
  import { OFFER_DETAILS, type TrainingDisplay } from './training-display';
  import TrainingLayoutEditor from './TrainingLayoutEditor.svelte';

  const cardOrder: MatrixRow[] = [
    'evScore',
    'totalGain',
    'rainbows',
    'statBreakdown',
    'skillPoints',
    'partners',
    'energy',
    'failRate'
  ];
  let { draft = $bindable() }: { draft: TrainingDisplay } = $props();

  const matrix = $derived(draft.hud.training === 'matrix');
  const selectedDetails = $derived(OFFER_DETAILS.filter((key) => draft.rows[key]));
</script>

{#snippet toggle(key: keyof TrainingDisplay['rows'])}
  {@const label = rows.find((row) => row.key === key)?.label ?? key}
  <Checkbox
    id={`training-row-${key}`}
    label={key === 'energy' ? 'Energy' : label}
    ariaLabel={label}
    bind:checked={draft.rows[key]}
    disabled={selectedDetails.length === 1 && selectedDetails[0] === key}
  />
{/snippet}

{#snippet marker(key: (typeof HUD_SECTIONS.partners.readings)[number]['key'])}
  <Checkbox
    id={`hud-${key}`}
    label={HUD_SECTIONS.partners.readings.find((row) => row.key === key)?.label ?? key}
    bind:checked={draft.hud.show[key]}
  />
{/snippet}

{#snippet options(key: MatrixRow)}
  {#if key === 'evScore'}
    {@render toggle('recommendation')}
    {@render marker('evBars')}
  {:else if key === 'rainbows'}
    {@render marker('rainbowMarkers')}
  {:else if key === 'partners'}
    {@render marker('partnerBonds')}
    {@render marker('hintMarkers')}
  {/if}
{/snippet}

{#snippet reading(key: MatrixRow)}
  {@render toggle(key)}
  {#if key === 'evScore' || key === 'totalGain' || key === 'energy' || key === 'skillPoints' || key === 'failRate'}
    <Slider
      inline
      disabled={!draft.rows[key]}
      hideLabel
      id={`hud-size-${key}`}
      label={`${MATRIX_LABELS[key]} size`}
      unit="%"
      min={MIN_READING_SIZE}
      max={READING_SIZE_LIMIT}
      step={READING_STEP}
      value={draft.numbers.matrix[key]}
      onchange={(size) => (draft.numbers.matrix[key] = size)}
    />
  {/if}
{/snippet}

<fieldset class="settings-group">
  <legend>{matrix ? 'Matrix rows' : 'Card details'}</legend>
  {#if matrix}
    <TrainingLayoutEditor
      order={draft.numbers.matrix.order}
      labels={MATRIX_LABELS}
      {reading}
      {options}
      onchange={(order) => (draft.numbers.matrix.order = order)}
    />
  {:else}
    <div class="checks">
      {#each cardOrder as key (key)}
        {@render toggle(key)}
        {@render options(key)}
      {/each}
    </div>
  {/if}
</fieldset>

<fieldset class="settings-group">
  <legend>Training extras</legend>
  <div class="checks">
    {@render toggle('raceCallout')}
    {@render toggle('actions')}
    {@render toggle('levels')}
    {@render marker('trainingIcons')}
  </div>
</fieldset>

<style>
  @import './panel-settings.css';
</style>
