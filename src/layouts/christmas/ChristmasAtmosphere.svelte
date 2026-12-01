<script lang="ts">
  import { onMount } from 'svelte';
  import './christmas-theme.css';
  import ChristmasSnow from './snow/ChristmasSnow.svelte';

  let { capsHost }: { capsHost: HTMLElement } = $props();

  const FROST_CARD_SELECTOR = '.quick-link, .card, .circle-card, .settings-card';

  onMount(() => {
    let activeCard: HTMLElement | null = null;
    let pendingEvent: PointerEvent | null = null;
    let rafId: number | undefined;

    function updateFrostGlint(): void {
      rafId = undefined;
      const event = pendingEvent;
      pendingEvent = null;
      if (!event) return;

      const target = event.target instanceof Element ? event.target : null;
      const card = target ? (target.closest(FROST_CARD_SELECTOR) as HTMLElement | null) : null;

      if (activeCard && activeCard !== card) {
        activeCard.style.removeProperty('--frost-mx');
        activeCard.style.removeProperty('--frost-my');
        activeCard = null;
      }

      if (!card) return;
      const rect = card.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const px = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
      const py = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
      card.style.setProperty('--frost-mx', `${px.toFixed(1)}%`);
      card.style.setProperty('--frost-my', `${py.toFixed(1)}%`);
      activeCard = card;
    }

    function handlePointerMove(event: PointerEvent): void {
      if (event.pointerType !== 'mouse') return;
      pendingEvent = event;
      if (rafId === undefined) rafId = requestAnimationFrame(updateFrostGlint);
    }

    function handlePointerLeave(): void {
      if (activeCard) {
        activeCard.style.removeProperty('--frost-mx');
        activeCard.style.removeProperty('--frost-my');
        activeCard = null;
      }
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      handlePointerLeave();
      if (rafId !== undefined) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
    };
  });
</script>

<div
  class="christmas-backdrop"
  aria-hidden="true"
>
  <div class="christmas-forest"></div>
  <div class="christmas-scrim"></div>
</div>
<ChristmasSnow {capsHost} />

<style>
  .christmas-backdrop {
    position: fixed;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .christmas-forest {
    position: absolute;
    inset: -12px;
    background-image: url('/christmas-forest.webp');
    background-position: center 46%;
    background-repeat: no-repeat;
    background-size: cover;
    filter: blur(0.8px) saturate(1.04);
  }
  .christmas-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgb(10 18 35 / 0.52) 0%,
      rgb(11 20 37 / 0.64) 55%,
      rgb(9 16 30 / 0.78) 100%
    );
  }
  :global(:root[data-theme='light']) .christmas-forest {
    filter: blur(0.8px) brightness(1.06) saturate(1.02);
  }
  :global(:root[data-theme='light']) .christmas-scrim {
    background: linear-gradient(
      180deg,
      rgb(245 250 255 / 0.56) 0%,
      rgb(239 247 254 / 0.68) 55%,
      rgb(232 242 252 / 0.78) 100%
    );
  }
</style>
