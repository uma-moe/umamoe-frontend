<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import ColorField from '@/components/controls/ColorField.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import { theme } from '@/stores/theme';
  import { BLOCK_STYLE_LIMITS, type BlockStyle } from './block-style';

  interface Props {
    style: BlockStyle;
    onchange: (change: BlockStyle) => void;
  }

  let { style, onchange }: Props = $props();

  const light = $derived($theme === 'light');
  const colors = $derived([
    { key: 'fill', label: 'Background', initial: light ? '#ffffff' : '#161616' },
    { key: 'textColor', label: 'Text', initial: light ? '#111827' : '#ffffff' },
    { key: 'borderColor', label: 'Border', initial: light ? '#d1d5db' : '#3a3a3a' }
  ] as const);
  const sliders = [
    { key: 'fillOpacity', label: 'Opacity', unit: '%', initial: 100 },
    { key: 'borderWidth', label: 'Border', unit: 'px', initial: 1 },
    { key: 'radius', label: 'Corners', unit: 'px', initial: 0 },
    { key: 'padding', label: 'Padding', unit: 'px', initial: 0 }
  ] as const;
</script>

<div class="colors">
  {#each colors as { key, label, initial } (key)}
    <ColorField
      id={`block-${key}`}
      {label}
      value={style[key] ?? initial}
      onchange={(color) => onchange({ [key]: color })}
    />
  {/each}
</div>
{#each sliders as { key, label, unit, initial } (key)}
  <Slider
    inline
    id={`block-${key}`}
    {label}
    {unit}
    min={BLOCK_STYLE_LIMITS[key].min}
    max={BLOCK_STYLE_LIMITS[key].max}
    step={1}
    value={style[key] ?? initial}
    onchange={(value) => onchange({ [key]: value })}
  />
{/each}
<Button
  size="sm"
  variant="ghost"
  onclick={() =>
    onchange({
      fill: undefined,
      fillOpacity: undefined,
      textColor: undefined,
      borderColor: undefined,
      borderWidth: undefined,
      radius: undefined,
      padding: undefined
    })}
>
  Reset style
</Button>

<style>
  .colors {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr));
    gap: 0 8px;
  }
</style>
