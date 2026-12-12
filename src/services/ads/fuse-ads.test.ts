import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fuseAllowed, insertFuseScript, fuseScriptUrl } from './fuse-bootstrap';

vi.mock('@/services/runtime-config', () => ({ runtimeConfig: { providersEnabled: true } }));
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  history.replaceState(null, '', '/database');
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.classList.remove('ads-collapsed');
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  delete window.fusetag;
  delete window.__UMAMOE_AD_PLACEHOLDERS__;
});

function zone(id: string) {
  const element = document.createElement('div');
  element.id = id;
  document.body.append(element);
  return element;
}

it('loads one provider script while honoring provider mode and stored opt-outs', () => {
  expect(fuseAllowed(false)).toBe(false);
  localStorage.setItem('cookie-consent', JSON.stringify({ advertising: false }));
  expect(fuseAllowed(true)).toBe(false);
  localStorage.clear();
  history.replaceState(null, '', '/database?ads_enabled=off');
  expect(fuseAllowed(true)).toBe(false);
  history.replaceState(null, '', '/database');
  expect(fuseAllowed(true)).toBe(false);
  localStorage.setItem('umamoe-fuse-enabled-v1', '0');
  expect(fuseAllowed(true)).toBe(false);
  localStorage.clear();
  expect(fuseAllowed(true)).toBe(true);
  const script = insertFuseScript(fuseScriptUrl);
  expect(insertFuseScript(fuseScriptUrl)).toBe(script);
  expect(document.querySelectorAll('#publift-fuse-js')).toHaveLength(1);
  expect(document.head.firstElementChild).toBe(script);
  expect(script.async).toBe(true);
  history.replaceState(null, '', '/database?ad_placeholders=1');
  expect(fuseAllowed(true)).toBe(false);
  localStorage.clear();
  history.replaceState(null, '', '/ui');
  expect(fuseAllowed(true)).toBe(false);
});

it('does not repeatedly retry blocked ad scripts', async () => {
  const { loadFuse } = await import('./fuse-ads');
  const task = loadFuse();
  await vi.advanceTimersByTimeAsync(50);
  const script = document.getElementById('publift-fuse-js')!;
  script.dispatchEvent(new Event('error'));
  expect(await task).toBe(false);
  expect(await loadFuse()).toBe(false);
  expect(document.querySelectorAll('#publift-fuse-js')).toHaveLength(1);
});

it('waits for a slow provider to drain its ready queue', async () => {
  const { loadFuse } = await import('./fuse-ads');
  const task = loadFuse();
  expect(loadFuse()).toBe(task);
  await vi.advanceTimersByTimeAsync(5000);
  Object.assign(window.fusetag!, { pageInit: vi.fn(), registerZone: vi.fn() });
  window.fusetag!.que!.forEach((ready) => ready());
  expect(await task).toBe(true);
});

it('settles stalled loads without retrying and registers mounted zones if the provider recovers late', async () => {
  const { loadFuse, registerFuseZone } = await import('./fuse-ads');
  zone('late-zone');
  registerFuseZone('late-zone', 'late-slot');
  const task = loadFuse();
  await vi.advanceTimersByTimeAsync(15_050);
  expect(await task).toBe(false);
  expect(await loadFuse()).toBe(false);
  expect(document.querySelectorAll('#publift-fuse-js')).toHaveLength(1);
  const registerZone = vi.fn();
  const pageInit = vi.fn();
  Object.assign(window.fusetag!, { pageInit, registerZone });
  window.fusetag!.que!.forEach((ready) => ready());
  await vi.advanceTimersByTimeAsync(160);
  expect(registerZone).toHaveBeenCalledExactlyOnceWith('late-zone');
  expect(pageInit).toHaveBeenCalledOnce();
  expect(await loadFuse()).toBe(true);
});

