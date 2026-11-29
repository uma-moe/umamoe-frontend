import { afterEach, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { runtimeConfig } from '@/services/runtime-config';
import {
  christmasTheme,
  initializeChristmasTheme,
  setChristmasTheme,
  toggleChristmasTheme
} from './christmas';

const originalFlag = runtimeConfig.christmasTheme;

afterEach(() => {
  runtimeConfig.christmasTheme = originalFlag;
  vi.restoreAllMocks();
  localStorage.clear();
  delete document.documentElement.dataset.christmas;
});

it('uses the environment default when no user preference is saved', () => {
  runtimeConfig.christmasTheme = true;

  initializeChristmasTheme();

  expect(get(christmasTheme)).toBe(true);
  expect(document.documentElement.dataset.christmas).toBe('on');
});

it('honors saved user preferences over the environment default', () => {
  runtimeConfig.christmasTheme = true;
  localStorage.setItem('christmas-theme', 'false');

  initializeChristmasTheme();

  expect(get(christmasTheme)).toBe(false);
  expect(document.documentElement.dataset.christmas).toBeUndefined();

  runtimeConfig.christmasTheme = false;
  localStorage.setItem('christmas-theme', 'true');

  initializeChristmasTheme();

  expect(get(christmasTheme)).toBe(true);
  expect(document.documentElement.dataset.christmas).toBe('on');
});

it('ignores invalid stored values and persists toggles', () => {
  runtimeConfig.christmasTheme = true;
  localStorage.setItem('christmas-theme', 'maybe');

  initializeChristmasTheme();
  expect(get(christmasTheme)).toBe(true);

  toggleChristmasTheme();
  expect(get(christmasTheme)).toBe(false);
  expect(localStorage.getItem('christmas-theme')).toBe('false');
  expect(document.documentElement.dataset.christmas).toBeUndefined();

  setChristmasTheme(true);
  expect(get(christmasTheme)).toBe(true);
  expect(localStorage.getItem('christmas-theme')).toBe('true');
  expect(document.documentElement.dataset.christmas).toBe('on');
});

it('keeps initialization and toggling usable when browser storage fails', () => {
  runtimeConfig.christmasTheme = true;
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('Blocked', 'SecurityError');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });

  expect(() => initializeChristmasTheme()).not.toThrow();
  expect(get(christmasTheme)).toBe(true);

  expect(() => toggleChristmasTheme()).not.toThrow();
  expect(get(christmasTheme)).toBe(false);
  expect(document.documentElement.dataset.christmas).toBeUndefined();
});
