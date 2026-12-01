import { writable } from 'svelte/store';
import { runtimeConfig } from '@/services/runtime-config';

export const AD_PLACEHOLDERS_STORAGE_KEY = 'umamoe-ad-placeholders-v1';
export const AD_RAIL_L_STORAGE_KEY = 'umamoe-ad-rail-l-v1';

const QUERY_KEYS = ['ad_placeholders', 'ads_placeholders', 'ads_preview', 'fuse_placeholders'];
const RAIL_L_QUERY_KEYS = ['ad', 'ad_rail', 'ad_rails'];
const TRUTHY_VALUES = new Set(['true', '1', 'on']);
const FALSY_VALUES = new Set(['false', '0', 'off']);

declare global {
  interface Window {
    __UMAMOE_AD_PLACEHOLDERS__?: boolean;
    setAdPlaceholders?: (enabled: boolean) => void;
  }
}

function parseFlag(value: string | null): boolean | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (TRUTHY_VALUES.has(normalized)) return true;
  if (FALSY_VALUES.has(normalized)) return false;
  return undefined;
}

export function readAdPlaceholdersEnabled(): boolean {
  const fallback = Boolean(runtimeConfig.adPlaceholders);
  if (typeof window === 'undefined') return fallback;

  try {
    const params = new URLSearchParams(location.search);
    for (const key of QUERY_KEYS) {
      const parsed = parseFlag(params.get(key));
      if (parsed !== undefined) {
        localStorage.setItem(AD_PLACEHOLDERS_STORAGE_KEY, String(parsed));
        return parsed;
      }
    }

    if (typeof window.__UMAMOE_AD_PLACEHOLDERS__ === 'boolean')
      return window.__UMAMOE_AD_PLACEHOLDERS__;

    const stored = parseFlag(localStorage.getItem(AD_PLACEHOLDERS_STORAGE_KEY));
    if (stored !== undefined) return stored;
  } catch {
    if (typeof window.__UMAMOE_AD_PLACEHOLDERS__ === 'boolean')
      return window.__UMAMOE_AD_PLACEHOLDERS__;
  }

  return fallback;
}

export function isAdPreviewRoute(): boolean {
  return typeof location !== 'undefined' && /^\/ui(?:-lab)?\/?$/.test(location.pathname);
}

export function readAdRailLEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(location.search);
    for (const key of RAIL_L_QUERY_KEYS) {
      const parsed = parseFlag(params.get(key));
      if (parsed !== undefined) {
        if (parsed) sessionStorage.setItem(AD_RAIL_L_STORAGE_KEY, 'true');
        else sessionStorage.removeItem(AD_RAIL_L_STORAGE_KEY);
        return parsed;
      }
    }

    return parseFlag(sessionStorage.getItem(AD_RAIL_L_STORAGE_KEY)) === true;
  } catch {
    return false;
  }
}

function syncDocumentAdClasses(placeholders: boolean): void {
  if (typeof document === 'undefined') return;
  if (placeholders || isAdPreviewRoute())
    document.documentElement.classList.remove('ads-collapsed');
  document.documentElement.classList.toggle('ads-rail-l', placeholders || readAdRailLEnabled());
}

const store = writable<boolean>(readAdPlaceholdersEnabled());

export const adPlaceholdersEnabled = {
  subscribe: store.subscribe
};

export function syncAdPlaceholders(): boolean {
  const enabled = readAdPlaceholdersEnabled();
  syncDocumentAdClasses(enabled);
  store.set(enabled);
  return enabled;
}

export function setAdPlaceholdersEnabled(enabled: boolean): void {
  if (typeof window !== 'undefined') {
    window.__UMAMOE_AD_PLACEHOLDERS__ = enabled;
    syncDocumentAdClasses(enabled);
    try {
      localStorage.setItem(AD_PLACEHOLDERS_STORAGE_KEY, String(enabled));
    } catch {
      // Storage can be blocked in private browsing or strict privacy modes.
    }
  }

  store.set(enabled);
}

if (typeof window !== 'undefined') window.setAdPlaceholders = setAdPlaceholdersEnabled;
