<script lang="ts">
  import { runningStyleIcon, runningStyleName } from '@/lib/race/replay/race-display';
  import { styleColors } from '@/pages/competitive/analysis-view';

  let { style, icon = false }: { style: number; icon?: boolean } = $props();
  let failed = $state<string>();
  const badge = $derived(icon ? runningStyleIcon(style) : undefined);
  const label = $derived(runningStyleName(style));
</script>

{#if badge && badge !== failed}
  <img
    src={badge}
    alt={label}
    title={label}
    width="28"
    height="28"
    onerror={() => (failed = badge)}
  />
{:else}
  <span
    title={label}
    style:--style-color={styleColors[style] ?? styleColors[0]}
  >
    {runningStyleName(style, true)}
  </span>
{/if}

<style>
  img {
    display: block;
    object-fit: contain;
  }
  span {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--style-color);
  }
  :global([data-theme='light']) span {
    color: color-mix(in srgb, var(--style-color) 54%, var(--text-primary));
  }
</style>
