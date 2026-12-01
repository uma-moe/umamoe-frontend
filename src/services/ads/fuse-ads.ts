import { runtimeConfig } from '@/services/runtime-config';
import { readAdPlaceholdersEnabled } from './ad-placeholders';
import { fuseAllowed, fuseScriptUrl, insertFuseScript } from './fuse-bootstrap';
import { afterPagePaint, afterPageReady } from '@/routes/after-page-paint';

interface FuseTag {
  que?: Array<() => void>;
  loading?: boolean;
  initialised?: boolean;
  registerZone?: (elementId: string) => void;
  queueZone?: (elementId: string) => void;
  runAuction?: () => void;
  destroyZone?: (elementId: string) => void;
  pageInit?: (options?: { blockingFuseIds?: string[]; blockingTimeout?: number }) => void;
}

interface PrivacyRuntime extends Window {
  __tcfapi?: (command: string, version: number, callback: () => void) => void;
  __gpp?: (command: string) => void;
  __uspapi?: (command: string, version: number, callback: () => void) => void;
}

declare global {
  interface Window {
    fusetag?: FuseTag;
  }
}

// Keep Fuse behind initial paint and fast API calls, without letting Turnstile or slow requests deadlock ads.
const FUSE_STARTUP_WAIT_MS = 1500;

const pending = new Map<string, { element: HTMLElement; fuseId: string }>();
const registered = new Map<string, HTMLElement>();
let startTask: Promise<boolean> | undefined;
let loadFailed = false;
let pageInitTimer: number | undefined;
let initialized = false;

export function fuseEnabled(): boolean {
  return fuseAllowed(runtimeConfig.providersEnabled);
}

function isPreviewRoute(): boolean {
  return typeof location !== 'undefined' && /^\/ui(?:-lab)?\/?$/.test(location.pathname);
}

function setAdsCollapsed(collapsed: boolean): void {
  if (typeof document === 'undefined') return;
  const active = collapsed && !readAdPlaceholdersEnabled() && !isPreviewRoute();
  document.documentElement.classList.toggle('ads-collapsed', active);
}

function apiReady(): boolean {
  return (
    typeof window.fusetag?.registerZone === 'function' &&
    typeof window.fusetag?.pageInit === 'function'
  );
}

async function waitForAdStartup(): Promise<void> {
  await afterPagePaint();
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };

    const timer = window.setTimeout(finish, FUSE_STARTUP_WAIT_MS);
    void afterPageReady().then(finish, finish);
  });
}

export function loadFuse(): Promise<boolean> {
  if (!fuseEnabled()) {
    setAdsCollapsed(runtimeConfig.providersEnabled);
    return Promise.resolve(false);
  }
  if (apiReady()) {
    loadFailed = false;
    setAdsCollapsed(false);
    return Promise.resolve(true);
  }
  if (startTask) {
    if (loadFailed) setAdsCollapsed(true);
    return startTask;
  }
  startTask = waitForAdStartup()
    .then(() => {
      if (!fuseEnabled()) {
        startTask = undefined;
        setAdsCollapsed(runtimeConfig.providersEnabled);
        return false;
      }

      const script = insertFuseScript(fuseScriptUrl);
      return new Promise<boolean>((resolve) => {
        if (script.dataset.state === 'error') {
          loadFailed = true;
          setAdsCollapsed(true);
          resolve(false);
          return;
        }

        const finish = (loaded: boolean) => {
          window.clearTimeout(timeout);
          script.removeEventListener('load', onLoad);
          script.removeEventListener('error', failed);
          loadFailed = !loaded;
          setAdsCollapsed(!loaded);
          resolve(loaded);
        };

        // The provider queue can still register mounted zones after a slow CMP finishes.
        const ready = () => {
          if (apiReady()) {
            finish(true);
            scheduleZones();
          }
        };

        const onLoad = () => {
          if (apiReady()) {
            ready();
            return;
          }
          // Ad blockers can return a 200 OK noop surrogate instead of aborting the script request.
          if (window.fusetag?.loading === undefined && !window.fusetag?.initialised) finish(false);
        };

        const failed = () => finish(false);
        const timeout = window.setTimeout(() => finish(false), 15_000);
        window.fusetag?.que?.push(ready);
        script.addEventListener('load', onLoad, { once: true });
        script.addEventListener('error', failed, { once: true });
        if (script.dataset.state === 'loaded') onLoad();
        else ready();
      });
    })
    .catch(() => {
      // Provider loading is optional; a later registration can retry without blocking the page.
      startTask = undefined;
      return false;
    });

  return startTask;
}

function scheduleZones(): void {
  if (!fuseEnabled()) return;
  if (pageInitTimer !== undefined) window.clearTimeout(pageInitTimer);
  pageInitTimer = window.setTimeout(() => {
    pageInitTimer = undefined;
    const tag = window.fusetag;
    if (
      !fuseEnabled() ||
      typeof tag?.pageInit !== 'function' ||
      typeof tag.registerZone !== 'function'
    )
      return;
    const used = new Set<string>();
    const zones = [...pending].filter(([, { element, fuseId }]) => {
      if (!element.isConnected || used.has(fuseId)) return false;
      used.add(fuseId);
      return true;
    });

    const freshZones = zones.filter(
      ([elementId, { element }]) => registered.get(elementId) !== element
    );

    for (const [, { element, fuseId }] of freshZones) {
      element.dataset.fuse = fuseId;
    }

    // pageInit destroys provider-owned widgets, including the persistent footer.
    // Route slots have their own register/destroy lifecycle; initialize Fuse once per document.
    if (!initialized) {
      tag.pageInit(used.size ? { blockingFuseIds: [...used], blockingTimeout: 2000 } : undefined);
      initialized = true;
    }

    const queueZone = typeof tag.queueZone === 'function' ? tag.queueZone.bind(tag) : undefined;
    const runAuction = typeof tag.runAuction === 'function' ? tag.runAuction.bind(tag) : undefined;
    const registerZone = tag.registerZone.bind(tag);

    for (const [elementId, { element }] of freshZones) {
      if (queueZone && runAuction) queueZone(elementId);
      else registerZone(elementId);
      registered.set(elementId, element);
    }

    if (queueZone && runAuction && freshZones.length) runAuction();
  }, 30);
}

export function syncFusePage(): void {
  void loadFuse().then((ready) => {
    if (ready) scheduleZones();
  });
}

export function registerFuseZone(elementId: string, fuseId: string): () => void {
  if (!fuseEnabled() || !elementId || !fuseId) return () => undefined;
  const element = document.getElementById(elementId);
  if (!element) return () => undefined;
  pending.set(elementId, { element, fuseId });
  syncFusePage();
  return () => {
    if (pending.get(elementId)?.element !== element) return;
    pending.delete(elementId);
    if (registered.get(elementId) === element) {
      window.fusetag?.destroyZone?.(elementId);
      registered.delete(elementId);
      delete element.dataset.fuse;
    }

    if (pending.size) scheduleZones();
  };
}

export function openFusePrivacyControls(): boolean {
  if (typeof window === 'undefined') return false;
  const runtime = window as PrivacyRuntime;
  if (runtime.__tcfapi) {
    runtime.__tcfapi('displayConsentUi', 2, () => undefined);
    return true;
  }

  if (runtime.__gpp) {
    runtime.__gpp('showConsentManager');
    return true;
  }

  if (runtime.__uspapi) {
    runtime.__uspapi('showConsentUi', 1, () => undefined);
    return true;
  }

  return false;
}
