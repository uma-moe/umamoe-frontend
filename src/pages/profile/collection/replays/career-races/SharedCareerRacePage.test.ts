import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/services/http/http-client';
import SharedCareerRacePage from './SharedCareerRacePage.svelte';

const { request, routeParams } = vi.hoisted(() => ({
  request: vi.fn(),
  routeParams: {
    setId: '00000000-0000-0000-0000-000000000200',
    replayId: '00000000-0000-0000-0000-000000000201'
  }
}));

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

vi.mock('@/routes/router', () => ({
  router: {
    route: {
      pathname:
        '/shares/career-races/00000000-0000-0000-0000-000000000200/00000000-0000-0000-0000-000000000201',
      search: {},
      get params() {
        return routeParams;
      }
    }
  }
}));

vi.mock('@/lib/game-data/characters', () => ({
  loadCharacters: vi.fn().mockResolvedValue(new Map())
}));

vi.mock('@/services/resources/resource-cache', () => ({
  resourceCache: {
    onUpdate: vi.fn(),
    load: vi.fn().mockResolvedValue({
      races: [{ race_instance_id: 910099, name: 'Satsuki Sho', schedule: [] }]
    })
  }
}));

vi.mock('@/layouts/AppPage.svelte', async () => {
  const mod = await import('@/components/cards/Card.svelte');
  return mod;
});

describe('SharedCareerRacePage', () => {
  beforeEach(() => {
    request.mockReset();
  });

  it('shows unavailable state on 404 or private error', async () => {
    request.mockRejectedValueOnce(
      new HttpError(404, 'Not Found', '/api/test', null, new Response(null, { status: 404 }))
    );

    render(SharedCareerRacePage);

    await waitFor(() => {
      expect(screen.getByText('Career race unavailable')).toBeTruthy();
    });
  });

  it('shows title, metadata, sim notice, and omits trainer link when redacted', async () => {
    request.mockResolvedValueOnce({
      set_id: routeParams.setId,
      replay_id: routeParams.replayId,
      account_id: null,
      region: 'global',
      turn: 22,
      race_id: 910099,
      rank: 1,
      visibility: 'public',
      redact_trainer: true,
      recorded_at: '2026-12-30T20:00:00Z',
      sim_status: 'unverifiable',
      is_owner: false
    });

    render(SharedCareerRacePage);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Satsuki Sho' })).toBeTruthy();
      expect(screen.getByText('Unverified recording')).toBeTruthy();
      expect(screen.getByText('Replay unavailable')).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Trainer runs' })).toBeNull();
    });
  });

  it('shows trainer link when not redacted and account_id is present', async () => {
    request.mockResolvedValueOnce({
      set_id: routeParams.setId,
      replay_id: routeParams.replayId,
      account_id: '123456789012',
      region: 'global',
      turn: 22,
      race_id: 910099,
      rank: 1,
      visibility: 'public',
      redact_trainer: false,
      recorded_at: '2026-12-30T20:00:00Z',
      sim_status: 'pending',
      is_owner: false
    });

    render(SharedCareerRacePage);

    await waitFor(() => {
      const link = screen.getByRole('link', { name: 'Trainer runs' });
      expect(link.getAttribute('href')).toBe('/profile/123456789012/runs');
      expect(screen.getByText('Replay is being prepared')).toBeTruthy();
    });
  });
});
