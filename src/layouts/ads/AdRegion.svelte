<script lang="ts">
  import type { Snippet } from 'svelte';
  import { adPlaceholdersEnabled } from '@/services/ads/ad-placeholders';
  import { fuseIdForPlacement } from '@/services/ads/ad-slots';

  export type AdRegionKind = 'leaderboard' | 'inline' | 'rail';

  interface Props {
    placement: string;
    kind: AdRegionKind;
    sizes: string[];
    active?: boolean;
    preview?: boolean;
    railAlternative?: boolean;
    children?: Snippet;
  }

  let {
    placement,
    kind,
    sizes,
    active = false,
    preview = false,
    railAlternative = false,
    children
  }: Props = $props();

  const elementId = $derived(`ad-${placement.replaceAll(/[^a-zA-Z0-9_-]/g, '-')}`);
  const fuseId = $derived(fuseIdForPlacement(placement));
  const showPlaceholder = $derived(preview || $adPlaceholdersEnabled);

  let region: HTMLElement | undefined = $state();
  let measuredSize = $state('');

  $effect(() => {
    if (!active || !region) return;
    const element = region;
    const targetId = elementId;
    const slotId = fuseId;
    const placeholder = showPlaceholder;
    let registrationToken = 0;
    let pendingRegistration = false;
    let unregister: (() => void) | undefined;
    let visibilityObserver: IntersectionObserver | undefined;
    let lockedInlineHeight = 0;
    let lastInlineCompact: boolean | undefined;

    const clearInlineLock = () => {
      lockedInlineHeight = 0;
      element.style.removeProperty('min-height');
    };

    const register = () => {
      if (!slotId || pendingRegistration || unregister) return;
      const token = ++registrationToken;
      pendingRegistration = true;
      void import('@/services/ads/fuse-ads')
        .then(({ registerFuseZone }) => {
          if (token !== registrationToken) return;
          pendingRegistration = false;
          unregister = registerFuseZone(targetId, slotId);
        })
        .catch(() => {
          if (token === registrationToken) pendingRegistration = false;
        });
    };

    const reset = () => {
      registrationToken++;
      pendingRegistration = false;
      visibilityObserver?.disconnect();
      visibilityObserver = undefined;
      unregister?.();
      unregister = undefined;
    };

    // Register mounted slots as soon as they have layout width so Publift's own eager/lazy
    // activation (including bid-ahead pre-bidding on *_incontent_2..8) controls request timing.
    const resizeObserver = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const width = Math.round(entry.contentRect.width);
      const height = Math.round(entry.contentRect.height);
      if (placeholder) {
        measuredSize = width > 0 && height > 0 ? `${width}x${height}` : '';
        return;
      }

      if (width <= 0) {
        clearInlineLock();
        reset();
        return;
      }

      // Hold the tallest rendered height on inline slots across GPT refreshes so reloading does not jump.
      if (kind === 'inline') {
        const compact = width < 700;
        if (lastInlineCompact !== undefined && lastInlineCompact !== compact) clearInlineLock();
        lastInlineCompact = compact;
        if (height > lockedInlineHeight) {
          lockedInlineHeight = height;
          element.style.minHeight = `${lockedInlineHeight}px`;
        }
      }

      if (unregister || pendingRegistration || visibilityObserver) return;

      // Defer non-rail slots already scrolled above the viewport so Fuse's top-down auction sort
      // does not let off-screen slots steal the first auction from visible sticky siderails.
      if (
        kind !== 'rail' &&
        typeof IntersectionObserver !== 'undefined' &&
        element.getBoundingClientRect().bottom < 0
      ) {
        visibilityObserver = new IntersectionObserver(
          (entries) => {
            if (!entries.some((item) => item.isIntersecting)) return;
            visibilityObserver?.disconnect();
            visibilityObserver = undefined;
            register();
          },
          { rootMargin: '600px 0px' }
        );
        visibilityObserver.observe(element);
      } else {
        register();
      }
    });

    resizeObserver.observe(element);
    return () => {
      resizeObserver.disconnect();
      clearInlineLock();
      reset();
    };
  });
</script>

