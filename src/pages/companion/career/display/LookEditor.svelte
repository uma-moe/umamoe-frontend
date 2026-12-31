<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import ColorField from '@/components/controls/ColorField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import { CAREER_STAT_KEYS, CAREER_STAT_LABELS } from '@/components/game/career-types';
  import { theme } from '@/stores/theme';
  import { HUD_SCALE, lookColor, type LookColor } from './hud-look';
  import type { TrainingDisplay } from './training-display';

  let { draft = $bindable() }: { draft: TrainingDisplay } = $props();

  const palettes = [
    { value: 'game', label: 'Game' },
    { value: 'colorblind', label: 'Color blind' },
    { value: 'plain', label: 'Plain' }
  ];
  const highlights = [
    { value: 'best', label: 'Best offer' },
    { value: 'all', label: 'All' },
    { value: 'none', label: 'None' }
  ];
  const dividers = [
    { value: 'full', label: 'Normal' },
    { value: 'faint', label: 'Faint' },
    { value: 'none', label: 'None' }
  ];
  const signals: { key: LookColor; label: string }[] = [
    { key: 'good', label: 'Best and gains' },
    { key: 'high', label: 'Strong' },
    { key: 'warn', label: 'Caution' },
    { key: 'bad', label: 'Danger' }
  ];

  const customized = $derived(Object.keys(draft.look.colors).length > 0);
</script>

{#snippet color(key: LookColor, label: string)}
  <ColorField
    id={`hud-color-${key}`}
    {label}
    value={lookColor(draft.look, key, $theme === 'light' ? 'light' : 'dark')}
    onchange={(value) => (draft.look.colors[key] = value)}
  />
{/snippet}

<div class="controls look">
  <div class="group">
    <div class="setting">
      <strong>Palette</strong>
      <SegmentedControl
        label="Palette"
        compact
        options={palettes}
        value={draft.look.palette}
        onchange={(palette) => {
          if (palette !== 'game' && palette !== 'colorblind' && palette !== 'plain') return;

          draft.look.palette = palette;
          draft.look.colors = {};
        }}
      />
    </div>
    <div class="setting">
      <strong title="Tints training columns and deck rows">Highlights</strong>
      <SegmentedControl
        label="Highlights"
        compact
        options={highlights}
        value={draft.look.highlight}
        onchange={(highlight) => {
          if (highlight === 'best' || highlight === 'all' || highlight === 'none')
            draft.look.highlight = highlight;
        }}
      />
    </div>
    <div class="setting">
      <strong>Dividers</strong>
      <SegmentedControl
        label="Dividers"
        compact
        options={dividers}
        value={draft.look.dividers}
        onchange={(next) => {
          if (next === 'full' || next === 'faint' || next === 'none') draft.look.dividers = next;
        }}
      />
    </div>
    <Slider
      inline
      id="hud-scale"
      label="Scale"
      unit="%"
      min={HUD_SCALE.min}
      max={HUD_SCALE.max}
      step={HUD_SCALE.step}
      value={draft.look.scale}
      onchange={(scale) => (draft.look.scale = scale)}
    />
    <Slider
      inline
      id="hud-backdrop"
      label="Backdrop"
      unit="%"
      min={0}
      max={100}
      step={5}
      value={draft.look.backdrop}
      onchange={(backdrop) => (draft.look.backdrop = backdrop)}
    />
  </div>
  <fieldset class="group">
    <legend>Stat colors</legend>
    <div class="checks">
      {#each CAREER_STAT_KEYS as key (key)}
        {@render color(key, CAREER_STAT_LABELS[key].full)}
      {/each}
    </div>
  </fieldset>
  <fieldset class="group">
    <legend>Signal colors</legend>
    <div class="checks">
      {#each signals as { key, label } (key)}
        {@render color(key, label)}
      {/each}
    </div>
    {#if customized}
      <Button
        size="sm"
        variant="ghost"
        onclick={() => (draft.look.colors = {})}
      >
        Reset colors
      </Button>
    {/if}
  </fieldset>
</div>

<style>
  @import './setting-row.css';
  @import './check-grid.css';
  @import './inspector-controls.css';

  .look {
    display: grid;
    gap: 14px;
    padding: 10px;
  }

  .group {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0 0 4px;
    font-size: var(--font-sm);
    font-weight: 700;
  }
</style>
