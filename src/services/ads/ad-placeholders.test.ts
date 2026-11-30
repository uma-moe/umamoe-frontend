import { get } from 'svelte/store';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/services/runtime-config', () => ({
  runtimeConfig: { providersEnabled: true, adPlaceholders: false }
}));

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  delete window.__UMAMOE_AD_PLACEHOLDERS__;
  history.replaceState(null, '', '/database');
});

afterEach(() => {
  localStorage.clear();
  delete window.__UMAMOE_AD_PLACEHOLDERS__;
});

it('reads and persists the placeholder flag from query params, globals, and helper calls', async () => {
  const {
    AD_PLACEHOLDERS_STORAGE_KEY,
    adPlaceholdersEnabled,
    readAdPlaceholdersEnabled,
    setAdPlaceholdersEnabled,
    syncAdPlaceholders
  } = await import('./ad-placeholders');

  expect(readAdPlaceholdersEnabled()).toBe(false);
  expect(get(adPlaceholdersEnabled)).toBe(false);

  history.replaceState(null, '', '/database?ad_placeholders=1');
  expect(syncAdPlaceholders()).toBe(true);
  expect(get(adPlaceholdersEnabled)).toBe(true);
  expect(localStorage.getItem(AD_PLACEHOLDERS_STORAGE_KEY)).toBe('true');

  history.replaceState(null, '', '/circles');
  expect(syncAdPlaceholders()).toBe(true);

  setAdPlaceholdersEnabled(false);
  expect(get(adPlaceholdersEnabled)).toBe(false);
  expect(localStorage.getItem(AD_PLACEHOLDERS_STORAGE_KEY)).toBe('false');

  window.__UMAMOE_AD_PLACEHOLDERS__ = true;
  expect(syncAdPlaceholders()).toBe(true);
});
