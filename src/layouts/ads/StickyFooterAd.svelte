<script lang="ts">
  import { onMount } from 'svelte';
  import { isElementVisible } from '@/lib/element-visibility';
  import { adPlaceholdersEnabled } from '@/services/ads/ad-placeholders';
  import { fuseEnabled } from '@/services/ads/fuse-ads';

  const containers =
    '.publift-widget-sticky_footer-container, .publift-widget-scrolling_sticky_footer-container';

  const providerButton =
    '.publift-widget-sticky_footer-button, .publift-widget-scrolling_sticky_footer-button';

  // Breakout overlays (e.g. Seedtag inScreen) render their own fixed bottom bar + close button
  // on document.body on top of Publift's sticky footer container.
  const externalOverlayRoot = '#inScreen, .st-adunit-inscreen';
  const externalOverlayAd = '#inScreen .st-adunit-ad, .st-adunit-inscreen .st-adunit-ad';
  const externalCloseButton =
    '#inScreen [data-testid="close-button"], #inScreen .x-to-close, .st-adunit-inscreen [data-testid="close-button"], .st-adunit-inscreen .x-to-close';

  onMount(() => {
    if ($adPlaceholdersEnabled || !fuseEnabled()) return;
    const observed = new WeakSet<HTMLElement>();
    const observedExternal = new WeakSet<HTMLElement>();
    const docObservers = new Map<HTMLElement, MutationObserver>();
    const shown = new WeakSet<Element>();
    const frames = new Set<HTMLIFrameElement>();
    const externalAds = new Set<HTMLElement>();
    let externalVisible = false;
    let externalClosePendingUntil = 0;
    let resizeFrame = 0;
    const sizes = new ResizeObserver(() => {
      // Closing changes layout; apply it outside the observer's delivery cycle.
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(sync);
    });

    const dismissed = () => document.documentElement.classList.contains('footer-ad-dismissed');
    const dismiss = () => {
      if (dismissed()) return;
      // Document state survives SPA navigation, but resets on a fresh page load.
      document.documentElement.classList.add('footer-ad-dismissed');
      sync();
    };

    const closeProvider = (container: Element) => {
      // Publift's close action stops refresh. Destroying the zone removes DOM
      // still referenced by its scrolling widget's retained event handlers.
      if (!container.classList.contains('closed'))
        container.querySelector<HTMLElement>(providerButton)?.click();
    };

    const hasDirectText = (node: Node): boolean => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) return true;
      }
      return false;
    };

    const trackFrame = (frame: HTMLIFrameElement) => {
      if (frames.has(frame)) return;
      frames.add(frame);
      sizes.observe(frame);
      frame.addEventListener('load', sync);
    };

    // Detect blank friendly iframes left behind when a breakout/inScreen creative renders its own
    // floating self-closing bar outside our wrapper, or empties itself after a user closes it.
    const hasVisibleCreative = (frame: HTMLIFrameElement, depth = 0): boolean => {
      if (
        frame.clientWidth <= 1 ||
        frame.clientHeight <= 1 ||
        !isElementVisible(frame, { visibilityProperty: true })
      )
        return false;

      try {
        const doc = frame.contentDocument;
        if (!doc) return true;
        if (doc.readyState !== 'complete') return true;
        const body = doc.body;
        if (!body) return false;
        if (!docObservers.has(body)) {
          const docObserver = new MutationObserver(() => sync());
          docObserver.observe(body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['style', 'class', 'hidden']
          });
          docObservers.set(body, docObserver);
        }

        if (hasDirectText(body)) return true;
        const bodyStyle = doc.defaultView?.getComputedStyle(body);
        if (bodyStyle?.backgroundImage && bodyStyle.backgroundImage !== 'none') return true;

        const elements = body.querySelectorAll('*');
        for (const el of elements) {
          if (
            el.tagName === 'SCRIPT' ||
            el.tagName === 'STYLE' ||
            el.tagName === 'LINK' ||
            el.tagName === 'META' ||
            el.tagName === 'NOSCRIPT'
          )
            continue;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 1 || rect.height <= 1) continue;
          const style = doc.defaultView?.getComputedStyle(el);
          if (style?.display === 'none' || style?.visibility === 'hidden' || style?.opacity === '0')
            continue;
          if (el.tagName === 'IFRAME') {
            const nested = el as HTMLIFrameElement;
            trackFrame(nested);
            if (depth >= 2 || hasVisibleCreative(nested, depth + 1)) return true;
            continue;
          }
          if (el.tagName === 'IMG') {
            const img = el as HTMLImageElement;
            if (img.complete && (img.naturalWidth <= 1 || img.naturalHeight <= 1)) continue;
            return true;
          }
          if (
            el.tagName === 'CANVAS' ||
            el.tagName === 'SVG' ||
            el.tagName === 'VIDEO' ||
            el.tagName === 'OBJECT' ||
            el.tagName === 'EMBED' ||
            hasDirectText(el) ||
            (style &&
              ((style.backgroundColor &&
                style.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
                style.backgroundColor !== 'transparent') ||
                (style.backgroundImage && style.backgroundImage !== 'none')))
          )
            return true;
        }

        return false;
      } catch {
        // Cross-origin SafeFrame or sandboxed creative iframe cannot be inspected; treat as visible.
        return true;
      }
    };

    const isVisibleExternalOverlay = (el: HTMLElement): boolean => {
      if (el.closest(containers)) return false;
      if (!isElementVisible(el, { visibilityProperty: true })) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return false;
      if (rect.top >= innerHeight || rect.bottom <= 0) return false;
      return getComputedStyle(el).opacity !== '0';
    };

    const sync = () => {
      for (const root of document.querySelectorAll<HTMLElement>(externalOverlayRoot)) {
        if (!observedExternal.has(root)) {
          observedExternal.add(root);
          observer.observe(root, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class', 'hidden', 'style']
          });
        }
      }

      const visibleExternal = dismissed()
        ? []
        : [...document.querySelectorAll<HTMLElement>(externalOverlayAd)].filter((ad) => {
            if (!externalAds.has(ad)) {
              externalAds.add(ad);
              sizes.observe(ad);
            }
            return isVisibleExternalOverlay(ad);
          });

      if (externalVisible && !visibleExternal.length && Date.now() <= externalClosePendingUntil) {
        externalVisible = false;
        dismiss();
        return;
      }

      externalVisible = visibleExternal.length > 0;
      const suppressedByExternal = externalVisible;
      let footerHeight = visibleExternal.reduce(
        (max, ad) => Math.max(max, ad.getBoundingClientRect().height),
        0
      );
      const allContainers = [...document.querySelectorAll<HTMLElement>(containers)];
      const hasBothWidgets = allContainers.length > 1;
      allContainers.forEach((container) => {
        if (dismissed()) {
          closeProvider(container);
          // Publift retains scroll handlers referencing this wrapper; keep its hidden DOM intact.
          return;
        }

        if (!observed.has(container)) {
          observed.add(container);
          container.classList.add('uma-footer-ad');
          observer.observe(container, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class', 'hidden', 'style']
          });
        }

        // If both mobile sticky_footer (<1098px) and desktop scrolling_sticky_footer (>=1098px)
        // exist after a resize (e.g. snapping to 1/3 screen width), suppress the inactive one so
        // two sticky footers never stack behind each other.
        const inactiveForWidth =
          hasBothWidgets &&
          (innerWidth < 1098
            ? container.classList.contains('publift-widget-scrolling_sticky_footer-container')
            : container.classList.contains('publift-widget-sticky_footer-container'));
        const hiddenByLayout = inactiveForWidth || getComputedStyle(container).display === 'none';
        const creatives = [...container.querySelectorAll('iframe')];
        const visible = hiddenByLayout
          ? []
          : creatives.filter((frame) => hasVisibleCreative(frame));

        // Only treat Publift's own .closed transition after display as a permanent dismissal.
        // Unfilled GPT refreshes collapse/hide the inner slot div and should recover on the next refresh.
        if (shown.has(container) && container.classList.contains('closed')) {
          dismiss();
          return;
        }

        if (visible.length && !container.classList.contains('closed')) {
          shown.add(container);
          const height = `${Math.max(...visible.map((frame) => frame.clientHeight))}px`;
          if (container.style.getPropertyValue('--footer-creative-height') !== height)
            container.style.setProperty('--footer-creative-height', height);
        }

        let close = container.querySelector<HTMLButtonElement>('.footer-ad-close');
        if (!close) {
          close = document.createElement('button');
          close.type = 'button';
          close.className = 'footer-ad-close';
          close.setAttribute('aria-label', 'Close footer ad');
          close.title = 'Close footer ad';
          close.textContent = '×';
          close.onclick = dismiss;
          container.append(close);
        }

        const empty =
          suppressedByExternal ||
          hiddenByLayout ||
          !visible.length ||
          container.classList.contains('closed');
        if (container.classList.contains('footer-ad-empty') !== empty)
          container.classList.toggle('footer-ad-empty', empty);

        if (!empty) {
          const containerHeight = container.getBoundingClientRect().height;
          const closeHeight = close.getBoundingClientRect().height;
          footerHeight = Math.max(footerHeight, containerHeight + closeHeight);
        }

        for (const frame of creatives) trackFrame(frame);
      });

      document.documentElement.style.setProperty('--footer-ad-height', `${footerHeight}px`);
      for (const frame of frames) {
        if (!frame.isConnected || !frame.ownerDocument.defaultView) {
          sizes.unobserve(frame);
          frame.removeEventListener('load', sync);
          frames.delete(frame);
        }
      }
      for (const ad of externalAds) {
        if (!ad.isConnected) {
          sizes.unobserve(ad);
          externalAds.delete(ad);
        }
      }
      for (const [body, docObserver] of docObservers) {
        if (!body.isConnected || !body.ownerDocument.defaultView) {
          docObserver.disconnect();
          docObservers.delete(body);
        }
      }
    };

    const observer = new MutationObserver((records) => {
      // Scrolling creatives update margin-top on .fuse-slot-sticky continuously; ignore those ticks.
      if (
        records.some((record) => {
          if (record.type === 'childList' || record.attributeName !== 'style') return true;
          if (!(record.target instanceof HTMLElement)) return false;
          if (!record.target.classList.contains('fuse-slot-sticky')) return true;
          return (
            record.target.style.display === 'none' ||
            record.target.style.visibility === 'hidden' ||
            record.target.closest('.footer-ad-empty') !== null
          );
        })
      )
        sync();
    });

    observer.observe(document.body, { childList: true, subtree: true });
    const positions = new WeakMap<HTMLElement, { x: number; y: number }>();
    const scrollTimeline = (event: Event) => {
      const board = event.target;
      if (!(board instanceof HTMLElement) || !board.matches('.timeline-board.desktop')) return;
      const previous = positions.get(board);
      positions.set(board, { x: board.scrollLeft, y: board.scrollTop });
      if (!previous || dismissed()) return;
      const dx = board.scrollLeft - previous.x,
        dy = board.scrollTop - previous.y;

      const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      document
        .querySelectorAll<HTMLElement>('.uma-footer-ad > .publift-widget-scrolling_sticky_footer')
        .forEach((widget) => {
          const slot = widget.querySelector<HTMLElement>('.fuse-slot-sticky');
          const frame = widget.querySelector('iframe');
          if (!slot || !frame) return;
          const range = Math.max(0, frame.offsetHeight - widget.clientHeight);
          if (!range) return;
          // Match the publisher's gradual reveal while the timeline scrolls inside the page.
          const offset = -(parseFloat(getComputedStyle(slot).marginTop) || 0);
          slot.style.marginTop = `${-Math.max(0, Math.min(range, offset + (delta * range) / (2 * innerHeight)))}px`;
        });
    };

    const onExternalClosePointerDown = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(externalCloseButton))
        externalClosePendingUntil = Date.now() + 500;
    };

    const onExternalCloseClick = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(externalCloseButton)) {
        externalClosePendingUntil = Date.now() + 500;
        // Let the breakout creative's own close handler run first before hiding its container.
        queueMicrotask(dismiss);
      }
    };

    const onExternalCloseKeydown = (event: KeyboardEvent) => {
      if (
        (event.key === 'Enter' || event.key === ' ') &&
        event.target instanceof Element &&
        event.target.closest(externalCloseButton)
      ) {
        externalClosePendingUntil = Date.now() + 500;
        queueMicrotask(dismiss);
      }
    };

    document.addEventListener('scroll', scrollTimeline, true);
    document.addEventListener('pointerdown', onExternalClosePointerDown, true);
    document.addEventListener('click', onExternalCloseClick, true);
    document.addEventListener('keydown', onExternalCloseKeydown, true);
    window.addEventListener('resize', sync);
    sync();
    return () => {
      observer.disconnect();
      docObservers.forEach((docObserver) => docObserver.disconnect());
      docObservers.clear();
      sizes.disconnect();
      frames.forEach((frame) => frame.removeEventListener('load', sync));
      externalAds.clear();
      cancelAnimationFrame(resizeFrame);
      document.removeEventListener('scroll', scrollTimeline, true);
      document.removeEventListener('pointerdown', onExternalClosePointerDown, true);
      document.removeEventListener('click', onExternalCloseClick, true);
      document.removeEventListener('keydown', onExternalCloseKeydown, true);
      window.removeEventListener('resize', sync);
      document.documentElement.style.removeProperty('--footer-ad-height');
    };
  });
