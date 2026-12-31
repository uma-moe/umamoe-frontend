import { isUmapyonWebview } from '@/services/umapyon/umapyon-webview';
import { readAdPlaceholdersEnabled } from './ad-placeholders';

export const fuseScriptUrl = 'https://cdn.fuseplatform.net/publift/tags/2/4302/fuse.js';

const FUSE_PRECONNECT_ORIGINS = [
  'https://cdn.fuseplatform.net',
  'https://securepubads.g.doubleclick.net'
] as const;

export function preconnectFuse(): void {
  if (typeof document === 'undefined' || !document.head) return;
  for (const href of FUSE_PRECONNECT_ORIGINS) {
    if (document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'preconnect';
    link.href = href;
    link.crossOrigin = 'anonymous';
    document.head.append(link);
  }
}

// Fuse also loads the consent UI, so blocking it keeps both out of the Umapyon webview.
export function fuseAllowed(providersEnabled: boolean): boolean {
  if (
    !providersEnabled ||
    typeof window === 'undefined' ||
    isUmapyonWebview() ||
    /^\/(?:ui(?:-lab)?|companion)(?:\/|$)/.test(location.pathname) ||
    readAdPlaceholdersEnabled()
  )
    return false;
  try {
    const params = new URLSearchParams(location.search);
    for (const key of ['fuse', 'fuse_enabled', 'ads_enabled']) {
      const value = params.get(key)?.toLowerCase();
      if (value && ['true', '1', 'on', 'false', '0', 'off'].includes(value))
        localStorage.setItem('umamoe-fuse-enabled-v1', String(['true', '1', 'on'].includes(value)));
    }

    return (
      !['false', '0'].includes(localStorage.getItem('umamoe-fuse-enabled-v1') ?? '') &&
      JSON.parse(localStorage.getItem('cookie-consent') ?? 'null')?.advertising !== false
    );
  } catch {
    return true;
  }
}

export function insertFuseScript(url: string): HTMLScriptElement {
  const existing = document.getElementById('publift-fuse-js') as HTMLScriptElement | null;
  if (existing) return existing;
  window.fusetag ??= { que: [] };

  const script = document.createElement('script');
  script.id = 'publift-fuse-js';
  script.async = true;
  script.src = url;
  script.dataset.state = 'loading';
  script.addEventListener(
    'load',
    () => {
      script.dataset.state = 'loaded';
    },
    { once: true }
  );

  script.addEventListener(
    'error',
    () => {
      script.dataset.state = 'error';
    },
    { once: true }
  );

  document.head.prepend(script);
  return script;
}
