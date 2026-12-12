<script lang="ts">
  import type { Snippet } from 'svelte';
  import AdRegion from './ads/AdRegion.svelte';
  import PageFrame from './PageFrame.svelte';
  import type { PageWidth } from './breakpoints';
  import { adSurfaceForRoute, fuseIdForPlacement } from '@/services/ads/ad-slots';

  interface Props {
    children: Snippet;
    routeId: string;
    title: string;
    width?: PageWidth;
    source?: 'moe' | 'hakuraku';
    fullBleed?: boolean;
    adsEnabled?: boolean;
    topAd?: boolean;
  }

  let {
    children,
    routeId,
    title,
    width = 'normal',
    source = 'moe',
    fullBleed = false,
    adsEnabled = !fullBleed,
    topAd = true
  }: Props = $props();

  const adSurface = $derived(adSurfaceForRoute(routeId));
  const hasRightRail = $derived(
    Boolean(adSurface && fuseIdForPlacement(`${adSurface}_sticky_vrec_right`))
  );
  const hasTopAd = $derived(
    adsEnabled && topAd && Boolean(adSurface && fuseIdForPlacement(`${adSurface}_content_top`))
  );
</script>

<PageFrame
  {routeId}
  featureId={routeId}
  pageTitle={title}
  {width}
  {fullBleed}
  adsEnabled={adsEnabled && hasRightRail}
>
  {#snippet leftAd()}
    <AdRegion
      placement={`${adSurface}_sticky_vrec_left`}
      kind="rail"
      sizes={['300x600', '160x600', '120x600']}
      active={Boolean(adSurface)}
    />
  {/snippet}
  {#snippet rightAd()}
    <AdRegion
      placement={`${adSurface}_sticky_vrec_right`}
      kind="rail"
      sizes={['300x600', '160x600', '120x600']}
      active={Boolean(adSurface)}
    />
  {/snippet}
  <main
    class="source-page"
    class:source-hakuraku={source === 'hakuraku'}
    class:source-moe={source === 'moe'}
    data-page-source={source}
  >
    {#if hasTopAd}
      <div class="source-page-top-ad">
        <AdRegion
          placement={`${adSurface}_content_top`}
          kind="leaderboard"
          sizes={['970x250', '970x90', '728x250', '728x90', '300x250', '320x100', '320x50']}
          active
        />
      </div>
    {/if}
    {@render children()}
  </main>
</PageFrame>

<style>
  .source-page {
    min-width: 0;
    min-height: calc(100dvh - var(--utility-height));
    background: var(--page-backdrop);
  }
  .source-page-top-ad {
    min-width: 0;
    padding: var(--space-2) var(--page-gutter-current) 0;
  }
  .source-hakuraku {
    --haku-bg-0: var(--page-backdrop);
    --haku-bg-1: var(--surface-1);
    --haku-bg-2: var(--surface-2);
    --haku-bg-3: var(--bg-quaternary);
    --haku-border: var(--border-primary);
    --haku-border-accent: rgb(99 102 241 / 0.45);
    --haku-accent: #667eea;
    --haku-accent-2: #764ba2;
    --haku-text-primary: var(--text-primary);
    --haku-text-secondary: var(--text-secondary);
    --haku-text-muted: var(--text-muted);
    --haku-radius: 8px;
    --haku-radius-lg: 12px;
    --haku-shadow: 0 2px 12px rgb(0 0 0 / 0.4);
    --haku-shadow-lg: 0 4px 24px rgb(0 0 0 / 0.5);
    --haku-transition: 0.18s ease;
    padding: 20px 0 36px;
    color: var(--haku-text-primary);
  }
  @media (max-width: 767px) {
    .source-page {
      padding-bottom: var(--bottom-nav-height);
    }
    .source-hakuraku {
      padding-top: 8px;
    }
  }
</style>
