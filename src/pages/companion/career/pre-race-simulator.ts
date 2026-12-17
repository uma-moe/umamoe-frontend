import { simulatorRepository } from '@/pages/simulator/simulator-repository';
import { createRequestPacer } from '@/services/http/request-pacer';
import type { PreRaceSimulatorClient } from './career-race-odds';

const RUN_IN_PROGRESS_RETRY_DELAY_MS = 750;

function isRunInProgress(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  if ('status' in error && error.status !== 429) return false;
  const body = (error as { body?: unknown }).body;
  return Boolean(
    body && typeof body === 'object' && 'error' in body && body.error === 'run_in_progress'
  );
}

// The API allows 8 career pre-race requests a minute per user.
const careerPreRaceRequests = createRequestPacer({
  limit: 8,
  windowMs: 60_000,
  waitsOut: (error) => !isRunInProgress(error)
});

function waitBeforeRetry(delayMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Cancelled', 'AbortError'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export const preRaceSimulator: PreRaceSimulatorClient = {
  async careerPreRace(run) {
    const submit = () =>
      careerPreRaceRequests.send(
        () => simulatorRepository.careerPreRace({ ...run, rateLimitNotice: false }),
        run.signal
      );
    try {
      return await submit();
    } catch (error) {
      if (!isRunInProgress(error) || run.signal?.aborted) throw error;
      await waitBeforeRetry(RUN_IN_PROGRESS_RETRY_DELAY_MS, run.signal);
      return submit();
    }
  }
};
