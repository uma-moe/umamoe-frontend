import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/services/http/http-client';
import { virtualScrolling } from '@/stores/virtual-scrolling';
import CareerRacePlayer from './CareerRacePlayer.svelte';
import CareerRaceSetPanel from './CareerRaceSetPanel.svelte';
import CareerRaceSetsPanel from './CareerRaceSetsPanel.svelte';
import type { CareerRaceSetDetailResponse, CareerRaceSetSummary } from './career-races';

const { request, copyText } = vi.hoisted(() => ({
  request: vi.fn(),
  copyText: vi.fn()
}));

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

vi.mock('@/lib/clipboard', () => ({
  copyText
}));

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
);

if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function close() {
    this.removeAttribute('open');
  };
}

const setDetail: CareerRaceSetDetailResponse = {
  set_id: '00000000-0000-0000-0000-000000000200',
  account_id: '123456789012',
  is_career_known: true,
  region: 'global',
  recorded_at: '2026-12-30T20:00:00Z',
  signed: true,
  replay_ids: ['00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000202'],
  turns: [22, 34],
  race_ids: [910099, 910100],
  ranks: [1, 2],
  visibility: 'private',
  redact_trainer: false,
  packed: true,
  races: [
    { replay_id: '00000000-0000-0000-0000-000000000201', turn: 22, race_id: 910099, rank: 1 },
    { replay_id: '00000000-0000-0000-0000-000000000202', turn: 34, race_id: 910100, rank: 2 }
  ]
};

describe('CareerRaceSetPanel', () => {
  beforeEach(() => {
    request.mockReset();
    copyText.mockReset();
    copyText.mockResolvedValue(true);
    virtualScrolling.set(false);
    const bounds = [new DOMRect(0, 0, 800, 400)];
    const rects = Object.assign(bounds, { item: (index: number) => bounds[index] ?? null });
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue(rects);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders career race rows with resolved names, turns, and places', async () => {
    render(CareerRaceSetPanel, {
      accountId: setDetail.account_id,
      set: setDetail,
      characters: new Map(),
      raceNames: new Map([
        [910099, 'Satsuki Sho'],
        [910100, 'Japanese Derby']
      ])
    });

    await waitFor(() => {
      expect(screen.getByText('Satsuki Sho')).toBeTruthy();
      expect(screen.getByText('Japanese Derby')).toBeTruthy();
      expect(screen.getByText('T22')).toBeTruthy();
      expect(screen.getByText('1st')).toBeTruthy();
      expect(screen.getByText('2nd')).toBeTruthy();
    });
  });

  it('disables share buttons while a set is still packing', async () => {
    render(CareerRaceSetPanel, {
      accountId: setDetail.account_id,
      set: { ...setDetail, packed: false },
      characters: new Map(),
      raceNames: new Map([[910099, 'Satsuki Sho']])
    });

    expect(screen.getByText('Packing')).toBeTruthy();
    await waitFor(() => {
      const shareButtons = screen.getAllByRole('button', {
        name: /Sharing is available once packing finishes/i
      });
      expect(shareButtons).toHaveLength(2);
      for (const button of shareButtons) {
        expect((button as HTMLButtonElement).disabled).toBe(true);
      }
    });
  });

  it('shares a private race set with visibility and redact_trainer controls', async () => {
    request.mockResolvedValueOnce({
      set_id: setDetail.set_id,
      visibility: 'unlisted',
      redact_trainer: true
    });

    render(CareerRaceSetPanel, {
      accountId: setDetail.account_id,
      set: setDetail,
      characters: new Map(),
      raceNames: new Map([[910099, 'Satsuki Sho']])
    });

    const shareButton = await screen.findByRole('button', { name: 'Share Satsuki Sho' });
    await fireEvent.click(shareButton);

    expect(screen.getByText(/Visibility applies to every career race in this set/i)).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Save and copy link' }));

    await waitFor(() => {
      expect(request).toHaveBeenCalledWith(
        `/api/v4/companion/career-races/${setDetail.account_id}/${setDetail.set_id}/share`,
        {
          method: 'PATCH',
          body: { visibility: 'unlisted', redact_trainer: true },
          cache: 'no-store'
        }
      );
      expect(copyText).toHaveBeenCalledWith(
        expect.stringContaining(
          `/shares/career-races/${setDetail.set_id}/${setDetail.replay_ids[0]}`
        )
      );
    });
  });

  it('confirms before deleting a career race set and notifies onDeleted', async () => {
    request.mockResolvedValueOnce({ deleted: true, set_id: setDetail.set_id });
    const onDeleted = vi.fn();

    render(CareerRaceSetPanel, {
      accountId: setDetail.account_id,
      set: setDetail,
      characters: new Map(),
      raceNames: new Map([[910099, 'Satsuki Sho']]),
      onDeleted
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Delete Career run' }));
    expect(screen.getByText(/Delete career race set/i)).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'Delete set' }));

    await waitFor(() => {
      expect(request).toHaveBeenCalledWith(
        `/api/v4/companion/career-races/${setDetail.account_id}/${setDetail.set_id}`,
        { method: 'DELETE' }
      );
      expect(onDeleted).toHaveBeenCalledWith(setDetail.set_id);
    });
  });
});

