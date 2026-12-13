<script lang="ts">
  import type { GrandLiveTokenEntry, GrandMastersColor } from './career-types';
  import {
    bundledGrandLiveTokenUrl,
    bundledGrandMastersFragmentUrl,
    bundledStoryProgressUrl,
    bundledUafAtlasUrl,
    type StoryProgressState
  } from './scenario-atlas-assets';

  type AtlasKind =
    'gm-fragment' | 'gm-crystal' | 'gl-token' | 'uaf-genre' | 'aoharu' | 'story-progress';

  interface Props {
    kind: AtlasKind;
    src?: string;
    color?: GrandMastersColor | 'empty' | 'tie';
    spiritId?: number;
    tokenKey?: GrandLiveTokenEntry['key'];
    uafCommandId?: number;
    aoharuKind?: 'burst' | 'spirit';
    storyState?: StoryProgressState;
    size?: number;
    alt?: string;
    title?: string;
  }

  let {
    kind,
    src,
    color = 'empty',
    spiritId,
    tokenKey = 'dance',
    uafCommandId,
    aoharuKind = 'spirit',
    storyState = 'pending',
    size = 18,
    alt = '',
    title
  }: Props = $props();

  let primaryFailed = $state(false);
  let bundledFailed = $state(false);

  $effect(() => {
    src;
    primaryFailed = false;
  });

  const resolvedGmColor = $derived.by<GrandMastersColor | 'empty' | 'tie'>(() => {
    if (color !== 'empty') return color;
    if (!spiritId || spiritId <= 0) return 'empty';
    if (spiritId >= 1 && spiritId <= 6) return 'red';
    if (spiritId >= 9 && spiritId <= 14) return 'blue';
    if (spiritId >= 17 && spiritId <= 22) return 'yellow';
    return 'empty';
  });

  const bundledSrc = $derived.by<string | undefined>(() => {
    if (kind === 'gm-fragment') {
      return bundledGrandMastersFragmentUrl(spiritId, resolvedGmColor);
    }
    if (kind === 'gl-token') {
      return bundledGrandLiveTokenUrl(tokenKey);
    }
    if (kind === 'uaf-genre') {
      return bundledUafAtlasUrl(resolvedGmColor, uafCommandId);
    }
    if (kind === 'story-progress') {
      return bundledStoryProgressUrl(storyState);
    }
    return undefined;
  });

  $effect(() => {
    bundledSrc;
    bundledFailed = false;
  });

  const activeImageSrc = $derived.by<string | undefined>(() => {
    if (src && !primaryFailed) return src;
    if (bundledSrc && !bundledFailed) return bundledSrc;
    return undefined;
  });

  function handleImgError(): void {
    if (src && !primaryFailed && activeImageSrc === src) {
      primaryFailed = true;
      return;
    }
    bundledFailed = true;
  }

  const GM_PALETTE: Record<
    GrandMastersColor | 'empty',
    { outer: string; main: string; light: string; deep: string }
  > = {
    red: { outer: '#dc2626', main: '#f43f5e', light: '#fda4af', deep: '#be123c' },
    blue: { outer: '#1d4ed8', main: '#3b82f6', light: '#93c5fd', deep: '#1e40af' },
    yellow: { outer: '#d97706', main: '#f59e0b', light: '#fde68a', deep: '#b45309' },
    empty: { outer: '#52525b', main: '#3f3f46', light: '#71717a', deep: '#27272a' }
  };

  const gmColors = $derived(
    resolvedGmColor === 'tie' ? GM_PALETTE.empty : GM_PALETTE[resolvedGmColor]
  );
</script>

