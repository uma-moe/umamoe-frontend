<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { hasAdColumn } from './ads/ad-column';
  import type { PageWidth } from './breakpoints';
  import { router } from '@/routes/router';

  interface Props {
    children: Snippet;
    routeId: string;
    featureId?: string;
    pageTitle: string;
    width?: PageWidth;
    labelledby?: string;
    contentId?: string;
    navigation?: Snippet;
    header?: Snippet;
    leftAd?: Snippet;
    rightAd?: Snippet;
    adsEnabled?: boolean;
    fullBleed?: boolean;
    fill?: boolean;
  }

  let {
    children,
    routeId,
    featureId = routeId,
    pageTitle,
    width = 'normal',
    labelledby,
    contentId,
    navigation,
    header,
    leftAd,
    rightAd,
    adsEnabled = true,
    fullBleed = false,
    fill = false
  }: Props = $props();

  const resolvedContentId = $derived(contentId ?? `${routeId}-content`);
  const hasAdRails = $derived(Boolean(adsEnabled && rightAd));

  $effect(() => {
    const path = router.route.pathname;
    pageTitle;
    let active = true;
    // Lazy pages can write their head tags after the router has finished loading.
    void tick()
      .then(() => import('@/services/site/seo'))
      .then((module) => {
        if (active) module.applyRouteMetadata(path);
      })
      .catch((error: unknown) => {
        if (active) console.warn('Page metadata could not be updated.', error);
      });

    return () => {
      active = false;
    };
  });
</script>

<div
  class="page-boundary"
  class:fill
  data-page-frame
>
  <article
    class="page-grid"
    class:has-ad-rails={hasAdRails}
    class:has-ad-column={hasAdRails && hasAdColumn(routeId)}
    aria-labelledby={labelledby}
    data-route-id={routeId}
    data-feature-id={featureId}
    data-page-layout="ad-aware"
    data-page-width={width}
    class:page-grid--wide={width === 'wide' || width === 'xl'}
    class:page-grid--xl={width === 'xl'}
    class:page-grid--full-bleed={fullBleed}
  >
    <section
      class="page-content"
      id={resolvedContentId}
      data-page-content
    >
      {#if navigation}
        <nav
          aria-label="{pageTitle} navigation"
          data-page-navigation
        >
          {@render navigation()}
        </nav>
      {/if}
      {#if header}
        <header data-page-header>{@render header()}</header>
      {/if}
      <div
        class="page-body"
        data-page-body
      >
        {@render children()}
      </div>
    </section>
    {#if hasAdRails && rightAd}
      {#if leftAd}
        <div
          class="ad-rail ad-rail--left"
          data-ad-position="left-rail"
        >
          {@render leftAd()}
        </div>
      {/if}
      <div
        class="ad-rail ad-rail--right"
        data-ad-position="right-rail"
      >
        {@render rightAd()}
      </div>
    {/if}
  </article>
</div>

<style>
  .page-boundary {
    width: 100%;
    min-width: 0;
  }
  .page-grid {
    --page-gutter-current: var(--page-gutter-mobile);
    --page-content-current: var(--page-content-normal);
    --page-frame-current: var(--page-frame-normal);
    width: min(100%, var(--page-frame-current));
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'content';
    margin-inline: auto;
    padding-inline: var(--page-gutter-current);
  }
  .page-grid--wide {
    --page-content-current: var(--page-content-wide);
    --page-frame-current: var(--page-frame-wide);
  }
  .page-grid--xl {
    --page-content-current: var(--page-content-xl);
    --page-frame-current: var(--page-frame-xl);
  }
  .page-grid--full-bleed {
    --page-content-current: 100%;
    --page-frame-current: 100%;
    padding-inline: 0;
  }
  .page-content {
    width: min(100%, var(--page-content-current));
    min-width: 0;
    grid-area: content;
    justify-self: center;
  }
  .page-content > nav {
    margin-bottom: var(--space-3);
  }
  .page-content > header {
    margin-bottom: var(--space-5);
  }
  .page-body {
    min-width: 0;
  }
  .fill,
  .fill .page-content,
  .fill .page-body {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .fill .page-grid,
  .fill .page-body {
    flex: 1 1 0px;
  }
  .fill .page-grid {
    grid-template-rows: minmax(0, 1fr);
    min-height: 0;
  }
  .ad-rail {
    display: none;
    position: fixed;
    z-index: var(--z-rail);
    width: var(--ad-rail-width);
    top: max(
      calc(var(--page-viewport-top, 0px) + var(--utility-height) + var(--space-4)),
      calc(
        var(--page-viewport-top, 0px) +
          (var(--page-viewport-height, 100dvh) - var(--ad-rail-height)) / 2
      )
    );
    pointer-events: none;
  }
  .ad-rail--left {
    left: var(--space-2);
  }
  .ad-rail--right {
    right: var(--space-2);
  }
  .ad-rail--left :global(.ad-region--rail:not(.preview) .ad-target) {
    justify-items: start;
  }
  .ad-rail--right :global(.ad-region--rail:not(.preview) .ad-target) {
    justify-items: end;
  }

  @container app-viewport (min-width: 768px) {
    .page-grid {
      --page-gutter-current: var(--page-gutter-compact);
    }
    .page-grid--wide {
      padding-inline: 0;
    }
  }

  @container app-viewport (min-width: 1800px) {
    .page-grid {
      --page-gutter-current: var(--page-gutter-expanded);
    }
  }

  /* Publisher targeting uses viewport width, including the browser scrollbar (tag 4302 l: 1715px).
     Siderails float on top of the viewport edge so pages keep their full width with zero extra padding or reflow,
     except on ad column routes (see ads/ad-column.ts). */
  @media (min-width: 1715px) {
    :global(html:not(.ads-collapsed)) .page-grid.has-ad-rails .ad-rail--right {
      display: block;
    }
    /* The content's own gutter already covers part of the column. */
    :global(html:not(.ads-collapsed)) .page-grid.has-ad-column {
      padding-right: calc(
        var(--ad-column-width, var(--ad-rail-width)) + var(--space-2) + var(--ad-rail-gap) -
          var(--page-gutter-current)
      );
    }
  }

  /* Tag 4302 xl (>= 2215px) widens the floating right rail to 300px without altering page layout. */
  @media (min-width: 2215px) {
    :global(html:not(.ads-collapsed)) .page-grid.has-ad-rails .ad-rail--right {
      width: var(--ad-rail-width-xl);
    }
    .page-grid.has-ad-column {
      --ad-column-width: var(--ad-rail-width-xl);
    }
  }
</style>
