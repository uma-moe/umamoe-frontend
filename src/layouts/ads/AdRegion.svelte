<script lang="ts">
  import type { Snippet } from 'svelte';
  import { adPlaceholdersEnabled } from '@/services/ads/ad-placeholders';
  import { fuseIdForPlacement } from '@/services/ads/ad-slots';
  import { registerFuseZone } from '@/services/ads/fuse-ads';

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

  const INLINE_LAZY_MARGIN = '650px 0px';

  let region: HTMLElement | undefined = $state();
  let measuredSize = $state('');

  $effect(() => {
    if (!active || !region) return;
    const element = region;
    const targetId = elementId;
    const slotId = fuseId;
    const placeholder = showPlaceholder;
    const lazy = kind === 'inline' && !placeholder && typeof IntersectionObserver !== 'undefined';
    let nearViewport = !lazy;
    let currentWidth = 0;
    let unregister: (() => void) | undefined;
    let intersectionObserver: IntersectionObserver | undefined;

    const sync = () => {
      if (!slotId) return;
      if (currentWidth > 0 && nearViewport) unregister ??= registerFuseZone(targetId, slotId);
      else {
        unregister?.();
        unregister = undefined;
      }
    };

    const resizeObserver = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const width = Math.round(entry.contentRect.width);
      const height = Math.round(entry.contentRect.height);
      if (placeholder) {
        measuredSize = width > 0 && height > 0 ? `${width}x${height}` : '';
        return;
      }

      currentWidth = width;
      sync();
    });

    if (lazy) {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          nearViewport = true;
          intersectionObserver?.disconnect();
          intersectionObserver = undefined;
          sync();
        },
        { rootMargin: INLINE_LAZY_MARGIN }
      );
      intersectionObserver.observe(element);
    }

    resizeObserver.observe(element);
    return () => {
      intersectionObserver?.disconnect();
      resizeObserver.disconnect();
      unregister?.();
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
    width: 100%;
    max-width: 100%;
    min-height: var(--ad-inline-mobile-height);
    margin: 12px auto;
    grid-column: 1/-1;
  }
  .ad-region--leaderboard {
    width: 100%;
    max-width: 100%;
    min-height: var(--ad-mobile-height);
    max-height: var(--ad-inline-mobile-height);
    margin: 12px auto;
    overflow: hidden;
  }
  /* Fuse filters creative sizes via computed maxHeight; allow 320x100 on mobile and 90px on desktop. */
  .ad-region--leaderboard .ad-target {
    min-height: 0;
    max-height: var(--ad-inline-mobile-height);
    overflow: hidden;
  }
  .ad-region--rail {
    width: var(--ad-rail-width);
    height: var(--ad-rail-height);
    overflow: hidden;
    contain: layout;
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
      height: var(--ad-leaderboard-height);
      max-height: var(--ad-leaderboard-height);
    }
    .ad-region--leaderboard .ad-target {
      max-height: var(--ad-leaderboard-height);
    }
  }

  @media (min-width: 1715px) and (max-width: 2214px) {
    :global(html.ads-rail-l) .rail-alternative {
      display: none;
    }
  }

  @media (min-width: 2215px) {
    .rail-alternative {
      display: none;
    }
  }

  :global(html.ads-collapsed) .ad-region:not(.preview) {
    display: none;
  }
</style>