{#if active && (fuseId || preview)}
  <aside
    bind:this={region}
    id={`${elementId}-region`}
    class="ad-region ad-region--{kind}"
    class:preview={showPlaceholder}
    class:rail-alternative={railAlternative}
    aria-label="Sponsored content"
    data-ad-kind={kind}
    data-ad-placement={placement}
    data-ad-sizes={sizes.join(',')}
    data-ad-behavior={railAlternative ? 'rail-alternative' : 'persistent'}
    data-ad-placeholder={showPlaceholder ? 'true' : undefined}
  >
    <div
      class="ad-target"
      id={elementId}
      data-ad-target={placement}
    >
      {#if children}
        {@render children()}
      {:else if showPlaceholder}
        <span class="placeholder-meta">
          <strong>Ad placeholder ({kind})</strong>
          <small>{fuseId || placement}</small>
          <small>{sizes.join(' / ')}{measuredSize ? ` (${measuredSize})` : ''}</small>
        </span>
      {/if}
    </div>
  </aside>
{/if}

<style>
  .ad-region {
    min-width: 0;
    display: grid;
    place-items: center;
    margin-inline: auto;
  }
  .ad-target {
    width: 100%;
    min-width: 0;
    max-width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
  }
  .ad-region--leaderboard,
  .ad-region--inline {
    width: calc(100% + var(--page-gutter-current, 16px) + var(--page-gutter-current, 16px) - 4px);
    max-width: 1200px;
    min-height: var(--ad-mobile-height);
    margin-inline: calc(0px - var(--page-gutter-current, 16px) + 2px);
  }
  .ad-region--inline {
    flex: none;
    width: 100%;
    max-width: 100%;
    min-height: var(--ad-inline-mobile-height);
    margin: 4px auto;
    overflow-x: clip;
    grid-column: 1/-1;
  }
  /* Fuse skips miniscroller formatting unless the registered target computes to 0px/auto before fill. */
  .ad-region--inline:not(.preview) .ad-target {
    height: auto;
  }
  .ad-region--leaderboard {
    flex: none;
    width: 100%;
    max-width: 100%;
    height: var(--ad-inline-mobile-height);
    min-height: var(--ad-inline-mobile-height);
    max-height: var(--ad-inline-mobile-height);
    margin: 0 auto;
    overflow: hidden;
    contain: layout size;
  }
  /* Fuse filters creative sizes via computed maxHeight; allow 320x100 on mobile and up to 250px on desktop. */
  .ad-region--leaderboard .ad-target {
    min-height: 0;
    max-height: var(--ad-inline-mobile-height);
    overflow: hidden;
  }
  .ad-region--leaderboard:not(.preview) .ad-target {
    height: auto;
  }
  .ad-region--rail {
    width: var(--ad-rail-width);
    height: var(--ad-rail-height);
    overflow: hidden;
  }
  /* Fuse filters creative sizes using the registered target's computed max dimensions. */
  .ad-region--rail .ad-target {
    max-width: var(--ad-rail-width);
    max-height: var(--ad-rail-height);
  }
  .preview {
    border: 1px dashed var(--accent-primary);
    border-radius: var(--radius-sm);
    background: rgb(var(--accent-primary-rgb) / 0.08);
    color: var(--text-secondary);
  }
  .preview span {
    display: grid;
    place-items: center;
    gap: 2px;
    padding: var(--space-2);
    text-align: center;
  }
  .preview strong {
    color: var(--accent-primary);
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .preview small {
    max-width: 100%;
    overflow: hidden;
    font-size: 10px;
    font-family: var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @container app-viewport (min-width: 768px) {
    .ad-region--leaderboard,
    .ad-region--inline {
      width: 100%;
      min-height: var(--ad-leaderboard-height);
      margin-inline: auto;
    }
    .ad-region--leaderboard {
      height: var(--ad-leaderboard-max-height);
      min-height: var(--ad-leaderboard-max-height);
      max-height: var(--ad-leaderboard-max-height);
    }
    .ad-region--leaderboard .ad-target {
      max-height: var(--ad-leaderboard-max-height);
    }
  }

  /* home_header only maps 90px strips on desktop l/xl; reserve 90px so the landing hero stays compact. */
  @media (min-width: 1715px) {
    .ad-region--leaderboard[data-ad-placement='home_content_top'] {
      height: var(--ad-leaderboard-height);
      min-height: var(--ad-leaderboard-height);
      max-height: var(--ad-leaderboard-height);
    }
    .ad-region--leaderboard[data-ad-placement='home_content_top'] .ad-target {
      max-height: var(--ad-leaderboard-height);
    }
  }

  /* Tag 4302 xl (>= 2215px) reserves fixed 300px rail width so 160x600 / 300x600 swaps never reflow layout. */
  @media (min-width: 2215px) {
    .ad-region--rail {
      width: var(--ad-rail-width-xl);
      max-width: var(--ad-rail-width-xl);
    }
    .ad-region--rail .ad-target {
      max-width: var(--ad-rail-width-xl);
    }
  }

  @media (min-width: 1715px) {
    .rail-alternative {
      display: none;
    }
  }

  :global(html.ads-collapsed) .ad-region:not(.preview) {
    display: none;
  }
</style>
