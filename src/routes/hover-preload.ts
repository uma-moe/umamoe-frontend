import { router } from './router';

const hoverDelayMs = 90;

/** Preload a detail route and its cached API data only when the pointer rests on the link. */
export function hoverIntentPreload(node: HTMLAnchorElement) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cancel = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const onEnter = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    cancel();
    timer = setTimeout(() => {
      timer = undefined;
      if (!node.isConnected) return;
      const href = node.getAttribute('href');
      if (!href) return;
      const url = new URL(href, location.origin);
      if (url.origin !== location.origin) return;
      void router.preload(url.pathname as Parameters<typeof router.preload>[0]).catch(() => {});
    }, hoverDelayMs);
  };

  node.addEventListener('pointerenter', onEnter);
  node.addEventListener('pointerleave', cancel);
  node.addEventListener('pointercancel', cancel);

  return {
    destroy() {
      cancel();
      node.removeEventListener('pointerenter', onEnter);
      node.removeEventListener('pointerleave', cancel);
      node.removeEventListener('pointercancel', cancel);
    }
  };
}
