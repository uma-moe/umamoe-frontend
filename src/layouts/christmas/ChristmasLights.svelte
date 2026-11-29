<script lang="ts">
  import { onDestroy } from 'svelte';
  import { triggerBurstFromElement } from './christmas-burst';

  const BULB_PALETTE = [
    { color: '#ffd97d', glow: 'rgb(255 217 125 / 0.72)' },
    { color: '#ff7888', glow: 'rgb(255 120 136 / 0.68)' },
    { color: '#fff2cc', glow: 'rgb(255 242 204 / 0.74)' },
    { color: '#7dd3fc', glow: 'rgb(125 211 252 / 0.68)' },
    { color: '#6ee7b7', glow: 'rgb(110 231 183 / 0.68)' }
  ] as const;

  let strandEl: HTMLElement;
  let strandWidth = $state(960);
  let popped = $state<Record<number, number>>({});
  const activeTimers = new Set<ReturnType<typeof setTimeout>>();

  const bulbCount = $derived(Math.min(28, Math.max(7, Math.round(strandWidth / 64))));

  const bulbs = $derived(
    Array.from({ length: bulbCount }, (_, index) => {
      const tone = BULB_PALETTE[index % BULB_PALETTE.length]!;
      const progress = (index + 0.5) / bulbCount;
      const drop = index % 2 === 0 ? 5.5 : 8;
      const duration = 2.6 + ((index * 0.57) % 2.1);
      const delay = (index * 0.41) % 2.4;
      return {
        index,
        leftPct: progress * 100,
        drop,
        color: tone.color,
        glow: tone.glow,
        duration,
        delay
      };
    })
  );

  const wirePath = $derived.by(() => {
    const count = bulbCount;
    const segWidth = 1000 / count;
    let d = 'M 0 1';
    for (let index = 0; index < count; index++) {
      const startX = index * segWidth;
      const midX = startX + segWidth / 2;
      const endX = startX + segWidth;
      const sag = index % 2 === 0 ? 11 : 14;
      d += ` Q ${midX.toFixed(1)} ${sag} ${endX.toFixed(1)} 1.5`;
    }

    return d;
  });

  function measureStrand(node: HTMLElement) {
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) strandWidth = entry.contentRect.width;
    });

    observer.observe(node);
    return {
      destroy() {
        observer.disconnect();
      }
    };
  }

  function flashSingleBulb(index: number, burstCount: number): void {
    popped = { ...popped, [index]: (popped[index] ?? 0) + 1 };

    if (burstCount > 0) {
      const target = strandEl?.querySelector(`[data-bulb-index="${index}"]`);
      triggerBurstFromElement(target ?? null, burstCount);
    }

    const clearTimer = setTimeout(() => {
      activeTimers.delete(clearTimer);
      const next = { ...popped };
      delete next[index];
      popped = next;
    }, 640);

    activeTimers.add(clearTimer);
  }

  /** Clicking any bulb sends a sparkling boing wave across its neighbors. */
  function popBulb(origin: number): void {
    flashSingleBulb(origin, 16);

    const maxReach = Math.min(5, bulbCount);
    for (let distance = 1; distance <= maxReach; distance++) {
      const rippleTimer = setTimeout(() => {
        activeTimers.delete(rippleTimer);
        if (origin - distance >= 0) flashSingleBulb(origin - distance, distance <= 2 ? 6 : 0);
        if (origin + distance < bulbCount)
          flashSingleBulb(origin + distance, distance <= 2 ? 6 : 0);
      }, distance * 68);

      activeTimers.add(rippleTimer);
    }
  }

  onDestroy(() => {
    for (const timer of activeTimers) clearTimeout(timer);
    activeTimers.clear();
  });
</script>

<div
  bind:this={strandEl}
  class="christmas-lights"
  use:measureStrand
  aria-hidden="true"
