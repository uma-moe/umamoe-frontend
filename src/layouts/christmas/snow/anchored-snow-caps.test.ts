import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnchoredSnowCaps } from './anchored-snow-caps';

type NearbyCallback = (entries: Partial<IntersectionObserverEntry>[]) => void;

let reportNearby: NearbyCallback;
let pendingFrames: FrameRequestCallback[] = [];

function flushFrames(): void {
  const frames = pendingFrames;
  pendingFrames = [];
  for (const frame of frames) frame(0);
}

function stubRect(element: Element, rect: DOMRect): void {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(rect);
}

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: NearbyCallback) {
        reportNearby = callback;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  );
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
    pendingFrames.push(frame);
    return pendingFrames.length;
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  pendingFrames = [];
  document.body.innerHTML = '';
});

describe('mountAnchoredSnowCaps', () => {
  it('places a cap on a nearby surface relative to the layer and releases it out of range', () => {
    const host = document.createElement('div');
    const card = document.createElement('div');
    card.className = 'card';
    host.append(card);
    document.body.append(host);
    stubRect(card, new DOMRect(20, 300, 200, 80));

    const caps = mountAnchoredSnowCaps(host, false);
    const layer = host.querySelector('.christmas-snow-caps')!;
    stubRect(layer, new DOMRect(0, 100, 1024, 2000));
    reportNearby([{ target: card, isIntersecting: true }]);
    flushFrames();
    const placedCap = layer.querySelector<HTMLCanvasElement>('.christmas-snow-cap');

    // A desktop-width panel cap is 9px tall, so the canvas starts 16px above the card's top edge.
    expect(placedCap?.style.transform).toBe('translate(12px, 184px)');
    expect(placedCap?.style.width).toBe('216px');

    reportNearby([{ target: card, isIntersecting: false }]);

    expect(layer.querySelector('.christmas-snow-cap')).toBeNull();

    caps.destroy();
  });

  it('removes its layer when destroyed', () => {
    const host = document.createElement('div');
    document.body.append(host);

    const caps = mountAnchoredSnowCaps(host, true);
    caps.destroy();

    expect(host.querySelector('.christmas-snow-caps')).toBeNull();
  });
});
