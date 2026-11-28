<script lang="ts">
  import { onDestroy } from 'svelte';
  import { HOLIDAY_CHEERS, triggerBlizzard, triggerBurstFromElement } from './christmas-burst';

  interface Props {
    placement?: 'rail' | 'footer';
  }

  let { placement = 'rail' }: Props = $props();

  let taps = $state(0);
  let customMessage = $state('');
  let hopping = $state(false);
  let bubbleOpen = $state(false);

  let hopTimer: ReturnType<typeof setTimeout> | undefined;
  let bubbleTimer: ReturnType<typeof setTimeout> | undefined;

  const currentCheer = $derived(
    customMessage ||
      (taps > 0 ? HOLIDAY_CHEERS[(taps - 1) % HOLIDAY_CHEERS.length] : HOLIDAY_CHEERS[0])
  );

  function cheer(event: MouseEvent): void {
    const button = event.currentTarget as HTMLElement;
    taps += 1;
    hopping = true;
    bubbleOpen = true;

    if (taps % 5 === 0) {
      customMessage = 'Frost magic! Winter sparkle shower!';
      triggerBlizzard();
      triggerBurstFromElement(button, 34);
    } else if (taps % 3 === 0) {
      customMessage = 'Snowstorm flurry! Full spurt!';
      triggerBlizzard();
      triggerBurstFromElement(button, 26);
    } else {
      customMessage = '';
      triggerBurstFromElement(button, 18);
    }

    if (hopTimer) clearTimeout(hopTimer);
    if (bubbleTimer) clearTimeout(bubbleTimer);

    hopTimer = setTimeout(() => {
      hopping = false;
    }, 560);

    bubbleTimer = setTimeout(() => {
      bubbleOpen = false;
    }, 3600);
  }

  onDestroy(() => {
    if (hopTimer) clearTimeout(hopTimer);
    if (bubbleTimer) clearTimeout(bubbleTimer);
  });
</script>

<div
  class="snow-uma-wrap"
  class:placement-rail={placement === 'rail'}
  class:placement-footer={placement === 'footer'}