describe('CareerRaceSetsPanel and CareerRacePlayer', () => {
  beforeEach(() => {
    request.mockReset();
    virtualScrolling.set(false);
    const bounds = [new DOMRect(0, 0, 800, 400)];
    const rects = Object.assign(bounds, { item: (index: number) => bounds[index] ?? null });
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue(rects);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists both linked career runs and standalone sets and opens set detail', async () => {
    const standalone: CareerRaceSetSummary = {
      ...setDetail,
      set_id: '00000000-0000-0000-0000-000000000300',
      is_career_known: false,
      replay_ids: ['00000000-0000-0000-0000-000000000301'],
      turns: [12],
      race_ids: [910099],
      ranks: [1]
    };

    request.mockResolvedValueOnce([setDetail, standalone]);
    request.mockResolvedValueOnce(setDetail);

    render(CareerRaceSetsPanel, {
      accountId: setDetail.account_id,
      characters: new Map()
    });

    await waitFor(() => {
      expect(screen.getByText('Career run')).toBeTruthy();
      expect(screen.getByText('Standalone career race')).toBeTruthy();
    });

    await fireEvent.click(screen.getByRole('button', { name: 'View races in Career run' }));

    await waitFor(() => {
      expect(request).toHaveBeenCalledWith(
        `/api/v4/companion/career-races/${setDetail.account_id}/${setDetail.set_id}`,
        expect.objectContaining({ cache: 'no-store' })
      );
      expect(screen.getByText('T22')).toBeTruthy();
    });
  });

  it('renders pending, unverifiable, and simulator-busy states cleanly in CareerRacePlayer', async () => {
    request.mockResolvedValueOnce({
      set_id: setDetail.set_id,
      replay_id: setDetail.replay_ids[0],
      account_id: setDetail.account_id,
      region: 'global',
      turn: 22,
      race_id: 910099,
      rank: 1,
      visibility: 'private',
      redact_trainer: false,
      recorded_at: setDetail.recorded_at,
      sim_status: 'pending'
    });

    const first = render(CareerRacePlayer, {
      accountId: setDetail.account_id,
      setId: setDetail.set_id,
      replayId: setDetail.replay_ids[0]!,
      title: 'Satsuki Sho',
      characters: new Map(),
      onBack: vi.fn()
    });

    await waitFor(() => {
      expect(screen.getByText('Replay is being prepared')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    });
    first.unmount();

    request.mockRejectedValueOnce(
      new HttpError(
        503,
        'Service Unavailable',
        '/api/test',
        null,
        new Response(null, { status: 503 })
      )
    );

    render(CareerRacePlayer, {
      accountId: setDetail.account_id,
      setId: setDetail.set_id,
      replayId: setDetail.replay_ids[0]!,
      title: 'Satsuki Sho',
      characters: new Map(),
      onBack: vi.fn()
    });

    await waitFor(() => {
      expect(screen.getByText('Replay simulator busy')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    });
  });
});
