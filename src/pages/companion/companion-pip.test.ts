import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  if (typeof globalThis.IntersectionObserver === 'undefined') {
    globalThis.IntersectionObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
  }
});
import type { ClientEnvelope } from '@/services/client/generated/client-envelope';
import type {
  ClientConnectionDescriptor,
  ClientTransport,
  ClientTransportStatus
} from '@/services/client/client-types';
import CompanionBridgePanel from './CompanionBridgePanel.svelte';
import CompanionChromeHeader from './CompanionChromeHeader.svelte';
import CompanionPage from './CompanionPage.svelte';
import { CompanionBridgeSession } from './companion-bridge.svelte';
import { parseDesktopCompanionStatus, type DesktopCompanionStatus } from './companion-live-state';
import {
  computePipWindowSize,
  isCompanionPipMode,
  isDocumentPipSupported,
  openCompanionPipWindow
} from './companion-pip';

class StubTransport implements ClientTransport {
  envelopes = new Set<(envelope: ClientEnvelope) => void>();
  statuses = new Set<(status: ClientTransportStatus) => void>();

  async connect(_descriptor: ClientConnectionDescriptor): Promise<void> {
    for (const listener of this.statuses) listener('open');
  }

  disconnect(): void {
    for (const listener of this.statuses) listener('closed');
  }

  requestSnapshot(): void {}
  send(_message: Record<string, unknown>): void {}

  subscribe(listener: (envelope: ClientEnvelope) => void): () => void {
    this.envelopes.add(listener);
    return () => this.envelopes.delete(listener);
  }

  subscribeStatus(listener: (status: ClientTransportStatus) => void): () => void {
    this.statuses.add(listener);
    return () => this.statuses.delete(listener);
  }

  emit(envelope: ClientEnvelope): void {
    for (const listener of this.envelopes) listener(envelope);
  }
}

function makeDesktopStatus(capabilities?: Record<string, unknown>): DesktopCompanionStatus {
  const parsed = parseDesktopCompanionStatus({
    companion_version: '0.4.0',
    plugin_connected: true,
    window_layout: 'right_half',
    game_display_mode: 'windowed',
    always_on_top: false,
    ...(capabilities ? { capabilities } : {})
  });
  if (!parsed) throw new Error('Expected valid DesktopCompanionStatus');
  return parsed;
}

function makeFakePipWindow() {
  const target = new EventTarget();
  const doc = document.implementation.createHTMLDocument('PiP');
  const closeSpy = vi.fn(() => {
    target.dispatchEvent(new Event('pagehide'));
  });
  const pipWindow = {
    document: doc,
    close: closeSpy,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target)
  } as unknown as Window;

  return { pipWindow, doc, closeSpy };
}

