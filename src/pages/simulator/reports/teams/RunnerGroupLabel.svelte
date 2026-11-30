<script lang="ts">
  import { styleColors } from '@/pages/competitive/analysis-view';
  import { runnerStyle, runnerStyleId } from '../runner-profile';
  import SimulatorRunnerFace from '../SimulatorRunnerFace.svelte';
  import type { SimulatorUma } from '../../simulator-uma';

  /** Heads one runner's lines in a chart that reads her from team to team. */
  let { uma, place }: { uma?: SimulatorUma; place: number } = $props();
</script>

<p class="runner-group">
  <SimulatorRunnerFace
    cardId={uma?.cardId}
    size={18}
  />
  <strong>{uma?.name ?? 'Runner ' + (place + 1)}</strong>
  {#if uma}
    <small style:--style={styleColors[runnerStyleId(uma)]}>{runnerStyle(uma)}</small>
  {/if}
</p>

<style>
  .runner-group {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 26px;
    margin: 0;
    padding: 4px 4px 0;
    border-top: 1px solid var(--border-subtle);
    font-size: 12px;
  }
  strong {
    font-weight: 650;
  }
  /* Mixing in the text colour keeps the style's hue readable on both the dark and the light theme. */
  small {
    color: color-mix(in srgb, var(--style) 72%, var(--text-primary));
    font-size: 10px;
    font-weight: 600;
  }
</style>
