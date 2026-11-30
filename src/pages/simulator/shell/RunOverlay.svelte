<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import LogoMark from '@/components/LogoMark.svelte';

  /**
   * Covers a tab's results while a run is under way: over the last results when there are some, as the whole page
   * otherwise. Its status keeps to the middle of the screen however far the page under it is scrolled.
   */
  interface Props {
    /** What is running, such as `Simulating 1,000 races`. */
    title: string;
    /** What it runs on, such as `9 runners on Tokyo 1,600 m`. */
    detail?: string;
    /** The status element, for the page to move focus to when the run starts. */
    element?: HTMLElement;
    oncancel?: () => void;
  }

  let { title, detail, element = $bindable(), oncancel }: Props = $props();

  let elapsedSeconds = $state(0);

  $effect(() => {
    const started = performance.now();
    const timer = setInterval(() => {
      elapsedSeconds = Math.floor((performance.now() - started) / 1000);
    }, 1000);

    return () => clearInterval(timer);
  });
</script>

<div class="run-overlay">
  <div class="panel">
    <LogoMark
      size={56}
      label=""
      animated
    />
    <p
      class="status"
      role="status"
      tabindex="-1"
      bind:this={element}
    >
      <strong>{title}</strong>
      {#if detail}
        <span>{detail}</span>
      {/if}
    </p>
    <!-- Counted outside the status, so a screen reader is not told every second that passes. -->
    <p
      class="elapsed"
      aria-hidden="true"
    >
      {elapsedSeconds} s, the results open here when they are ready
    </p>
    <span
      class="progress"
      aria-hidden="true"
    ></span>
    {#if oncancel}
      <Button
        variant="secondary"
        size="sm"
        onclick={oncancel}
      >
        Cancel
      </Button>
    {/if}
  </div>
</div>

<style>
  .run-overlay {
    position: absolute;
    inset: 0;
    z-index: 6;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    border-radius: var(--radius-lg);
    background: color-mix(in srgb, var(--color-canvas) 88%, transparent);
  }
  .panel {
    position: sticky;
    top: 28dvh;
    display: grid;
    justify-items: center;
    gap: 8px;
    width: min(360px, 100%);
    margin-block: 14dvh;
    padding: 0 16px;
    text-align: center;
  }
  p {
    margin: 0;
  }
  .status {
    display: grid;
    gap: 2px;
    margin-top: 6px;
    outline: none;
  }
  .status strong {
    font-size: 18px;
    font-weight: 650;
  }
  .status span {
    color: var(--text-secondary);
    font-size: 13px;
  }
  .elapsed {
    color: var(--text-secondary);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .progress {
    position: relative;
    overflow: hidden;
    width: 100%;
    height: 2px;
    margin-block: 6px;
    border-radius: 1px;
    background: var(--border-subtle);
  }
  .progress::after {
    content: '';
    position: absolute;
    inset-block: 0;
    left: 0;
    width: 40%;
    border-radius: 1px;
    background: var(--accent-primary);
    animation: sweep 1.4s ease-in-out infinite;
  }
  @keyframes sweep {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(250%);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .progress::after {
      width: 100%;
      animation: none;
      opacity: 0.5;
    }
  }
</style>