>
  <svg
    class="lights-wire"
    viewBox="0 0 1000 22"
    preserveAspectRatio="none"
  >
    <path
      class="wire-shadow"
      d={wirePath}
    />
    <path
      class="wire-cord"
      d={wirePath}
    />
  </svg>
  {#each bulbs as bulb (bulb.index)}
    <button
      type="button"
      tabindex="-1"
      aria-label="Twinkle holiday light"
      data-bulb-index={bulb.index}
      class="bulb"
      class:popped={Boolean(popped[bulb.index])}
      style:left="{bulb.leftPct}%"
      style:top="{bulb.drop}px"
      style:--bulb-color={bulb.color}
      style:--bulb-glow={bulb.glow}
      style:--bulb-duration="{bulb.duration}s"
      style:--bulb-delay="{bulb.delay}s"
      onclick={() => popBulb(bulb.index)}
    >
      <span class="bulb-cap"></span>
      <span class="bulb-glass"></span>
    </button>
  {/each}
</div>

<style>
  .christmas-lights {
    position: absolute;
    left: 0;
    right: 0;
    top: calc(100% - 1px);
    height: 26px;
    pointer-events: none;
    overflow-x: clip;
    z-index: 2;
  }
  .lights-wire {
    position: absolute;
    inset: 0 0 auto;
    width: 100%;
    height: 17px;
    fill: none;
  }
  .wire-shadow {
    stroke: rgb(6 14 26 / 0.45);
    stroke-width: 3.4;
    transform: translateY(1px);
  }
  .wire-cord {
    stroke: #2f5b46;
    stroke-width: 1.75;
    opacity: 0.92;
  }
  :global(:root[data-theme='light']) .wire-shadow {
    stroke: rgb(32 62 98 / 0.14);
  }
  :global(:root[data-theme='light']) .wire-cord {
    stroke: #2d6a4f;
    opacity: 0.85;
  }
  .bulb {
    position: absolute;
    width: 16px;
    height: 22px;
    margin-left: -8px;
    padding: 0;
    border: 0;
    background: transparent;
    display: flex;
    flex-direction: column;
    align-items: center;
    cursor: pointer;
    pointer-events: auto;
    transform-origin: top center;
    transition: transform 160ms ease;
  }
  .bulb:hover {
    transform: rotate(-8deg) scale(1.18);
  }
  .bulb.popped {
    animation: bulb-boing 620ms cubic-bezier(0.22, 1.4, 0.36, 1);
  }
  .bulb-cap {
    width: 5px;
    height: 3.5px;
    border-radius: 2px 2px 1px 1px;
    background: linear-gradient(180deg, #4b6e5c, #233b30);
    box-shadow: 0 1px 0 rgb(255 224 140 / 0.35);
  }
  .bulb-glass {
    position: relative;
    width: 8px;
    height: 11px;
    border-radius: 42% 42% 56% 56%;
    background: radial-gradient(circle at 38% 35%, #ffffff 0%, var(--bulb-color) 62%);
    box-shadow:
      0 2px 10px 1px var(--bulb-glow),
      0 6px 18px 2px var(--bulb-glow),
      inset -1.5px -2px 2.5px rgb(0 0 0 / 0.14);
    animation: bulb-twinkle var(--bulb-duration) ease-in-out var(--bulb-delay) infinite;
  }
  .bulb-glass::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 2.5px;
    height: 3.5px;
    border-radius: 50%;
    background: rgb(255 255 255 / 0.85);
  }
  :global(:root[data-theme='light']) .bulb-glass {
    box-shadow:
      0 1px 6px 1px var(--bulb-glow),
      inset -1.5px -2px 2.5px rgb(0 0 0 / 0.12);
  }
  .bulb.popped .bulb-glass {
    filter: brightness(1.35);
    box-shadow:
      0 0 18px 5px var(--bulb-glow),
      0 0 7px 1px #fff;
  }
  @keyframes bulb-twinkle {
    0%,
    100% {
      opacity: 1;
      transform: scale(1);
    }
    50% {
      opacity: 0.64;
      transform: scale(0.93);
    }
  }
  @keyframes bulb-boing {
    0% {
      transform: scale(1) rotate(0deg);
    }
    25% {
      transform: scale(1.32) rotate(-13deg);
    }
    55% {
      transform: scale(0.95) rotate(9deg);
    }
    80% {
      transform: scale(1.06) rotate(-4deg);
    }
    100% {
      transform: scale(1) rotate(0deg);
    }
  }
  @media (max-width: 767px) {
    .christmas-lights {
      height: 18px;
    }
    .lights-wire {
      height: 12px;
    }
    .bulb {
      width: 14px;
      height: 16px;
      margin-left: -7px;
      transform: translateY(-2px);
    }
    .bulb-cap {
      width: 4px;
      height: 3px;
    }
    .bulb-glass {
      width: 6.5px;
      height: 8.5px;
      box-shadow: 0 2px 7px 1px var(--bulb-glow);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .bulb-glass,
    .bulb.popped {
      animation: none;
    }
  }
</style>
