export interface ChristmasBurstDetail {
  x: number;
  y: number;
  count?: number;
}

const BURST_EVENT = 'uma:christmas-burst';
const BLIZZARD_EVENT = 'uma:christmas-blizzard';

export const HOLIDAY_CHEERS = [
  'Happy Holidays, Trainer!',
  'May your sparks shine gold!',
  'Cozy winter training ahead!',
  'Let it snow on the turf!',
  'Wishing you SSR luck!',
  'Hot cocoa between runs!'
] as const;

export function triggerChristmasBurst(detail: ChristmasBurstDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ChristmasBurstDetail>(BURST_EVENT, { detail }));
}

export function triggerBurstFromElement(element: Element | null, count = 18): void {
  if (!element) return;
  const rect = element.getBoundingClientRect();
  triggerChristmasBurst({
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    count
  });
}

export function onChristmasBurst(listener: (detail: ChristmasBurstDetail) => void): () => void {
  const handler = (event: Event) => {
    const custom = event as CustomEvent<ChristmasBurstDetail>;
    if (custom.detail) listener(custom.detail);
  };

  window.addEventListener(BURST_EVENT, handler);
  return () => window.removeEventListener(BURST_EVENT, handler);
}

export function triggerBlizzard(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(BLIZZARD_EVENT));
}

export function onBlizzard(listener: () => void): () => void {
  window.addEventListener(BLIZZARD_EVENT, listener);
  return () => window.removeEventListener(BLIZZARD_EVENT, listener);
}