it('recognizes an existing script error without restarting the provider', async () => {
  const script = insertFuseScript(fuseScriptUrl);
  script.dispatchEvent(new Event('error'));
  const { loadFuse } = await import('./fuse-ads');
  const task = loadFuse();
  await vi.advanceTimersByTimeAsync(50);
  expect(await task).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps ads behind critical page requests and paint, and rechecks consent before loading', async () => {
  const { withPageRequest } = await import('@/services/http/page-request');
  let release!: () => void;
  const data = withPageRequest(() => new Promise<void>((resolve) => (release = resolve)));
  const { loadFuse } = await import('./fuse-ads');
  const task = loadFuse();
  expect(loadFuse()).toBe(task);
  await vi.advanceTimersByTimeAsync(1000);
  expect(document.getElementById('publift-fuse-js')).toBeNull();
  localStorage.setItem('cookie-consent', JSON.stringify({ advertising: false }));
  release();
  await data;
  await vi.advanceTimersByTimeAsync(50);
  expect(await task).toBe(false);
  expect(document.getElementById('publift-fuse-js')).toBeNull();
  localStorage.removeItem('cookie-consent');
  const resumed = loadFuse();
  await vi.advanceTimersByTimeAsync(50);
  document.getElementById('publift-fuse-js')!.dispatchEvent(new Event('error'));
  expect(await resumed).toBe(false);
});

it('initializes once per document, destroys removed route slots, and preserves provider widgets on navigation and resize', async () => {
  const calls: string[] = [];
  window.fusetag = {
    pageInit: () => calls.push('page'),
    registerZone: (id) => calls.push(`register:${id}`),
    destroyZone: (id) => calls.push(`destroy:${id}`)
  };

  const { registerFuseZone, syncFusePage } = await import('./fuse-ads');
  zone('inline-1');
  zone('inline-2');
  const removeFirst = registerFuseZone('inline-1', 'slot-1');
  const removeSecond = registerFuseZone('inline-2', 'slot-2');
  await vi.advanceTimersByTimeAsync(160);
  expect(calls).toEqual(['page', 'register:inline-1', 'register:inline-2']);
  removeFirst();
  removeSecond();
  const removeResized = registerFuseZone('inline-1', 'slot-1');
  await vi.advanceTimersByTimeAsync(160);
  expect(calls.filter((call) => call === 'page')).toHaveLength(1);
  expect(calls).toContain('destroy:inline-1');
  expect(calls).toContain('destroy:inline-2');
  removeResized();
  document.body.innerHTML = '';
  history.replaceState(null, '', '/circles');
  syncFusePage();
  zone('club-1');
  registerFuseZone('club-1', 'slot-1');
  await vi.advanceTimersByTimeAsync(160);
  expect(calls.at(-1)).toBe('register:club-1');
  expect(calls.filter((call) => call === 'page')).toHaveLength(1);
});

it.each(['pageInit', 'registerZone'] as const)(
  'rechecks %s after the provider changes while registration is scheduled',
  async (method) => {
    const pageInit = vi.fn();
    const registerZone = vi.fn();
    window.fusetag = { pageInit, registerZone };

    const { registerFuseZone, syncFusePage } = await import('./fuse-ads');
    zone('changing-provider');
    registerFuseZone('changing-provider', 'changing-slot');
    await Promise.resolve();

    Object.assign(window.fusetag, { [method]: 'initializing' });
    await vi.advanceTimersByTimeAsync(160);
    expect(pageInit).not.toHaveBeenCalled();
    expect(registerZone).not.toHaveBeenCalled();

    Object.assign(window.fusetag, { pageInit, registerZone });
    syncFusePage();
    await vi.advanceTimersByTimeAsync(160);
    expect(pageInit).toHaveBeenCalledOnce();
    expect(registerZone).toHaveBeenCalledExactlyOnceWith('changing-provider');
  }
);

it('prevents two active zones sharing a publisher slot and skips unmounted pending zones', async () => {
  const registerZone = vi.fn();
  window.fusetag = { pageInit: vi.fn(), registerZone, destroyZone: vi.fn() };

  const { registerFuseZone } = await import('./fuse-ads');
  zone('first');
  zone('duplicate');
  zone('unmounted');
  const removeFirst = registerFuseZone('first', 'one-slot');
  registerFuseZone('duplicate', 'one-slot');
  registerFuseZone('unmounted', 'other-slot')();
  await vi.advanceTimersByTimeAsync(160);
  expect(registerZone.mock.calls).toEqual([['first']]);
  expect(document.getElementById('duplicate')!.dataset.fuse).toBeUndefined();
  removeFirst();
  await vi.advanceTimersByTimeAsync(160);
  expect(document.getElementById('first')!.dataset.fuse).toBeUndefined();
  expect(registerZone.mock.calls).toEqual([['first'], ['duplicate']]);
});

