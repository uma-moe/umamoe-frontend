import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAuthToken } from '@/services/auth/auth-token';
import { loopSkillRepository } from './loop-skill-cloud';
import { LoopSkillTiers } from './loop-skill-tiers.svelte';

vi.mock('@/services/auth/auth-token', () => ({ getAuthToken: vi.fn(() => undefined) }));
vi.mock('./loop-skill-cloud', () => ({
  loopSkillRepository: { load: vi.fn(), save: vi.fn() }
}));

const token = vi.mocked(getAuthToken);
const cloud = vi.mocked(loopSkillRepository);
const STORAGE_KEY = 'umamoe-loop-skill-tiers-v1';

/** This environment does not hand out a working localStorage, so the suite supplies one. */
function installStorage(): void {
  const entries = new Map<string, string>();
  const shim: Storage = {
    get length() {
      return entries.size;
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => void entries.delete(key),
    setItem: (key, value) => void entries.set(key, value)
  };
  Object.defineProperty(window, 'localStorage', { value: shim, configurable: true });
}

function signedIn(): void {
  token.mockReturnValue('jwt');
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  installStorage();
  window.localStorage.clear();
  token.mockReturnValue(undefined);
});

describe('skill tiers while signed out', () => {
  it('keeps edits on the device and never calls the API', async () => {
    const tiers = new LoopSkillTiers();
    tiers.set('Uma Stan', 'T1');

    expect(tiers.overrides).toEqual({ 'uma stan': 'T1' });
    expect(tiers.status).toBe('local');
    expect(cloud.save).not.toHaveBeenCalled();

    const reopened = new LoopSkillTiers();
    expect(reopened.overrides).toEqual({ 'uma stan': 'T1' });
  });

  it('clears a rating back to the shipped suggestion', () => {
    const tiers = new LoopSkillTiers();
    tiers.set('Uma Stan', 'T1');
    tiers.set('Uma Stan', undefined);
    expect(tiers.overrides).toEqual({});
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}').overrides).toEqual({});
  });
});

describe('skill tiers while signed in', () => {
  it('adopts the account copy on load', async () => {
    signedIn();
    cloud.load.mockResolvedValue({
      revision: 4,
      overrides: { 'uma stan': 'T0' },
      updatedAt: '2026-11-01T00:00:00Z'
    });

    const tiers = new LoopSkillTiers();
    await tiers.load();

    expect(tiers.overrides).toEqual({ 'uma stan': 'T0' });
    expect(tiers.revision).toBe(4);
    expect(tiers.status).toBe('synced');
  });

  it('pushes this device’s unsaved edits instead of taking the account copy', async () => {
    signedIn();
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ overrides: { 'uma stan': 'T2' }, revision: 1, dirty: true })
    );
    cloud.load.mockResolvedValue({ revision: 3, overrides: { 'uma stan': 'T0' }, updatedAt: null });
    cloud.save.mockResolvedValue({
      state: { revision: 4, overrides: { 'uma stan': 'T2' }, updatedAt: null },
      conflict: false
    });

    const tiers = new LoopSkillTiers();
    await tiers.load();
    await vi.advanceTimersByTimeAsync(1000);

    expect(cloud.save).toHaveBeenCalledWith(3, { 'uma stan': 'T2' });
    expect(tiers.overrides).toEqual({ 'uma stan': 'T2' });
    expect(tiers.revision).toBe(4);
    expect(tiers.status).toBe('synced');
  });

  it('debounces edits into one save', async () => {
    signedIn();
    cloud.load.mockResolvedValue({ revision: 2, overrides: {}, updatedAt: null });
    cloud.save.mockResolvedValue({
      state: { revision: 3, overrides: {}, updatedAt: null },
      conflict: false
    });

    const tiers = new LoopSkillTiers();
    await tiers.load();
    tiers.set('Uma Stan', 'T0');
    tiers.set('Nimble Navigator', 'T0');
    tiers.set('Restraint', 'ignore');
    await vi.advanceTimersByTimeAsync(1000);

    expect(cloud.save).toHaveBeenCalledTimes(1);
    expect(cloud.save).toHaveBeenCalledWith(2, {
      'uma stan': 'T0',
      'nimble navigator': 'T0',
      restraint: 'ignore'
    });
  });

  it('re-sends once when the server already moved on', async () => {
    signedIn();
    cloud.load.mockResolvedValue({ revision: 5, overrides: {}, updatedAt: null });
    cloud.save
      .mockResolvedValueOnce({
        state: { revision: 5, overrides: { 'uma stan': 'T0' }, updatedAt: null },
        conflict: true
      })
      .mockResolvedValueOnce({
        state: { revision: 6, overrides: { 'uma stan': 'T1' }, updatedAt: null },
        conflict: false
      });

    const tiers = new LoopSkillTiers();
    await tiers.load();
    tiers.set('Uma Stan', 'T1');
    await vi.advanceTimersByTimeAsync(1000);

    expect(cloud.save).toHaveBeenCalledTimes(2);
    expect(cloud.save).toHaveBeenLastCalledWith(5, { 'uma stan': 'T1' });
    expect(tiers.revision).toBe(6);
    expect(tiers.status).toBe('synced');
  });

  it('keeps edits when the network gives up', async () => {
    signedIn();
    cloud.load.mockResolvedValue({ revision: 1, overrides: {}, updatedAt: null });
    cloud.save.mockRejectedValue(new Error('offline'));

    const tiers = new LoopSkillTiers();
    await tiers.load();
    tiers.set('Uma Stan', 'T0');
    await vi.advanceTimersByTimeAsync(1000);

    expect(tiers.status).toBe('error');
    expect(tiers.overrides).toEqual({ 'uma stan': 'T0' });
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}').dirty).toBe(true);
  });

  it('stays usable when the account copy cannot be read', async () => {
    signedIn();
    cloud.load.mockRejectedValue(new Error('nope'));

    const tiers = new LoopSkillTiers();
    await tiers.load();

    expect(tiers.status).toBe('local');
    expect(tiers.error).toContain('nope');
    expect(tiers.overrides).toEqual({});
  });
});
