<script lang="ts">
  import AdRegion from './AdRegion.svelte';
  import { adSurfaceForRoute } from '@/services/ads/ad-slots';

  let {
    routeId,
    index = 1,
    top = false,
    railAlternative = false
  }: { routeId: string; index?: number; top?: boolean; railAlternative?: boolean } = $props();

  const surface = $derived(adSurfaceForRoute(routeId));
</script>

{#if surface}
  <AdRegion
    placement={top ? `${surface}_content_top` : `${surface}_interscroller_${index}`}
    kind={top ? 'leaderboard' : 'inline'}
    sizes={top
      ? ['970x250', '970x90', '728x250', '728x90', '300x250', '320x100', '320x50']
      : ['970x90', '728x90', '336x280', '300x250', '320x100', '320x50']}
    active
    {railAlternative}
  />
{/if}
