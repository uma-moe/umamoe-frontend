import type { Attachment } from 'svelte/attachments';
import { popoverPosition } from '@/lib/popover-position';

const RAIL_GAP = 9;
const VIEWPORT_MARGIN = 8;

/**
 * Shows a compact rail panel beside its navigation item, on the side facing the page. It opens in
 * the top layer because the companion rail scrolls and would clip it.
 */
export function railPopover(align: 'start' | 'center'): Attachment<HTMLElement> {
  return (panel) => {
    const item = panel.parentElement;
    if (!item) return;

    const place = () => {
      const anchor = item.getBoundingClientRect();
      const box = panel.getBoundingClientRect();
      const railIsOnRight = anchor.left + anchor.width / 2 > innerWidth / 2;
      const left = railIsOnRight ? anchor.left - box.width - RAIL_GAP : anchor.right + RAIL_GAP;
      const top =
        align === 'center' ? anchor.top + (anchor.height - box.height) / 2 : anchor.top - 1;
      const lowestTop = innerHeight - box.height - VIEWPORT_MARGIN;

      const position = popoverPosition(
        panel,
        left,
        Math.max(VIEWPORT_MARGIN, Math.min(top, lowestTop))
      );
      panel.style.left = `${position.left}px`;
      panel.style.top = `${position.top}px`;
    };

    panel.popover = 'manual';
    panel.showPopover();
    place();

    // Scroll events do not bubble, so capture the rail's own scrolling too.
    document.addEventListener('scroll', place, { capture: true, passive: true });
    window.addEventListener('resize', place);

    return () => {
      document.removeEventListener('scroll', place, { capture: true });
      window.removeEventListener('resize', place);
      if (panel.matches(':popover-open')) panel.hidePopover();
      panel.popover = null;
    };
  };
}
