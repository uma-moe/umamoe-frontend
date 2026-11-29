import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const routerPreload = vi.fn(async () => {});
const preloadRouteOnHover = vi.fn();

vi.mock('./router', () => ({
  router: { preload: routerPreload }
}));

vi.mock('./route-preload', () => ({
  preloadRouteOnHover
}));

function pointer(type: string, pointerType: string, relatedTarget?: EventTarget): Event {
  const event = new MouseEvent(type, { bubbles: true, relatedTarget: relatedTarget ?? null });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  return event;
}

function addLink(href: string, attributes: Record<string, string> = {}): HTMLAnchorElement {
  const link = document.createElement('a');
  link.href = href;
  for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
  link.append(document.createElement('span'));
  document.body.append(link);
  return link;
}

describe('link preloading', () => {
  beforeAll(async () => {
    const { installLinkPreload } = await import('./link-preload');
    installLinkPreload();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('preloads the page and its data with the query after the pointer rests on a link', async () => {
    const link = addLink('/circles/77?year=2026&month=8');

    link.firstElementChild?.dispatchEvent(pointer('pointerover', 'mouse'));
    await vi.advanceTimersByTimeAsync(65);

    expect(routerPreload).toHaveBeenCalledWith('/circles/77');
    expect(preloadRouteOnHover).toHaveBeenCalledWith({
      pathname: '/circles/77',
      search: 'year=2026&month=8'
    });
  });

  it('does not preload a link the pointer only crosses', async () => {
    const link = addLink('/rankings');

    link.dispatchEvent(pointer('pointerover', 'mouse'));
    await vi.advanceTimersByTimeAsync(40);
    link.dispatchEvent(pointer('pointerout', 'mouse', document.body));
    await vi.advanceTimersByTimeAsync(100);

    expect(routerPreload).not.toHaveBeenCalled();
    expect(preloadRouteOnHover).not.toHaveBeenCalled();
  });

  it('keeps the hover when the pointer moves onto the link text', async () => {
    const link = addLink('/activity/42');
    const text = link.firstElementChild!;

    link.dispatchEvent(pointer('pointerover', 'mouse'));
    link.dispatchEvent(pointer('pointerout', 'mouse', text));
    text.dispatchEvent(pointer('pointerover', 'mouse'));
    await vi.advanceTimersByTimeAsync(65);

    expect(routerPreload).toHaveBeenCalledOnce();
  });

  it('preloads on focus and press at once, and only once while the link is warm', () => {
    const link = addLink('/database?query=x');

    link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    link.dispatchEvent(pointer('pointerdown', 'touch'));

    expect(routerPreload).toHaveBeenCalledOnce();
    expect(preloadRouteOnHover).toHaveBeenCalledWith({ pathname: '/database', search: 'query=x' });
  });

  it('waits for a press on touch screens instead of preloading on hover', async () => {
    const link = addLink('/timeline');

    link.dispatchEvent(pointer('pointerover', 'touch'));
    await vi.advanceTimersByTimeAsync(100);

    expect(routerPreload).not.toHaveBeenCalled();
  });

  it('skips links that leave the app or open elsewhere', () => {
    const links = [
      addLink('https://example.com/circles'),
      addLink('/tools', { target: '_blank' }),
      addLink('/export.csv', { download: '' }),
      addLink(location.pathname + location.search)
    ];

    for (const link of links) link.dispatchEvent(pointer('pointerdown', 'mouse'));

    expect(routerPreload).not.toHaveBeenCalled();
    expect(preloadRouteOnHover).not.toHaveBeenCalled();
  });
});