</script>

{#if $adPlaceholdersEnabled}
  {#await import('./StickyFooterPlaceholder.svelte') then module}
    <module.default />
  {/await}
{/if}

<style>
  /* Fit the creative's width while retaining the publisher's scrolling viewport. */
  :global(.uma-footer-ad) {
    position: fixed !important;
    inset: auto auto 0 50% !important;
    width: max-content !important;
    height: auto !important;
    min-width: 0 !important;
    min-height: 0 !important;
    max-height: none !important;
    margin: 0 !important;
    padding: 0 !important;
    transform: translateX(-50%) !important;
    overflow: visible !important;
    border: 0 !important;
    background: var(--surface-overlay) !important;
    box-shadow:
      0 0 0 1px var(--border-primary),
      var(--shadow-md) !important;
    z-index: var(--z-sticky-ad) !important;
    transition: none !important;
  }
  :global(
    .uma-footer-ad > :is(.publift-widget-sticky_footer, .publift-widget-scrolling_sticky_footer)
  ),
  :global(.uma-footer-ad .fuse-slot-sticky),
  :global(.uma-footer-ad .fuse-slot) {
    width: max-content !important;
    min-width: 0 !important;
    min-height: 0 !important;
    max-width: none !important;
    max-height: none !important;
    padding: 0 !important;
    border: 0 !important;
    background: transparent !important;
    transition: none !important;
  }
  :global(.uma-footer-ad > .publift-widget-sticky_footer) {
    height: auto !important;
  }
  :global(.uma-footer-ad > .publift-widget-scrolling_sticky_footer) {
    /* Keep the configured window height for tall creatives; shrink to short banners.
       Publift moves .fuse-slot-sticky with margin-top as the page scrolls. */
    max-height: var(--footer-creative-height, none) !important;
    overflow: hidden !important;
  }
  :global(.uma-footer-ad iframe) {
    vertical-align: bottom;
  }
  :global(.uma-footer-ad.footer-ad-empty) {
    background: transparent !important;
    box-shadow: none !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }
  :global(.uma-footer-ad.footer-ad-empty .footer-ad-close),
  :global(
    :is(.publift-widget-sticky_footer-container, .publift-widget-scrolling_sticky_footer-container)
      :is([class$='-container-background'], [class$='-button'])
  ),
  :global(
    html.footer-ad-dismissed
      :is(
        .publift-widget-sticky_footer-container,
        .publift-widget-scrolling_sticky_footer-container,
        #inScreen,
        .st-adunit-inscreen
      )
  ) {
    display: none !important;
  }
  :global(.footer-ad-close) {
    position: absolute;
    right: 0;
    bottom: 100%;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 32px;
    height: 28px;
    padding: 0;
    border: 1px solid var(--border-primary);
    border-bottom: 0;
    border-radius: var(--radius-sm) var(--radius-sm) 0 0;
    background: var(--surface-overlay);
    color: var(--text-secondary);
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
  }
  :global(.footer-ad-close:hover) {
    background: var(--surface-2);
    color: var(--text-primary);
  }
  :global(html:has(.mobile-bottom-toolbar:not(.is-footer-visible)) .uma-footer-ad) {
    bottom: var(--timeline-toolbar-height) !important;
  }
  @media (max-width: 767px) {
    :global(.footer-ad-close) {
      width: 28px;
      height: 28px;
      border-radius: 4px 4px 0 0;
      font-size: 18px;
    }
  }
</style>
