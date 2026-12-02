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
});
