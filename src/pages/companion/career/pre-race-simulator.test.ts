import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CareerPreRaceApiResult } from '@/pages/simulator/simulator-repository';

async function loadSubjects() {
  vi.resetModules();
  const { simulatorRepository } = await import('@/pages/simulator/simulator-repository');
  const { preRaceSimulator } = await import('./pre-race-simulator');
  const { HttpError } = await import('@/services/http/http-client');
  return { simulatorRepository, preRaceSimulator, HttpError };
}

describe('preRaceSimulator', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('retries one run_in_progress rejection and suppresses the rate limit notice', async () => {
    vi.useFakeTimers();
    const { simulatorRepository, preRaceSimulator, HttpError } = await loadSubjects();
    const runInProgress = new HttpError(
      429,
      'Too Many Requests',
      '/api/sim/career-pre-race',
      { error: 'run_in_progress' },
      new Response(null, { status: 429 })
    );
    const response = { result: {} as CareerPreRaceApiResult, raw: '' };
    const request = vi
      .spyOn(simulatorRepository, 'careerPreRace')
      .mockRejectedValueOnce(runInProgress)
      .mockResolvedValueOnce(response);
    const pending = preRaceSimulator.careerPreRace({ body: { input: {} } });

    await vi.advanceTimersByTimeAsync(750);
    await expect(pending).resolves.toBe(response);

    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith({ body: { input: {} }, rateLimitNotice: false });
  });

  it('waits out a rate_limited rejection before retrying', async () => {
    vi.useFakeTimers();
    const { simulatorRepository, preRaceSimulator, HttpError } = await loadSubjects();
    const rateLimited = new HttpError(
      429,
      'Too Many Requests',
      '/api/sim/career-pre-race',
      { error: 'rate_limited' },
      new Response(null, { status: 429, headers: { 'retry-after': '1' } })
    );
    const response = { result: {} as CareerPreRaceApiResult, raw: '' };
    const request = vi
      .spyOn(simulatorRepository, 'careerPreRace')
      .mockRejectedValueOnce(rateLimited)
      .mockResolvedValueOnce(response);
    const pending = preRaceSimulator.careerPreRace({ body: {} });

    await vi.advanceTimersByTimeAsync(999);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toBe(response);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('paces requests to 8 in a minute and aborts queued requests', async () => {
    vi.useFakeTimers();
    const { simulatorRepository, preRaceSimulator } = await loadSubjects();
    const response = { result: {} as CareerPreRaceApiResult, raw: '' };
    const request = vi.spyOn(simulatorRepository, 'careerPreRace').mockResolvedValue(response);
    const controller = new AbortController();

    const firstEight = Array.from({ length: 8 }, () =>
      preRaceSimulator.careerPreRace({ body: {} })
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(8);

    const queued = preRaceSimulator.careerPreRace({ body: {} });
    const aborted = preRaceSimulator.careerPreRace({ body: {}, signal: controller.signal });
    controller.abort();
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });

    await vi.advanceTimersByTimeAsync(59_999);
    expect(request).toHaveBeenCalledTimes(8);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([...firstEight, queued]);
    expect(request).toHaveBeenCalledTimes(9);
  });

  it('passes through non-rate-limit failures without retrying', async () => {
    const { simulatorRepository, preRaceSimulator, HttpError } = await loadSubjects();
    const failure = new HttpError(
      500,
      'Server Error',
      '/api/sim/career-pre-race',
      null,
      new Response(null, { status: 500 })
    );
    const request = vi.spyOn(simulatorRepository, 'careerPreRace').mockRejectedValueOnce(failure);

    await expect(preRaceSimulator.careerPreRace({ body: {} })).rejects.toBe(failure);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
