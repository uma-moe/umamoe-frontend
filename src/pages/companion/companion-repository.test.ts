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
        run_mode: 'manual',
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
});
