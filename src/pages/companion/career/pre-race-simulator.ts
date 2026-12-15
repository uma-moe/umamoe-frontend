import { simulatorRepository } from '@/pages/simulator/simulator-repository';
import type { HttpError } from '@/services/http/http-client';
import { createRequestPacer } from '@/services/http/request-pacer';
import type { PreRaceSimulatorClient } from './career-race-odds';

// The analysis retries run_in_progress after a short delay itself, and that refusal has no Retry-After.
function isRunInProgress({ body }: HttpError): boolean {
  return (
    typeof body === 'object' && body !== null && 'error' in body && body.error === 'run_in_progress'
  );
}

// The API lets each user start 1 Monte Carlo and 4 comparisons a minute.
const monteCarloRequests = createRequestPacer({
  limit: 1,
  windowMs: 60_000,
  waitsOut: (error) => !isRunInProgress(error)
});
const comparisonRequests = createRequestPacer({
  limit: 4,
  windowMs: 60_000,
  waitsOut: (error) => !isRunInProgress(error)
});

/** Pre-race analysis runs on its own, so it waits for a free slot instead of showing the rate limit notice. */
export const preRaceSimulator: PreRaceSimulatorClient = {
  monteCarlo: (run) =>
    monteCarloRequests.send(
      () => simulatorRepository.monteCarlo({ ...run, rateLimitNotice: false }),
      run.signal
    ),
  comparison: (run) =>
    comparisonRequests.send(
      () => simulatorRepository.comparison({ ...run, rateLimitNotice: false }),
      run.signal
    )
};
