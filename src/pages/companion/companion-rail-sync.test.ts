import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyCompanionRailSide,
  clearCompanionRailSide,
  COMPANION_RAIL_STORAGE_KEY,
  railSideFromWindowLayout,
  readStoredCompanionRailSide,
  startCompanionRailSync
} from './companion-rail-sync';

class MockWebSocket {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;

  constructor(public readonly url: string) {}

  emitJson(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }

  close(): void {
    this.closed = true;
  }
}

describe('companion-rail-sync', () => {
  beforeEach(() => {
    sessionStorage.clear();
    clearCompanionRailSide();
  });

  it('maps pop-out to left and every docked layout to right', () => {
    expect(railSideFromWindowLayout('pop-out')).toBe('left');
    expect(railSideFromWindowLayout('pop_out')).toBe('left');
    expect(railSideFromWindowLayout('career-slot')).toBe('right');
    expect(railSideFromWindowLayout('beside-game')).toBe('right');
    expect(railSideFromWindowLayout('right-third')).toBe('right');
    expect(railSideFromWindowLayout('right-half')).toBe('right');
    expect(railSideFromWindowLayout('full')).toBe('right');
    expect(railSideFromWindowLayout(null)).toBe('right');
  });

  it('persists and reads companion rail side cleanly', () => {
    expect(readStoredCompanionRailSide()).toBeNull();
    applyCompanionRailSide('left', true);
    expect(document.documentElement.dataset.companionRail).toBe('left');
    expect(readStoredCompanionRailSide()).toBe('left');
    expect(sessionStorage.getItem(COMPANION_RAIL_STORAGE_KEY)).toBe('left');

    applyCompanionRailSide('right', false);
    expect(document.documentElement.dataset.companionRail).toBe('right');
    expect(readStoredCompanionRailSide()).toBe('left');
  });

  it('reacts live to client.status dock and pop-out transitions on non-companion routes', async () => {
    sessionStorage.setItem(
      'uma:companion-pairing',
      JSON.stringify({
        endpoint: 'ws://127.0.0.1:42420/ws',
        token: 'tok-rail',
        ttlMinutes: 15,
        savedAt: Date.now()
      })
    );
    applyCompanionRailSide('right', true);

    const sockets: MockWebSocket[] = [];
    const stop = startCompanionRailSync({
      fetcher: vi.fn(),
      createWebSocket: (url) => {
        const ws = new MockWebSocket(url);
        sockets.push(ws);
        return ws as unknown as WebSocket;
      }
    });

    await vi.waitFor(() => expect(sockets.length).toBe(1));
    expect(sockets[0]!.url).toContain('token=tok-rail');

    sockets[0]!.emitJson({
      type: 'client.status',
      payload: { window_layout: 'pop_out', plugin_connected: true }
    });
    expect(document.documentElement.dataset.companionRail).toBe('left');
    expect(readStoredCompanionRailSide()).toBe('left');

    sockets[0]!.emitJson({
      type: 'client.status',
      payload: { window_layout: 'career_slot', plugin_connected: true }
    });
    expect(document.documentElement.dataset.companionRail).toBe('right');
    expect(readStoredCompanionRailSide()).toBe('right');

    stop();
    expect(sockets[0]!.closed).toBe(true);
  });
});