it('starts Fuse after the startup wait cap when a page request stalls on verification', async () => {
  const { withPageRequest } = await import('@/services/http/page-request');
  let release!: () => void;
  const stalled = withPageRequest(() => new Promise<void>((resolve) => (release = resolve)));
  const { loadFuse } = await import('./fuse-ads');

  const task = loadFuse();
  await vi.advanceTimersByTimeAsync(1000);
  expect(document.getElementById('publift-fuse-js')).toBeNull();

  await vi.advanceTimersByTimeAsync(600);
  const script = document.getElementById('publift-fuse-js');
  expect(script).not.toBeNull();

  Object.assign(window.fusetag!, { pageInit: vi.fn(), registerZone: vi.fn() });
  window.fusetag!.que!.forEach((ready) => ready());
  expect(await task).toBe(true);

  release();
  await stalled;
});

it('calls pageInit with blockingFuseIds before setting data-fuse so pageInit does not double-register fresh slots', async () => {
  const calls: string[] = [];
  let fuseIdsAtPageInit: string[] = [];
  let blockingIds: string[] = [];
  window.fusetag = {
    pageInit: (options) => {
      fuseIdsAtPageInit = [...document.querySelectorAll<HTMLElement>('[data-fuse]')].map(
        (el) => el.dataset.fuse ?? ''
      );
      blockingIds = options?.blockingFuseIds ?? [];
      calls.push('page');
    },
    registerZone: (id) => calls.push(`register:${id}`),
    queueZone: (id) => calls.push(`queue:${id}`),
    runAuction: () => calls.push('auction'),
    destroyZone: (id) => calls.push(`destroy:${id}`)
  };

  const { registerFuseZone } = await import('./fuse-ads');
  zone('slot-a');
  zone('slot-b');
  registerFuseZone('slot-a', 'database_header');
  registerFuseZone('slot-b', 'database_incontent_1');
  await vi.advanceTimersByTimeAsync(160);

  expect(fuseIdsAtPageInit).toEqual([]);
  expect(blockingIds).toEqual(['database_header', 'database_incontent_1']);
  expect(document.getElementById('slot-a')!.dataset.fuse).toBe('database_header');
  expect(document.getElementById('slot-b')!.dataset.fuse).toBe('database_incontent_1');
  expect(calls).toEqual(['page', 'queue:slot-a', 'queue:slot-b', 'auction']);
});

it('skips dead ad requests for transient slots unmounted during the stability debounce window', async () => {
  const registerZone = vi.fn();
  const destroyZone = vi.fn();
  window.fusetag = { pageInit: vi.fn(), registerZone, destroyZone };

  const { registerFuseZone } = await import('./fuse-ads');
  zone('transient-slot');
  const remove = registerFuseZone('transient-slot', 'home_header');
  await vi.advanceTimersByTimeAsync(25);
  remove();
  await vi.advanceTimersByTimeAsync(200);

  expect(registerZone).not.toHaveBeenCalled();
  expect(destroyZone).not.toHaveBeenCalled();
});

it('batches multiple fresh slots through registerAll when queueZone is absent and flushes synchronously on fusetag.que', async () => {
  const calls: string[] = [];
  const { loadFuse, registerFuseZone } = await import('./fuse-ads');
  zone('slot-header');
  zone('slot-inline');
  registerFuseZone('slot-header', 'database_header');
  registerFuseZone('slot-inline', 'database_incontent_1');
  const task = loadFuse();

  // Preconnect links are inserted immediately once ads are allowed, before fuse.js loads.
  expect(
    document.head.querySelector('link[rel="preconnect"][href="https://cdn.fuseplatform.net"]')
  ).not.toBeNull();

  await vi.advanceTimersByTimeAsync(50);
  Object.assign(window.fusetag!, {
    pageInit: (options?: { blockingFuseIds?: string[] }) =>
      calls.push(`page:${(options?.blockingFuseIds ?? []).join(',')}`),
    registerAll: () => calls.push('registerAll'),
    registerZone: (id: string) => calls.push(`register:${id}`),
    destroyZone: (id: string) => calls.push(`destroy:${id}`)
  });

  // Draining fusetag.que flushes mounted zones synchronously before Fuse runs its first auction.
  window.fusetag!.que!.forEach((ready) => ready());
  expect(await task).toBe(true);
  expect(calls).toEqual(['page:database_header,database_incontent_1', 'registerAll']);
  expect(document.getElementById('slot-header')!.dataset.fuse).toBe('database_header');
  expect(document.getElementById('slot-inline')!.dataset.fuse).toBe('database_incontent_1');

  // A single later slot still uses registerZone directly.
  zone('slot-rail');
  registerFuseZone('slot-rail', 'database_sticky_vrec_rhs');
  await vi.advanceTimersByTimeAsync(60);
  expect(calls.at(-1)).toBe('register:slot-rail');
});

