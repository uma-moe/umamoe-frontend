import { BroadcastChannel } from 'node:worker_threads';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeDemoRaces } from '@/pages/competitive/demo-races';
import {
  openRaceAnalysis,
  receiveRaceAnalysis,
  sharedRaceAnalysisHref,
  takeRaceToken,
  type RaceRecording
} from './race-handoff';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

describe('Race Analysis links', () => {
  it('uses the public share ID without adding the account or replay metadata', () => {
    expect(sharedRaceAnalysisHref('example-share')).toBe(
      '/competitive/race-analysis?share=example-share'
    );
  });

  it('removes a handoff token on the first read', () => {
    const token = crypto.randomUUID();
    history.replaceState({}, '', '/competitive/race-analysis#recording=' + token);

    expect(takeRaceToken()).toBe(token);
    expect(location.hash).toBe('');
    expect(takeRaceToken()).toBeUndefined();
  });

  it('sends a bundle and focus directly to a fresh tab without persisting the recordings', async () => {
    vi.stubGlobal('BroadcastChannel', BroadcastChannel);
    let received: Promise<RaceRecording> | undefined;
    const replace = vi.fn((href: string) => {
      const token = new URL(href).hash.slice('#recording='.length);
      received = receiveRaceAnalysis(token, new AbortController().signal);
    });
    const tab = { location: { replace }, closed: false, close: vi.fn(), opener: window };
    vi.stubGlobal(
      'open',
      vi.fn(() => tab)
    );
    const captures = makeDemoRaces(2);
    const focus = { runner: 0, time: 0 };

    const loading = openRaceAnalysis(async () => captures, focus);
    expect(replace).toHaveBeenCalledWith(
      expect.stringMatching(/\/competitive\/race-analysis#recording=[a-f0-9-]{36}$/)
    );
    expect(tab.opener).toBeNull();

    await loading;
    const recording = await received;
    expect(recording?.captures.map((race) => race.fileName)).toEqual(
      captures.map((race) => race.fileName)
    );
    expect(recording?.focus).toEqual(focus);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(tab.close).not.toHaveBeenCalled();
  });

  it('does not request private data if the browser blocks the tab', async () => {
    vi.stubGlobal('BroadcastChannel', BroadcastChannel);
    vi.stubGlobal('open', () => null);
    const load = vi.fn(async () => makeDemoRaces(1));

    await expect(openRaceAnalysis(load)).rejects.toThrow('Allow pop-ups');
    expect(load).not.toHaveBeenCalled();
  });

  it('cancels a pending source request when the new tab closes', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('BroadcastChannel', BroadcastChannel);
    const tab = { location: { replace: vi.fn() }, closed: false, close: vi.fn() };
    vi.stubGlobal('open', () => tab);
    const load = vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));

    const loading = openRaceAnalysis(load);
    tab.closed = true;
    vi.advanceTimersByTime(500);

    await expect(loading).rejects.toThrow('could not open');
    expect(load.mock.calls[0]?.[0].aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels the receiver when leaving Race Analysis', async () => {
    vi.stubGlobal('BroadcastChannel', BroadcastChannel);
    const controller = new AbortController();
    const recording = receiveRaceAnalysis(crypto.randomUUID(), controller.signal);

    controller.abort();
    await expect(recording).rejects.toThrow('original tab');
  });
});
