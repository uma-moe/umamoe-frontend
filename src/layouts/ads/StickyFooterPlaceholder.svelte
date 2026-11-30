<script lang="ts">
  // Matches Publift tag 4302's m breakpoint (PAGE_LAYOUT.ads.desktopFooterMin).
  const DESKTOP_FOOTER_MIN = 1098;
  const CLOSE_TAB_HEIGHT = 28;

  let closed = $state(false);
  let viewportWidth = $state(typeof window === 'undefined' ? 1280 : window.innerWidth);

  const desktopFooter = $derived(viewportWidth >= DESKTOP_FOOTER_MIN);
  const slot = $derived(desktopFooter ? 'scrolling_sticky_footer' : 'sticky_footer');
  const size = $derived(desktopFooter ? { width: 728, height: 90 } : { width: 320, height: 50 });

  $effect(() => {
    const updateWidth = () => {
      viewportWidth = window.innerWidth;
    };

    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => {
      window.removeEventListener('resize', updateWidth);
      document.documentElement.style.removeProperty('--footer-ad-height');
    };
  });

  $effect(() => {
    document.documentElement.style.setProperty(
      '--footer-ad-height',
      `${closed ? 0 : size.height + CLOSE_TAB_HEIGHT}px`
    );
  });
</script>

{#if !closed}
  <aside
    class="uma-footer-ad uma-footer-ad--placeholder"
    aria-label="Sticky footer ad placeholder"
    data-ad-placeholder="true"
    data-ad-placement={slot}
  >
    <div
      class="footer-placeholder-body"
      style:width={`${size.width}px`}
      style:height={`${size.height}px`}
    >
      <strong>Ad placeholder (footer)</strong>
      <small>{slot}, {size.width}x{size.height}</small>
    </div>
    <button
      type="button"
      class="footer-ad-close"
      aria-label="Close footer ad"
      title="Close footer ad"
      onclick={() => (closed = true)}
    >
      ×
    </button>
  </aside>
{/if}

<style>
  .uma-footer-ad--placeholder {
    border: 1px dashed var(--accent-primary) !important;
    border-bottom: 0 !important;
    border-radius: var(--radius-sm) 0 0 0;
    background: var(--surface-overlay) !important;
  }
  .footer-placeholder-body {
    max-width: calc(100vw - 8px);
    display: grid;
    place-items: center;
    align-content: center;
    gap: 2px;
    padding: 4px 8px;
    background: rgb(var(--accent-primary-rgb) / 0.1);
    color: var(--text-secondary);
    text-align: center;
  }
  .footer-placeholder-body strong {
    color: var(--accent-primary);
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .footer-placeholder-body small {
    max-width: 100%;
    overflow: hidden;
    font-size: 10px;
    font-family: var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