it('collapses ad slots when Fuse is blocked, stubbed by a noop surrogate, or opted out, and recovers cleanly', async () => {
  const { loadFuse } = await import('./fuse-ads');
  const { setAdPlaceholdersEnabled, syncAdPlaceholders } = await import('./ad-placeholders');

  const blocked = loadFuse();
  await vi.advanceTimersByTimeAsync(50);
  expect(document.documentElement.classList.contains('ads-collapsed')).toBe(false);
  document.getElementById('publift-fuse-js')!.dispatchEvent(new Event('error'));
  expect(await blocked).toBe(false);
  expect(document.documentElement.classList.contains('ads-collapsed')).toBe(true);

  setAdPlaceholdersEnabled(true);
  expect(document.documentElement.classList.contains('ads-collapsed')).toBe(false);
  setAdPlaceholdersEnabled(false);
  expect(await loadFuse()).toBe(false);
  expect(document.documentElement.classList.contains('ads-collapsed')).toBe(true);

  history.replaceState(null, '', '/ui');
  syncAdPlaceholders();
  expect(document.documentElement.classList.contains('ads-collapsed')).toBe(false);
});

it('collapses immediately when an adblocker serves a 200 OK noop script and clears on late recovery', async () => {
  const { loadFuse } = await import('./fuse-ads');
  const task = loadFuse();
  await vi.advanceTimersByTimeAsync(50);
  document.getElementById('publift-fuse-js')!.dispatchEvent(new Event('load'));
  expect(await task).toBe(false);
  expect(document.documentElement.classList.contains('ads-collapsed')).toBe(true);

  Object.assign(window.fusetag!, { pageInit: vi.fn(), registerZone: vi.fn() });
  window.fusetag!.que!.forEach((ready) => ready());
  expect(document.documentElement.classList.contains('ads-collapsed')).toBe(false);
});

it('collapses ad slots on advertising opt-out without collapsing placeholder preview mode', async () => {
  localStorage.setItem('cookie-consent', JSON.stringify({ advertising: false }));
  const { loadFuse } = await import('./fuse-ads');
  expect(await loadFuse()).toBe(false);
  expect(document.documentElement.classList.contains('ads-collapsed')).toBe(true);

  localStorage.clear();
  document.documentElement.classList.remove('ads-collapsed');
  history.replaceState(null, '', '/database?ad_placeholders=1');
  expect(await loadFuse()).toBe(false);
  expect(document.documentElement.classList.contains('ads-collapsed')).toBe(false);
});

it('disables Fuse ads on /companion routes while allowing other routes', () => {
  history.replaceState(null, '', '/companion');
  expect(fuseAllowed(true)).toBe(false);
  history.replaceState(null, '', '/companion/career');
  expect(fuseAllowed(true)).toBe(false);
  history.replaceState(null, '', '/database');
  expect(fuseAllowed(true)).toBe(true);
});

it('destroys the outgoing zone when an overlapping route handoff reuses the same element id', async () => {
  const { registerFuseZone } = await import('./fuse-ads');
  const calls: string[] = [];
  window.fusetag = {
    pageInit: () => calls.push('pageInit'),
    registerZone: (id) => calls.push(`register:${id}`),
    destroyZone: (id) => calls.push(`destroy:${id}`)
  };

  const first = zone('slot-shared-rail');
  const unregisterFirst = registerFuseZone('slot-shared-rail', 'tools_sticky_vrec_rhs');
  await vi.advanceTimersByTimeAsync(60);
  expect(calls).toEqual(['pageInit', 'register:slot-shared-rail']);

  // Simulate an incoming route mounting the same element id before the outgoing cleanup runs.
  first.remove();
  const second = zone('slot-shared-rail');
  const unregisterSecond = registerFuseZone('slot-shared-rail', 'tools_sticky_vrec_rhs');
  unregisterFirst();
  await vi.advanceTimersByTimeAsync(60);

  expect(calls).toEqual([
    'pageInit',
    'register:slot-shared-rail',
    'destroy:slot-shared-rail',
    'register:slot-shared-rail'
  ]);
  expect(first.dataset.fuse).toBeUndefined();
  expect(second.dataset.fuse).toBe('tools_sticky_vrec_rhs');

  unregisterSecond();
  expect(calls.at(-1)).toBe('destroy:slot-shared-rail');
});
