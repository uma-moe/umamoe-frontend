<script lang="ts">
  import type { Snippet } from 'svelte';
  import AdRegion from './ads/AdRegion.svelte';
  import PageFrame from './PageFrame.svelte';
  import PageHeading from './PageHeading.svelte';
  import type { PageWidth } from './breakpoints';
  import { adSurfaceForRoute, fuseIdForPlacement } from '@/services/ads/ad-slots';

  interface Props {
    children: Snippet;
    routeId: string;
    title: string;
    description?: string;
    metadata?: string;
    eyebrow?: string;
    /** A short tag beside the title, such as "Beta". */
    badge?: string;
    tone?: 'brand' | 'primary' | 'warning' | 'rainbow';
    width?: PageWidth;
    actions?: Snippet;
    flush?: boolean;
    fullBleed?: boolean;
    adsEnabled?: boolean;
    adsActive?: boolean;
    topAd?: boolean;
    /** Puts the top ad above the heading, so it does not separate the title from the content. */
    topAdAboveHeading?: boolean;
    /** Ad placements to use when the route is not in the feature manifest, such as "tools". */
    adSurface?: string;
    /** A page that shows its own heading, such as an immersive viewer, passes `false`. */
    heading?: boolean;
    fill?: boolean;
    mobileHeading?: 'default' | 'actions-only';
    compactHeading?: boolean;
  }

  let {
    children,
    routeId,
    title,
    description,
    metadata,
    eyebrow,
    badge,
    tone = 'brand',
    width = 'normal',
    actions,
    flush = false,
    fullBleed = false,
    adsEnabled = !fullBleed,
    adsActive = true,
    topAd = true,
    topAdAboveHeading = false,
    adSurface: adSurfaceOverride,
    fill = false,
    mobileHeading = 'default',
    compactHeading = false,
    heading = true
  }: Props = $props();

  const adSurface = $derived(adSurfaceOverride ?? adSurfaceForRoute(routeId));
  const hasRightRail = $derived(
    Boolean(adSurface && fuseIdForPlacement(`${adSurface}_sticky_vrec_right`))
  );
  const hasTopAd = $derived(
    adsEnabled && topAd && Boolean(adSurface && fuseIdForPlacement(`${adSurface}_content_top`))
  );
</script>

{#snippet topAdRegion()}
  <AdRegion
    placement={`${adSurface}_content_top`}
    kind="leaderboard"
    sizes={['970x90', '728x90', '468x60', '320x100', '320x50']}
    active={adsActive}
    railAlternative
  />
{/snippet}

<PageFrame
  {routeId}
  featureId={routeId}
  pageTitle={title}
  {width}
  {fullBleed}
  {fill}
  adsEnabled={adsEnabled && hasRightRail}
  labelledby={heading ? `${routeId}-title` : undefined}
>
  {#snippet rightAd()}
    <AdRegion
      placement={`${adSurface}_sticky_vrec_right`}
      kind="rail"
      sizes={['300x600', '160x600', '120x600']}
      active={adsActive}
    />
  {/snippet}
  <main
    class="app-page"
    class:flush
    class:fill
    class:full-bleed={fullBleed}
    class:has-top-ad={hasTopAd && !topAdAboveHeading}
    style:--heading-max={width === 'wide'
      ? 'var(--page-content-wide)'
      : 'var(--page-content-normal)'}
  >
    {#if hasTopAd && topAdAboveHeading}
      <div class="ad-above-heading">
        {@render topAdRegion()}
      </div>
    {/if}
    {#if heading}
      <PageHeading
        {title}
        id={`${routeId}-title`}
        {description}
        {metadata}
        {eyebrow}
        {badge}
        {tone}
        {actions}
        {flush}
        {mobileHeading}
        compact={compactHeading}
      />
    {/if}
    <div class="page-sections">
      {#if hasTopAd && !topAdAboveHeading}
        {@render topAdRegion()}
      {/if}
      {@render children()}
    </div>
  </main>
</PageFrame>

<style>
  .app-page {
    min-width: 0;
    padding-block: 0 var(--space-12);
    background: var(--page-backdrop);
  }
  .full-bleed :global(.page-heading) {
    width: min(100%, var(--heading-max));
    margin-inline: auto;
  }
  @media (max-width: 1714px) {
    .has-top-ad :global(.page-heading) {
      padding-bottom: var(--space-3);
    }
  }
  .ad-above-heading {
    min-width: 0;
    padding-inline: var(--page-gutter-current);
  }
  .page-sections {
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    padding-inline: var(--page-gutter-current);
  }
  .flush .page-sections {
    gap: 0;
    padding-inline: 0;
  }
  .app-page.fill {
    display: flex;
    flex-direction: column;
    flex: 1 1 0px;
    min-height: 0;
    padding-bottom: 0;
  }
  .fill :global(.page-heading) {
    flex: none;
  }
  .fill .page-sections {
    display: flex;
    flex-direction: column;
    flex: 1 1 0px;
    min-height: 0;
  }
  @media (max-width: 767px) {
    .app-page {
      padding-block: 0 calc(var(--bottom-nav-height) + var(--space-4));
    }
  }
  /* A phone needs every pixel of width: the page frame's gutter is the only one, not doubled by the sections. */
  @container app-viewport (max-width: 767px) {
    .app-page:not(.full-bleed) .page-sections {
      padding-inline: 0;
    }
  }
</style>