{#if activeImageSrc}
  <img
    class="atlas-img"
    class:is-empty-slot={kind === 'gm-fragment' && resolvedGmColor === 'empty' && !spiritId}
    class:is-ended-step={kind === 'story-progress' && storyState === 'ended'}
    src={activeImageSrc}
    {alt}
    {title}
    width={size}
    height={size}
    decoding="async"
    onerror={handleImgError}
  />
{:else if kind === 'story-progress'}
  <svg
    class="atlas-svg story-progress-svg"
    class:is-done={storyState === 'done'}
    class:is-group={storyState === 'group'}
    class:is-ended-step={storyState === 'ended'}
    viewBox="0 0 8 10"
    width={Math.max(6, Math.round(size * 0.75))}
    height={size}
    aria-hidden={alt === ''}
    role={alt ? 'img' : undefined}
    aria-label={alt || undefined}
  >
    {#if title}
      <title>{title}</title>
    {/if}
    <path
      d="M1.2 1.2L5.6 5L1.2 8.8"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="square"
      stroke-linejoin="miter"
    />
    {#if storyState === 'ended'}
      <path
        d="M0.8 8.8L6.8 1.2"
        fill="none"
        stroke="var(--accent-error)"
        stroke-width="1.4"
        stroke-linecap="square"
      />
    {/if}
  </svg>
{:else if kind === 'gm-crystal'}
  <svg
    class="atlas-svg"
    viewBox="0 0 24 24"
    width={size}
    height={size}
    aria-hidden={alt === ''}
    role={alt ? 'img' : undefined}
    aria-label={alt || undefined}
  >
    {#if title}
      <title>{title}</title>
    {/if}
    {#if resolvedGmColor === 'empty'}
      <polygon
        class="crystal-empty-poly"
        points="12,2.2 21.2,12 12,21.8 2.8,12"
        stroke-width="1.6"
        stroke-dasharray="2.2 1.8"
      />
    {:else if resolvedGmColor === 'tie'}
      <polygon
        points="12,1.8 12,22.2 2.2,12"
        fill="#f43f5e"
      />
      <polygon
        points="12,1.8 21.8,12 12,22.2"
        fill="#3b82f6"
      />
      <text
        x="12"
        y="15"
        text-anchor="middle"
        fill="#ffffff"
        font-size="8.5"
        font-weight="900"
      >
        50
      </text>
    {:else}
      <polygon
        points="12,1.5 22,12 12,22.5 2,12"
        fill={gmColors.outer}
      />
      <polygon
        points="12,3.4 20.1,12 12,20.6 3.9,12"
        fill={gmColors.main}
      />
      <polygon
        points="12,3.4 20.1,12 12,12"
        fill={gmColors.light}
        opacity="0.65"
      />
      <polygon
        points="12,12 20.1,12 12,20.6"
        fill={gmColors.deep}
        opacity="0.4"
      />
      <polygon
        points="12,7.2 15.8,12 12,16.8 8.2,12"
        fill="#ffffff"
        opacity="0.88"
      />
    {/if}
  </svg>
{:else if kind === 'gm-fragment'}
  <svg
    class="atlas-svg"
    viewBox="0 0 24 24"
    width={size}
    height={size}
    aria-hidden={alt === ''}
    role={alt ? 'img' : undefined}
    aria-label={alt || undefined}
  >
    {#if title}
      <title>{title}</title>
    {/if}
    {#if resolvedGmColor === 'empty'}
      <polygon
        class="crystal-empty-poly"
        points="6.5,2 20.5,2 22,5.2 22,17 16.8,22 3.5,22 2,18.8 2,7"
        stroke-width="1.6"
        stroke-dasharray="2.2 1.8"
      />
    {:else}
      <polygon
        points="6.5,2 20.5,2 22,5.2 22,17 16.8,22 3.5,22 2,18.8 2,7"
        fill={gmColors.main}
        stroke={gmColors.outer}
        stroke-width="1.4"
      />
    {/if}
  </svg>
{:else if kind === 'gl-token' || kind === 'uaf-genre'}
  <svg
    class="atlas-svg"
    viewBox="0 0 24 24"
    width={size}
    height={size}
    aria-hidden={alt === ''}
    role={alt ? 'img' : undefined}
    aria-label={alt || undefined}
  >
    {#if title}
      <title>{title}</title>
    {/if}
    <polygon
      points="12,1.5 21.5,7 21.5,17 12,22.5 2.5,17 2.5,7"
      fill={gmColors.main}
      stroke={gmColors.outer}
      stroke-width="1.4"
    />
  </svg>
{:else}
  <svg
    class="atlas-svg"
    viewBox="0 0 24 24"
    width={size}
    height={size}
    aria-hidden={alt === ''}
    role={alt ? 'img' : undefined}
    aria-label={alt || undefined}
  >
    {#if title}
      <title>{title}</title>
    {/if}
    {#if aoharuKind === 'burst'}
      <polygon
        points="12,1.5 14.9,8.1 22,8.8 16.6,13.6 18.2,20.8 12,17.1 5.8,20.8 7.4,13.6 2,8.8 9.1,8.1"
        fill="#f59e0b"
        stroke="#fef08a"
        stroke-width="1.2"
        stroke-linejoin="round"
      />
    {:else}
      <path
        d="M12.5 2.5c.8 3.6 5.2 6.2 6.2 10.1.9 3.6-1 8.4-6.7 8.9-5.3.5-8.4-3.7-7.4-8.1.6-2.9 2.6-5.2 4.4-7-.3 2.1.7 3.4 2 3.8-.7-2.8.1-5.6 1.5-7.7Z"
        fill="#38bdf8"
        stroke="#bae6fd"
        stroke-width="1.1"
        stroke-linejoin="round"
      />
    {/if}
  </svg>
{/if}

<style>
  .atlas-img,
  .atlas-svg {
    display: block;
    flex: none;
    object-fit: contain;
  }

  .atlas-img.is-empty-slot {
    opacity: 0.48;
  }

  .atlas-img.is-ended-step {
    opacity: 0.45;
    filter: sepia(1) hue-rotate(-50deg) saturate(2.4) brightness(0.9);
  }

  :global(:root[data-theme='light']) .atlas-img.is-empty-slot {
    opacity: 0.72;
    filter: brightness(0.76) contrast(1.18);
  }

  .story-progress-svg {
    color: color-mix(in srgb, var(--color-text) 20%, transparent);
  }

  .story-progress-svg.is-done {
    color: #4ade80;
  }

  :global(:root[data-theme='light']) .story-progress-svg.is-done {
    color: #15803d;
  }

  .story-progress-svg.is-group {
    color: #38bdf8;
  }

  :global(:root[data-theme='light']) .story-progress-svg.is-group {
    color: #0284c7;
  }

  .story-progress-svg.is-ended-step {
    color: color-mix(in srgb, var(--color-text) 14%, transparent);
  }

  .crystal-empty-poly {
    fill: color-mix(in srgb, var(--surface-3) 55%, transparent);
    stroke: var(--border-strong, var(--border-secondary));
  }
</style>
