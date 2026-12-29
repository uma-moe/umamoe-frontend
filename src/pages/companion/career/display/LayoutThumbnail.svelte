<script lang="ts">
  import { CAREER_STAT_KEYS } from '@/components/game/career-types';
  import { theme } from '@/stores/theme';
  import type { CompanionStageLayout } from '../../companion-scale';
  import type { WidgetId } from '../widgets/widget';
  import { lookColor } from './hud-look';
  import { thumbnailPanels } from './layout-thumbnail';
  import type { LayoutPreset } from './training-display';
  import { gridColumns, type GridRect } from './training-grid';

  interface Props {
    settings: LayoutPreset['settings'];
    widgets?: WidgetId[];
    layout: CompanionStageLayout;
  }

  let { settings, widgets = [], layout }: Props = $props();

  const WIDTH = 120;
  const HEIGHT = 74;

  const panels = $derived(thumbnailPanels(settings, widgets, layout));
  const rows = $derived(Math.max(1, ...panels.map(({ rect }) => rect.y + rect.h)));
  const columns = $derived(gridColumns(layout));
  // A one-column layout is drawn narrower, the way it sits beside the game.
  const drawnWidth = $derived(layout === 'wide' ? WIDTH : WIDTH * 0.62);
  const offset = $derived((WIDTH - drawnWidth) / 2);
  const tiles = $derived(settings.hud.training === 'tiles');

  function place(rect: GridRect) {
    return {
      x: offset + (rect.x / columns) * drawnWidth + 0.5,
      y: (rect.y / rows) * HEIGHT + 0.5,
      width: Math.max(1, (rect.w / columns) * drawnWidth - 1),
      height: Math.max(1, (rect.h / rows) * HEIGHT - 1)
    };
  }

  function offers(rect: GridRect) {
    const { x, y, width, height } = place(rect);
    const step = (width - 3) / CAREER_STAT_KEYS.length;

    return CAREER_STAT_KEYS.map((key, index) => ({
      key,
      fill: lookColor(settings.look, key, $theme === 'light' ? 'light' : 'dark'),
      x: x + 2 + index * step,
      y: y + 2,
      width: Math.max(0.5, step - 1),
      height: Math.max(0.5, tiles ? height - 4 : Math.min(2.5, height - 4))
    }));
  }
</script>

<svg
  viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
  aria-hidden="true"
>
  {#each panels as { id, rect } (id)}
    <rect
      class="panel"
      {...place(rect)}
      rx="1"
    />
    {#if id === 'training'}
      {#each offers(rect) as bar (bar.key)}
        <rect
          x={bar.x}
          y={bar.y}
          width={bar.width}
          height={bar.height}
          fill={bar.fill}
          opacity={tiles ? 0.55 : 1}
        />
      {/each}
    {/if}
  {/each}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .panel {
    fill: rgb(var(--on-surface-rgb) / 0.13);
  }
</style>
