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

    await companionRepository.getPrefs('123456');
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/prefs/123456');

    await companionRepository.listRuns('123456', { run_mode: 'manual', limit: 25 });
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/runs/123456', {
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

  it('targets companion ingest endpoints with account_id query param', async () => {
    const { companionRepository } = await import('./companion-repository');

    await companionRepository.heartbeat('987654');
    expect(request).toHaveBeenLastCalledWith('/ingest/companion/heartbeat?account_id=987654', {
      method: 'POST',
      body: {}
    });

    await companionRepository.postIngestTest('/ingest/training-run', '987654', {
      scenario_id: 2,
      run_mode: 'independent'
    });
    expect(request).toHaveBeenLastCalledWith('/ingest/training-run?account_id=987654', {
      method: 'POST',
      body: { scenario_id: 2, run_mode: 'independent' }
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

  it('calls companion session management endpoints and batch ingest with companion token', async () => {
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

    const { postIngestBatchDirect } = await import('./companion-batch-client');
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: 'ok',
            total: 1,
            succeeded: 1,
            skipped: 0,
            failed: 0,
            results: [{ index: 0, type: 'profile', ok: true, status: 200 }]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );

    const batchRes = await postIngestBatchDirect(
      [{ type: 'profile', payload: { trainer_name: 'Gold Ship' } }],
      '280420104509',
      {
        companionToken: 'uma_cmp_testtoken',
        fetcher
      }
    );

    expect(batchRes.succeeded).toBe(1);
    expect(fetcher).toHaveBeenCalledWith(
      '/ingest/batch?account_id=280420104509',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'X-Companion-Token': 'uma_cmp_testtoken'
        })
      })
    );
  });

  it('calls companion replay list, detail, share, and delete endpoints with filters and encoded ids', async () => {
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

    await companionRepository.getReplayDetail('123456', 'replay/1');
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/replays/123456/replay%2F1', {
      query: { include_payload: 'true' }
    });

    await companionRepository.getReplayDetail('123456', 'replay-1', false);
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/replays/123456/replay-1', {
      query: { include_payload: 'false' }
    });

    await companionRepository.updateReplayShare('123456', 'replay-1', {
      visibility: 'unlisted',
      redact_trainer: true
    });
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/replays/123456/replay-1/share', {
      method: 'PATCH',
      body: {
        visibility: 'unlisted',
        redact_trainer: true
      }
    });

    await companionRepository.deleteReplay('123456', 'replay-1');
    expect(request).toHaveBeenLastCalledWith('/api/v4/companion/replays/123456/replay-1', {
      method: 'DELETE'
    });
  });
});