describe('companion-pip helpers', () => {
  it.each([
    ['?pip=1', true],
    ['?tab=career&pip=1', true],
    ['', false],
    ['?setup=1', false],
    ['?pip=0', false],
    ['?pip=true', false]
  ])('isCompanionPipMode(%j) returns %s', (search, expected) => {
    expect(isCompanionPipMode(search)).toBe(expected);
  });

  it('detects Document Picture-in-Picture support on window', () => {
    expect(isDocumentPipSupported({} as Window)).toBe(false);
    expect(isDocumentPipSupported({ documentPictureInPicture: null } as unknown as Window)).toBe(
      false
    );
    expect(isDocumentPipSupported({ documentPictureInPicture: {} } as unknown as Window)).toBe(
      false
    );
    expect(
      isDocumentPipSupported({
        documentPictureInPicture: { requestWindow: async () => ({}) }
      } as unknown as Window)
    ).toBe(true);
  });

  it('computes bounded PiP dimensions clamped to screen size', () => {
    const defaultSize = computePipWindowSize({
      screen: { availWidth: 1920, availHeight: 1080 }
    } as Window);
    expect(defaultSize.width).toBeGreaterThan(300);
    expect(defaultSize.height).toBeGreaterThan(400);
    expect(defaultSize.width).toBeLessThanOrEqual(1920);
    expect(defaultSize.height).toBeLessThanOrEqual(1080);

    const smallScreenSize = computePipWindowSize({
      screen: { availWidth: 360, availHeight: 520 }
    } as Window);
    expect(smallScreenSize.width).toBeLessThanOrEqual(360);
    expect(smallScreenSize.height).toBeLessThanOrEqual(520);
  });

  it('mounts full-bleed /companion?pip=1 iframe and invokes onClose idempotently on pagehide', async () => {
    const { pipWindow, doc, closeSpy } = makeFakePipWindow();
    const requestWindow = vi.fn(async () => pipWindow);
    const onClose = vi.fn();

    const handle = await openCompanionPipWindow({
      win: {
        screen: { availWidth: 1920, availHeight: 1080 },
        documentPictureInPicture: { requestWindow }
      } as unknown as Window,
      onClose
    });

    expect(requestWindow).toHaveBeenCalledWith(
      expect.objectContaining({
        width: expect.any(Number),
        height: expect.any(Number)
      })
    );

    const iframe = doc.querySelector('iframe');
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('src')).toBe('/companion?pip=1');
    expect(iframe?.getAttribute('title')).toBe('uma.moe Companion');
    expect(doc.body.style.margin).toBe('0px');

    pipWindow.dispatchEvent(new Event('pagehide'));
    pipWindow.dispatchEvent(new Event('pagehide'));
    handle.close();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('closes pipWindow and invokes onClose idempotently when close() is called', async () => {
    const { pipWindow, closeSpy } = makeFakePipWindow();
    const requestWindow = vi.fn(async () => pipWindow);
    const onClose = vi.fn();

    const handle = await openCompanionPipWindow({
      win: {
        screen: { availWidth: 1920, availHeight: 1080 },
        documentPictureInPicture: { requestWindow }
      } as unknown as Window,
      src: '/companion?pip=1',
      onClose
    });

    handle.close();
    handle.close();
    pipWindow.dispatchEvent(new Event('pagehide'));

    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Companion capability gating and Float control rendering', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      }
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('hides Career Profile Slot, Game display modes, and Keep Companion on Top when capabilities are false', () => {
    const status = makeDesktopStatus({
      window_docking: true,
      always_on_top: false,
      game_display: false,
      career_slot: false
    });

    const { container } = render(CompanionChromeHeader, {
      activeTab: 'career',
      connectionState: 'connected',
      desktopStatus: status,
      onWindowAction: vi.fn()
    });

    const menu = screen.getByRole('menu');
    expect(within(menu).queryByText('Career Profile Slot')).toBeNull();
    expect(within(menu).queryByText('Game: Windowed')).toBeNull();
    expect(within(menu).queryByText('Game: Bordered Fullscreen')).toBeNull();
    expect(within(menu).queryByText('Game: Borderless Fullscreen')).toBeNull();
    expect(within(menu).queryByText('Keep Companion on Top')).toBeNull();

    expect(within(menu).getByText('Tile Beside Game')).toBeTruthy();
    expect(within(menu).getByText('Pop-out Window')).toBeTruthy();
    expect(within(menu).getByText('Right 1/3 Sidebar')).toBeTruthy();
    expect(within(menu).getByText('Right 1/2 Screen')).toBeTruthy();
    expect(within(menu).getByText('Full Screen')).toBeTruthy();
    expect(within(menu).getByText('Open in New Browser Tab')).toBeTruthy();
    expect(container.querySelector('.dock-preset-swap')).toBeNull();
  });

  it('shows Career Profile Slot, Game display modes, and Keep Companion on Top when capabilities are omitted', () => {
    const status = makeDesktopStatus();

    const { container } = render(CompanionChromeHeader, {
      activeTab: 'career',
      connectionState: 'connected',
      desktopStatus: status,
      onWindowAction: vi.fn()
    });

    const menu = screen.getByRole('menu');
    expect(within(menu).getByText('Career Profile Slot')).toBeTruthy();
    expect(within(menu).getByText('Game: Windowed')).toBeTruthy();
    expect(within(menu).getByText('Game: Bordered Fullscreen')).toBeTruthy();
    expect(within(menu).getByText('Game: Borderless Fullscreen')).toBeTruthy();
    expect(within(menu).getByText('Keep Companion on Top')).toBeTruthy();
    expect(container.querySelector('.dock-preset-swap')).not.toBeNull();
    expect(screen.getByRole('radio', { name: /Career Profile pane/ })).toBeTruthy();
  });

  it('renders Float on top only when showFloatControl is true and triggers onFloat', async () => {
    const onFloat = vi.fn();
    const { rerender } = render(CompanionChromeHeader, {
      activeTab: 'career',
      connectionState: 'not-installed',
      showFloatControl: true,
      onFloat
    });

    const floatButton = screen.getByRole('button', { name: 'Float on top' });
    expect(floatButton.querySelector('.companion-float-label')).not.toBeNull();
    await fireEvent.click(floatButton);
    expect(onFloat).toHaveBeenCalledTimes(1);

    await rerender({
      activeTab: 'career',
      connectionState: 'not-installed',
      showFloatControl: false,
      onFloat
    });
    expect(screen.queryByRole('button', { name: 'Float on top' })).toBeNull();
  });

  it('filters Career Slot from CompanionBridgePanel layout options only when careerSlot is false', async () => {
    const transport = new StubTransport();
    const session = new CompanionBridgeSession(transport, false, async () => {
      return new Response('{}', { status: 503 });
    });
    session.activate('?endpoint=ws://127.0.0.1:42420/ws&token=panel-test&ttl=15');
    await vi.waitFor(() => expect(session.connectionState).toBe('connected'));

    transport.emit({
      protocolVersion: 1,
      messageId: 'status-mac',
      sequence: 1,
      timestamp: '2026-12-18T10:00:00Z',
      type: 'client.status',
      mode: 'snapshot',
      payload: {
        companion_version: '0.4.0',
        capabilities: { career_slot: false, always_on_top: false, game_display: false }
      }
    });

    render(CompanionBridgePanel, {
      session,
      accountId: '',
      isSignedIn: false,
      companionToken: null,
      uploads: { kind: 'offline' },
      onCustomizeTraining: vi.fn(),
      onAppearance: vi.fn()
    });

    const layoutGroup = screen.getByRole('radiogroup', { name: 'Docked companion window size' });
    expect(within(layoutGroup).queryByRole('radio', { name: 'Career Slot' })).toBeNull();
    expect(within(layoutGroup).getByRole('radio', { name: 'Side-by-Side' })).toBeTruthy();

    transport.emit({
      protocolVersion: 1,
      messageId: 'status-win',
      sequence: 2,
      timestamp: '2026-12-18T10:00:01Z',
      type: 'client.status',
      mode: 'snapshot',
      payload: {
        companion_version: '0.4.0',
        capabilities: { career_slot: true }
      }
    });

    await vi.waitFor(() =>
      expect(within(layoutGroup).getByRole('radio', { name: 'Career Slot' })).toBeTruthy()
    );

    session.stop();
  });

  it('keeps Keep Companion on Top and Career Profile Slot while hiding Game display modes for Linux capabilities', async () => {
    const status = makeDesktopStatus({
      window_docking: true,
      always_on_top: true,
      game_display: false,
      career_slot: true,
      auto_update: false
    });

    const { container } = render(CompanionChromeHeader, {
      activeTab: 'career',
      connectionState: 'connected',
      desktopStatus: status,
      onWindowAction: vi.fn()
    });

    const menu = screen.getByRole('menu');
    expect(within(menu).getByText('Keep Companion on Top')).toBeTruthy();
    expect(within(menu).getByText('Career Profile Slot')).toBeTruthy();
    expect(within(menu).queryByText('Game: Windowed')).toBeNull();
    expect(within(menu).queryByText('Game: Bordered Fullscreen')).toBeNull();
    expect(within(menu).queryByText('Game: Borderless Fullscreen')).toBeNull();
    expect(container.querySelector('.dock-preset-swap')).not.toBeNull();

    cleanup();

    const transport = new StubTransport();
    const session = new CompanionBridgeSession(transport, false, async () => {
      return new Response('{}', { status: 503 });
    });
    session.activate('?endpoint=ws://127.0.0.1:42420/ws&token=linux-panel&ttl=15');
    await vi.waitFor(() => expect(session.connectionState).toBe('connected'));

    transport.emit({
      protocolVersion: 1,
      messageId: 'status-linux',
      sequence: 1,
      timestamp: '2026-12-18T10:00:00Z',
      type: 'client.status',
      mode: 'snapshot',
      payload: {
        companion_version: '0.4.0',
        capabilities: {
          always_on_top: true,
          game_display: false,
          career_slot: true,
          auto_update: false
        }
      }
    });

    render(CompanionBridgePanel, {
      session,
      accountId: '',
      isSignedIn: false,
      companionToken: null,
      uploads: { kind: 'offline' },
      onCustomizeTraining: vi.fn(),
      onAppearance: vi.fn()
    });

    const layoutGroup = screen.getByRole('radiogroup', { name: 'Docked companion window size' });
    expect(within(layoutGroup).getByRole('radio', { name: 'Career Slot' })).toBeTruthy();

    session.stop();
  });
});

describe('CompanionPage Document PiP behavioral lifecycle', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      }
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(window, 'fetch').mockImplementation(async () => new Response('{}', { status: 503 }));
    if (typeof window.requestAnimationFrame !== 'function') {
      vi.stubGlobal('requestAnimationFrame', () => 0);
      vi.stubGlobal('cancelAnimationFrame', () => undefined);
    }
  });

  afterEach(() => {
    cleanup();
    delete (window as { documentPictureInPicture?: unknown }).documentPictureInPicture;
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('guards rapid double-clicks with pipOpening and resumes once on simultaneous pagehide and Return here', async () => {
    const { pipWindow, closeSpy } = makeFakePipWindow();
    let resolveRequestWindow!: (win: Window) => void;
    const requestWindow = vi.fn(
      () =>
        new Promise<Window>((resolve) => {
          resolveRequestWindow = resolve;
        })
    );
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      writable: true,
      value: { requestWindow }
    });
    window.history.replaceState(null, '', '/companion?setup=1');

    const pauseSpy = vi.spyOn(CompanionBridgeSession.prototype, 'pause');
    const resumeSpy = vi.spyOn(CompanionBridgeSession.prototype, 'resume');

    render(CompanionPage);

    const floatButton = screen.getByRole('button', { name: 'Float on top' });
    await fireEvent.click(floatButton);
    await fireEvent.click(floatButton);
    expect(requestWindow).toHaveBeenCalledTimes(1);

    resolveRequestWindow(pipWindow);
    await vi.waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Companion is floating' })).toBeTruthy()
    );
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Float on top' })).toBeNull();

    const returnButton = screen.getByRole('button', { name: 'Return here' });
    pipWindow.dispatchEvent(new Event('pagehide'));
    await fireEvent.click(returnButton);

    await vi.waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Companion is floating' })).toBeNull()
    );
    expect(screen.getByRole('button', { name: 'Float on top' })).toBeTruthy();
    expect(resumeSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it('ignores AbortError silently and surfaces NotAllowedError via Banner while resetting pipOpening', async () => {
    const requestWindow = vi
      .fn<() => Promise<Window>>()
      .mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'))
      .mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'));
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      writable: true,
      value: { requestWindow }
    });
    window.history.replaceState(null, '', '/companion?setup=1');

    render(CompanionPage);

    await fireEvent.click(screen.getByRole('button', { name: 'Float on top' }));
    await vi.waitFor(() => expect(requestWindow).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Floating window unavailable')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Companion is floating' })).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Float on top' }));
    await vi.waitFor(() => expect(screen.getByText('Floating window unavailable')).toBeTruthy());
    expect(
      screen.getByText(/Permission denied|Could not open floating companion window\./)
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Companion is floating' })).toBeNull();
  });

  it('hides Float on top in ?pip=1&pair=1 mode and calls session.stop() on window pagehide', () => {
    const requestWindow = vi.fn();
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      writable: true,
      value: { requestWindow }
    });
    window.history.replaceState(null, '', '/companion?pip=1&pair=1&setup=1');

    const stopSpy = vi.spyOn(CompanionBridgeSession.prototype, 'stop');
    const { unmount } = render(CompanionPage);

    expect(screen.queryByRole('button', { name: 'Float on top' })).toBeNull();
    window.dispatchEvent(new Event('pagehide'));
    expect(stopSpy).toHaveBeenCalledTimes(1);

    unmount();
    expect(stopSpy).toHaveBeenCalledTimes(2);
  });
});