>
  <button
    type="button"
    class="snow-uma-button"
    class:hopping
    aria-label="Tap Snow-Uma for a holiday cheer"
    title={bubbleOpen ? currentCheer : 'Tap Snow-Uma for holiday cheer!'}
    onclick={cheer}
  >
    <img
      src="/snow-uma.webp"
      alt=""
      width="48"
      height="64"
      class="snow-uma-art"
      draggable="false"
      decoding="async"
    />
    <span class="snow-uma-copy">
      <strong>Snow-Uma</strong>
      <small>{bubbleOpen ? currentCheer : 'Tap for cheer!'}</small>
    </span>
  </button>

  {#if bubbleOpen}
    <span
      class="cheer-bubble"
      role="status"
      aria-live="polite"
    >
      {currentCheer}
    </span>
  {/if}
</div>

<style>
  .snow-uma-wrap {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .placement-rail {
    margin-top: auto;
    padding: 8px 6px 4px;
  }
  .placement-footer {
    display: none;
    padding: 10px 12px calc(14px + env(safe-area-inset-bottom));
    background: var(--navbar-bg);
    backdrop-filter: blur(14px) saturate(1.2);
  }
  .snow-uma-button {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 6px;
    border: 1px solid rgb(206 232 255 / 0.24);
    border-radius: var(--radius-lg);
    background: radial-gradient(
      circle at 50% 25%,
      rgb(255 232 168 / 0.14),
      rgb(176 218 255 / 0.08) 72%
    );
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.18);
    color: var(--text-primary);
    text-align: left;
    cursor: pointer;
    transition:
      transform 180ms ease,
      border-color 180ms ease,
      box-shadow 180ms ease;
  }
  :global(:root[data-theme='light']) .snow-uma-button {
    border-color: rgb(134 172 214 / 0.36);
    background: linear-gradient(180deg, rgb(255 255 255 / 0.94), rgb(232 244 255 / 0.88));
    box-shadow:
      0 2px 8px rgb(34 64 104 / 0.08),
      inset 0 1px 0 rgb(255 255 255 / 0.96);
  }
  .snow-uma-button:hover {
    transform: translateY(-2px);
    border-color: rgb(255 216 128 / 0.52);
    box-shadow:
      0 6px 16px rgb(4 12 28 / 0.3),
      inset 0 1px 0 rgb(255 245 215 / 0.28);
  }
  .snow-uma-art {
    flex: none;
    width: 42px;
    height: auto;
    display: block;
    filter: brightness(0.92) drop-shadow(0 3px 6px rgb(4 12 28 / 0.34));
    transition:
      transform 200ms ease,
      filter 200ms ease;
  }
  :global(:root[data-theme='light']) .snow-uma-art {
    filter: drop-shadow(0 3px 5px rgb(34 64 104 / 0.16));
  }
  .snow-uma-button:hover .snow-uma-art {
    transform: rotate(-4deg) scale(1.07);
    filter: brightness(1) drop-shadow(0 4px 8px rgb(4 12 28 / 0.36));
  }
  .snow-uma-button.hopping .snow-uma-art {
    animation: uma-hop 540ms cubic-bezier(0.22, 1.4, 0.36, 1);
  }
  .snow-uma-copy {
    display: none;
    min-width: 0;
    flex-direction: column;
    gap: 2px;
    line-height: 1.25;
  }
  .snow-uma-copy strong {
    font-size: 12px;
    color: var(--text-primary);
  }
  .snow-uma-copy small {
    font-size: 11px;
    color: var(--text-secondary);
  }
  .cheer-bubble {
    position: absolute;
    left: calc(100% + 10px);
    bottom: 10px;
    z-index: var(--z-overlay);
    width: max-content;
    max-width: 220px;
    padding: 8px 12px;
    border: 1px solid rgb(255 216 128 / 0.45);
    border-radius: 12px 12px 12px 4px;
    background: var(--dialog-surface-bg);
    box-shadow: var(--shadow-md);
    color: var(--text-primary);
    font-size: 12px;
    font-weight: 600;
    line-height: 1.3;
    pointer-events: none;
    animation: bubble-pop 220ms ease-out;
  }
  @container app-viewport (min-width: 1800px) {
    .placement-rail {
      padding: 10px var(--space-3) 4px;
    }
    .placement-rail .snow-uma-button {
      justify-content: flex-start;
      padding: 8px 10px;
    }
    .placement-rail .snow-uma-art {
      width: 46px;
    }
    .placement-rail .snow-uma-copy {
      display: flex;
    }
    .placement-rail .cheer-bubble {
      display: none;
    }
  }
  @media (max-width: 767px) {
    .placement-footer {
      display: flex;
    }
    .placement-footer .snow-uma-button {
      width: auto;
      padding: 5px 14px 5px 8px;
      border-radius: var(--radius-pill);
    }
    .placement-footer .snow-uma-art {
      width: 28px;
    }
    .placement-footer .snow-uma-copy {
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 6px;
    }
    .placement-footer .snow-uma-copy strong {
      display: none;
    }
    .placement-footer .cheer-bubble {
      display: none;
    }
  }
  @keyframes uma-hop {
    0% {
      transform: translateY(0) scale(1);
    }
    30% {
      transform: translateY(-9px) rotate(-8deg) scale(1.1);
    }
    60% {
      transform: translateY(1px) rotate(6deg) scale(0.96);
    }
    82% {
      transform: translateY(-3px) rotate(-2deg) scale(1.03);
    }
    100% {
      transform: translateY(0) scale(1);
    }
  }
  @keyframes bubble-pop {
    from {
      opacity: 0;
      transform: translate(-6px, 4px) scale(0.92);
    }
    to {
      opacity: 1;
      transform: translate(0, 0) scale(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .snow-uma-button.hopping .snow-uma-art,
    .cheer-bubble {
      animation: none;
    }
  }
</style>
