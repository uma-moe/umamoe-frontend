import { get, writable } from 'svelte/store';
import { runtimeConfig } from '@/services/runtime-config';

const CHRISTMAS_KEY = 'christmas-theme';

function preferredChristmasTheme(): boolean {
  const fallback = Boolean(runtimeConfig.christmasTheme);
  if (typeof window === 'undefined') return fallback;

  try {
    const saved = localStorage.getItem(CHRISTMAS_KEY);
    if (saved === 'true' || saved === 'false') return saved === 'true';
  } catch {
    /* Storage can be blocked; fall back to the environment setting. */
  }

  return fallback;
}

function applyChristmas(enabled: boolean): void {
  christmasTheme.set(enabled);
  if (typeof document === 'undefined') return;
  if (enabled) document.documentElement.dataset.christmas = 'on';
  else delete document.documentElement.dataset.christmas;
}

export const christmasTheme = writable(false);

export function initializeChristmasTheme(): void {
  applyChristmas(preferredChristmasTheme());
}

export function setChristmasTheme(enabled: boolean): void {
  applyChristmas(enabled);
  try {
    localStorage.setItem(CHRISTMAS_KEY, String(enabled));
  } catch {
    /* Toggling still works when browser storage is unavailable. */
  }
}

export function toggleChristmasTheme(): void {
  setChristmasTheme(!get(christmasTheme));
}
