import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn();

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

describe('companionRepository', () => {
  beforeEach(() => {
    request.mockReset();
    request.mockResolvedValue({});
  });

  it('calls companion backend prefs, runs, and share endpoints with encoded paths', async () => {
    const { companionRepository } = await import('./companion-repository');

    const signal = new AbortController().signal;
    await companionRepository.getPrefs('123456', signal);
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/prefs/123456', {
      signal,
      cache: 'no-store'
    });

    await companionRepository.listRuns('123456', { run_mode: 'manual', limit: 25 });
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/runs/123456', {
      cache: 'no-store',
      query: {
        scenario_id: undefined,
        region: undefined,
        run_mode: 'manual',
        status: undefined,
        visibility: undefined,
        limit: 25,
        offset: undefined
      }
    });

    await companionRepository.updateRunShare('123456', 'run-1', {
      visibility: 'unlisted',
      share_scope: 'summary_only',
      redact_trainer: true
    });
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/runs/123456/run-1/share', {
      method: 'PATCH',
      body: {
        visibility: 'unlisted',
        share_scope: 'summary_only',
        redact_trainer: true
      }
    });
  });

  it('sends a heartbeat for an account', async () => {
    const { companionRepository } = await import('./companion-repository');

    await companionRepository.heartbeat('987654');
    expect(request).toHaveBeenLastCalledWith('/ingest/companion/heartbeat?account_id=987654', {
      method: 'POST',
      body: {}
    });
  });

  it('requests LoH, Team Trials cutoffs/volume, and event endpoints cleanly', async () => {
    const { companionRepository } = await import('./companion-repository');

    await companionRepository.getLohResults('987654');
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/loh/987654');

    await companionRepository.getLohBorders(4001, 'jp');
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/loh/borders/4001', {
      query: { region: 'jp' }
    });

    await companionRepository.getTtCutoffs('global', 120);
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/tt/cutoffs', {
      query: { region: 'global', term_id: 120 }
    });

    await companionRepository.getTtVolume('jp', 12);
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/tt/volume', {
      query: { region: 'jp', limit: 12 }
    });

    await companionRepository.getEvents('987654', 'training_challenge');
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/events/987654', {
      query: { event_type: 'training_challenge' }
    });
  });

  it('calls companion session management endpoints', async () => {
    const { companionRepository } = await import('./companion-repository');

    await companionRepository.listSessions();
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/sessions', {
      query: { include_revoked: undefined }
    });

    await companionRepository.listSessions(true);
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/sessions', {
      query: { include_revoked: 'true' }
    });

    await companionRepository.createSession('Gaming PC');
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/sessions', {
      method: 'POST',
      body: { device_name: 'Gaming PC' }
    });

    await companionRepository.revokeSession('sess-123');
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/sessions/sess-123', {
      method: 'DELETE'
    });

    await companionRepository.revokeAllSessions();
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/sessions', {
      method: 'DELETE'
    });
  });

  it('calls companion replay list and delete endpoints with filters and encoded ids', async () => {
    const { companionRepository } = await import('./companion-repository');

    await companionRepository.listReplays('123456', {
      race_kind: 'cm',
      cm_id: 42,
      limit: 50,
      offset: 10
    });
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/replays/123456', {
      query: {
        race_kind: 'cm',
        cm_id: 42,
        limit: 50,
        offset: 10
      }
    });

    await companionRepository.deleteReplay('123456', 'replay-1');
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/replays/123456/replay-1', {
      method: 'DELETE'
    });
  });

  it('calls all six career race endpoints with strict paths, query params, and bodies', async () => {
    const { companionRepository } = await import('./companion-repository');
    const signal = new AbortController().signal;

    await companionRepository.listCareerRaceSets('123456', { limit: 25, offset: 50 }, signal);
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/career-races/123456', {
      cache: 'no-store',
      query: { limit: 25, offset: 50 },
      signal
    });

    await companionRepository.getCareerRaceSet('123456', 'set-1', signal);
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/career-races/123456/set-1', {
      cache: 'no-store',
      signal
    });

    await companionRepository.getCareerRace('123456', 'set-1', 'replay-1', true, signal);
    expect(request).toHaveBeenLastCalledWith(
      '/api/v4/companion/career-races/123456/set-1/replay-1',
      {
        cache: 'no-store',
        query: { include_payload: true },
        signal
      }
    );

    await companionRepository.updateCareerRaceShare('123456', 'set-1', {
      visibility: 'public',
      redact_trainer: true
    });
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/career-races/123456/set-1/share', {
      method: 'PATCH',
      body: {
        visibility: 'public',
        redact_trainer: true
      },
      cache: 'no-store'
    });

    await companionRepository.deleteCareerRaceSet('123456', 'set-1');
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/career-races/123456/set-1', {
      method: 'DELETE'
    });

    await companionRepository.getSharedCareerRace('set-1', 'replay-1', true, signal);
    expect(request).toHaveBeenLastCalledWith(
      '/api/v4/companion/shares/career-races/set-1/replay-1',
      {
        cache: 'no-store',
        query: { include_payload: true },
        signal
      }
    );
  });
});
